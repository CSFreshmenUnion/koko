"""Organization administration endpoints: invite code rotation and administrator roles."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import Connection, text

from app.access import Database, UserId
from app.api_errors import AUTH_ERRORS, VALIDATION_ERRORS, ApiError, error_description
from app.invitations import issue_invite
from app.me import OrganizationSummary
from app.organization_identity import OrganizationSettings, read_settings

ADMIN_ERRORS = {
    **AUTH_ERRORS,
    **VALIDATION_ERRORS,
    403: error_description("Administrator permission required", "FORBIDDEN", "管理者権限が必要です。"),
    404: error_description("Organization or member not found", "NOT_FOUND", "団体が見つかりません。"),
}

router = APIRouter(prefix="/api/v1/orgs/{organization_id}", tags=["organization-admin"], responses=ADMIN_ERRORS)


class AdminMember(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None
    role: Literal["member", "admin"]
    isOwner: bool


class OrganizationAdministration(BaseModel):
    organization: OrganizationSettings
    viewerRole: Literal["admin"]
    viewerIsOwner: bool
    canRotateInviteCode: bool
    canManageAdministrators: bool
    canEditProfile: bool
    members: list[AdminMember]


class RotatedInviteCode(BaseModel):
    organizationId: UUID
    inviteCode: str


class AdministratorUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    isAdmin: bool


def _require_admin_access(
    connection: Connection,
    user_id: UUID,
    organization_id: UUID,
    *,
    for_update: bool,
    require_owner: bool,
) -> dict[str, object]:
    """Verify active membership and owner/admin authority with deterministic org-first lock order."""
    if for_update:
        org_row = connection.execute(
            text("SELECT id, name, created_by FROM organizations WHERE id = :org FOR UPDATE"),
            {"org": organization_id},
        ).mappings().one_or_none()
        if org_row is None:
            raise ApiError(404, "NOT_FOUND", "団体が見つかりません。")
        caller_role = connection.execute(
            text("""
                SELECT role
                FROM memberships
                WHERE organization_id = :org AND user_id = :user AND status = 'active'
                FOR SHARE
            """),
            {"org": organization_id, "user": user_id},
        ).scalar_one_or_none()
    else:
        combined = connection.execute(
            text("""
                SELECT o.id, o.name, o.created_by, m.role
                FROM organizations o
                LEFT JOIN memberships m
                  ON m.organization_id = o.id AND m.user_id = :user AND m.status = 'active'
                WHERE o.id = :org
            """),
            {"org": organization_id, "user": user_id},
        ).mappings().one_or_none()
        if combined is None:
            raise ApiError(404, "NOT_FOUND", "団体が見つかりません。")
        org_row = combined
        caller_role = combined["role"]

    if caller_role is None:
        raise ApiError(404, "NOT_FOUND", "団体が見つかりません。")

    is_owner = org_row["created_by"] == user_id
    is_admin = is_owner or caller_role == "admin"
    if require_owner and not is_owner:
        raise ApiError(403, "FORBIDDEN", "作成者だけが管理者を変更できます。")
    if not is_admin:
        raise ApiError(403, "FORBIDDEN", "管理者権限が必要です。")

    return {
        "id": org_row["id"],
        "name": org_row["name"],
        "created_by": org_row["created_by"],
        "is_owner": is_owner,
    }


@router.get("/administration", response_model=OrganizationAdministration)
def get_administration(
    organization_id: UUID,
    user_id: UserId,
    connection: Database,
) -> OrganizationAdministration:
    org = _require_admin_access(
        connection, user_id, organization_id, for_update=False, require_owner=False
    )
    rows = connection.execute(
        text("""
            SELECT p.user_id AS id,
                   p.display_name AS "displayName",
                   p.avatar_url AS "avatarUrl",
                   CASE WHEN o.created_by = m.user_id THEN 'admin' ELSE m.role END AS role,
                   (o.created_by = m.user_id) IS TRUE AS "isOwner"
            FROM memberships m
            JOIN organizations o ON o.id = m.organization_id
            JOIN organization_profiles p
              ON p.organization_id = m.organization_id AND p.user_id = m.user_id
            WHERE m.organization_id = :org AND m.status = 'active'
            ORDER BY (o.created_by = m.user_id) DESC,
                     (CASE WHEN o.created_by = m.user_id THEN 'admin' ELSE m.role END = 'admin') DESC,
                     p.display_name ASC,
                     m.user_id ASC
        """),
        {"org": organization_id},
    ).mappings().all()
    is_owner = bool(org["is_owner"])
    return OrganizationAdministration(
        organization=read_settings(connection, organization_id),
        viewerRole="admin",
        viewerIsOwner=is_owner,
        canRotateInviteCode=True,
        canManageAdministrators=is_owner,
        canEditProfile=True,
        members=[AdminMember.model_validate(row) for row in rows],
    )


@router.post("/invite-code", response_model=RotatedInviteCode)
def rotate_invite_code(
    organization_id: UUID,
    user_id: UserId,
    connection: Database,
) -> RotatedInviteCode:
    _require_admin_access(connection, user_id, organization_id, for_update=True, require_owner=False)
    _, code = issue_invite(connection, name=None, organization_id=organization_id)
    return RotatedInviteCode(organizationId=organization_id, inviteCode=code)


@router.put(
    "/administrators/{member_id}",
    response_model=AdminMember,
    responses={
        409: error_description(
            "Owner administrator role cannot be revoked",
            "OWNER_IMMUTABLE",
            "作成者の管理者権限は解除できません。",
        )
    },
)
def set_administrator(
    organization_id: UUID,
    member_id: UUID,
    payload: AdministratorUpdate,
    user_id: UserId,
    connection: Database,
) -> AdminMember:
    org = _require_admin_access(connection, user_id, organization_id, for_update=True, require_owner=True)
    is_target_owner = member_id == user_id or member_id == org["created_by"]
    if is_target_owner and not payload.isAdmin:
        raise ApiError(409, "OWNER_IMMUTABLE", "作成者の管理者権限は解除できません。")

    target = connection.execute(
        text("""
            SELECT m.user_id AS id,
                   p.display_name AS "displayName",
                   p.avatar_url AS "avatarUrl",
                   m.role
            FROM memberships m
            JOIN organization_profiles p
              ON p.organization_id = m.organization_id AND p.user_id = m.user_id
            WHERE m.organization_id = :org AND m.user_id = :target AND m.status = 'active'
            FOR UPDATE OF m
        """),
        {"org": organization_id, "target": member_id},
    ).mappings().one_or_none()
    if target is None:
        raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません。")

    next_role: Literal["member", "admin"] = "admin" if (is_target_owner or payload.isAdmin) else "member"
    if target["role"] != next_role:
        connection.execute(
            text("""
                UPDATE memberships
                SET role = :role
                WHERE organization_id = :org AND user_id = :target AND status = 'active'
            """),
            {"role": next_role, "org": organization_id, "target": member_id},
        )

    return AdminMember(
        id=target["id"],
        displayName=target["displayName"],
        avatarUrl=target["avatarUrl"],
        role=next_role,
        isOwner=is_target_owner,
    )
