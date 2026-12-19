"""Private account template and explicit organization membership entry points."""
from datetime import datetime
from secrets import token_hex
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit
from uuid import UUID
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, AfterValidator, model_validator
from sqlalchemy import Connection, text
from app.access import Database, UserId
from app.me import JoinOrganizationRequest, Me, OrganizationSummary, read_org_me, record_invite_attempt
from app.api_errors import AUTH_ERRORS, VALIDATION_ERRORS, error_description
from app.invitations import hash_invite_code
from app.tags import check_storable

router=APIRouter(prefix='/api/v1/account',tags=['account'],responses=AUTH_ERRORS)

class Account(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None
    bio: str

class AccountUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid')
    displayName: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=30),AfterValidator(check_storable)]=Field(default_factory=lambda:None)
    bio: Annotated[str,StringConstraints(strip_whitespace=True,max_length=500),AfterValidator(check_storable)]=Field(default_factory=lambda:None)
    @model_validator(mode='after')
    def nonempty(self)->Self:
        if not self.model_fields_set:raise ValueError('A field is required')
        return self

class Membership(OrganizationSummary):
    description: str = ""
    iconVersion: UUID | None = None
    joinedAt: datetime
    role: Literal["member", "admin"] = "member"
    isOwner: bool = False


class MembershipPage(BaseModel):
    items: list[Membership]


class JoinedOrganization(BaseModel):
    organization: Membership
    profile: Me


class CreateOrganizationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
        AfterValidator(check_storable),
    ]
    description: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=500),
        AfterValidator(check_storable),
    ] = ""


class CreatedOrganization(BaseModel):
    organization: Membership
    profile: Me
    inviteCode: str

def initial_metadata(request: Request):
    metadata=getattr(request.state,'auth_metadata',{})
    if not isinstance(metadata,dict):metadata={}
    name='メンバー'
    for key in ('name','full_name','preferred_username'):
        value=metadata.get(key)
        if isinstance(value,str) and value.strip():
            try:name=check_storable(value.strip())[:30]
            except ValueError:continue
            break
    avatar=metadata.get('avatar_url') or metadata.get('picture')
    if not isinstance(avatar,str) or len(avatar)>2048:avatar=None
    if avatar:
        try:
            parsed=urlsplit(check_storable(avatar))
            if parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password:avatar=None
        except ValueError:avatar=None
    return name,avatar

def ensure_account(db: Connection,user,request: Request):
    name,avatar=initial_metadata(request)
    db.execute(text('INSERT INTO users(id,display_name,avatar_url) VALUES (:id,:name,:avatar) ON CONFLICT(id) DO NOTHING'),{'id':user,'name':name,'avatar':avatar})

def read_account(db,user):
    row=db.execute(text('SELECT id,display_name AS "displayName",avatar_url AS "avatarUrl",bio FROM users WHERE id=:id'),{'id':user}).mappings().one()
    return Account(id=str(row['id']),displayName=row['displayName'],avatarUrl=row['avatarUrl'],bio=row['bio'])

@router.get('')
def get_account(user_id: UserId,connection: Database,request: Request)->Account:
    ensure_account(connection,user_id,request)
    return read_account(connection,user_id)

@router.patch('',responses=VALIDATION_ERRORS)
def patch_account(payload: AccountUpdate,user_id: UserId,connection: Database,request: Request)->Account:
    ensure_account(connection,user_id,request)
    connection.execute(text('UPDATE users SET display_name=COALESCE(CAST(:name AS text),display_name),bio=COALESCE(CAST(:bio AS text),bio) WHERE id=:id'),{'id':user_id,'name':payload.displayName,'bio':payload.bio})
    return read_account(connection,user_id)

@router.get('/organizations')
def organizations(user_id: UserId,connection: Database,request: Request)->MembershipPage:
    ensure_account(connection,user_id,request)
    rows=connection.execute(text("""
        SELECT o.id, o.name, o.description, i.version AS "iconVersion", m.joined_at AS "joinedAt",
               CASE WHEN o.created_by = m.user_id THEN 'admin' ELSE m.role END AS role,
               (o.created_by = m.user_id) IS TRUE AS "isOwner"
        FROM memberships m
        JOIN organizations o ON o.id = m.organization_id
        LEFT JOIN organization_icons i ON i.organization_id = o.id
        WHERE m.user_id = :id AND m.status = 'active'
        ORDER BY o.name, o.id
    """),{'id':user_id}).mappings().all()
    return MembershipPage(items=[Membership.model_validate(row) for row in rows])


@router.post("/organizations", status_code=201, response_model=CreatedOrganization, responses=VALIDATION_ERRORS)
def create_organization(
    payload: CreateOrganizationRequest,
    user_id: UserId,
    connection: Database,
    request: Request,
) -> CreatedOrganization:
    ensure_account(connection, user_id, request)
    # Lock the user row before creating the org/membership/profile atomically.
    connection.execute(text("SELECT id FROM users WHERE id = :id FOR UPDATE"), {"id": user_id})
    invite_code = token_hex(16)
    invite_hash = hash_invite_code(invite_code)
    org_row = connection.execute(
        text("""
            INSERT INTO organizations (name, description, invite_code_hash, created_by)
            VALUES (:name, :description, :hash, :created_by)
            RETURNING id, name
        """),
        {
            "name": payload.name,
            "description": payload.description,
            "hash": invite_hash,
            "created_by": user_id,
        },
    ).mappings().one()
    org_id = org_row["id"]
    joined_at = connection.execute(
        text("""
            INSERT INTO memberships (organization_id, user_id, role, status)
            VALUES (:org, :user, 'admin', 'active')
            RETURNING joined_at
        """),
        {"org": org_id, "user": user_id},
    ).scalar_one()
    connection.execute(
        text("""
            UPDATE organization_profiles
            SET profile_completed = true
            WHERE organization_id = :org AND user_id = :user
        """),
        {"org": org_id, "user": user_id},
    )
    profile = read_org_me(connection, user_id, org_id)
    return CreatedOrganization(
        organization=Membership(
            id=org_id,
            name=org_row["name"],
            description=payload.description,
            joinedAt=joined_at,
            role="admin",
            isOwner=True,
        ),
        profile=profile,
        inviteCode=invite_code,
    )

@router.post('/organizations/join',status_code=201,response_model=JoinedOrganization,responses={
    **VALIDATION_ERRORS,
    404:error_description('Invalid code','INVALID_INVITE_CODE','招待コードが無効です。'),
    409:error_description('Already joined','ALREADY_JOINED','この団体への参加記録があります。'),
    429:{**error_description('Rate limited','RATE_LIMITED','時間をおいて再試行してください。'),
         'headers':{'Retry-After':{'schema':{'type':'integer'}}}},
})
def join(payload: JoinOrganizationRequest,user_id: UserId,connection: Database,request: Request):
    ensure_account(connection,user_id,request)
    # Serializes joins and template edits for this person without globally selecting a tenant.
    connection.execute(text('SELECT id FROM users WHERE id=:id FOR UPDATE'),{'id':user_id})
    retry=record_invite_attempt(connection,user_id)
    def failure(status,code,message,headers=None):
        return JSONResponse(status_code=status,content={'error':{'code':code,'message':message}},headers=headers)
    if retry is not None:return failure(429,'RATE_LIMITED','時間をおいて再試行してください。',{'Retry-After':str(retry)})
    org=connection.execute(text('SELECT id FROM organizations WHERE invite_code_hash=:hash FOR SHARE'),{'hash':hash_invite_code(payload.inviteCode)}).scalar_one_or_none()
    if org is None:return failure(404,'INVALID_INVITE_CODE','招待コードが無効です。')
    inserted=connection.execute(text('INSERT INTO memberships(organization_id,user_id) VALUES (:org,:id) ON CONFLICT(organization_id,user_id) DO NOTHING RETURNING organization_id'),{'org':org,'id':user_id}).scalar_one_or_none()
    if inserted is None:return failure(409,'ALREADY_JOINED','この団体への参加記録があります。')
    connection.execute(text('UPDATE organization_profiles SET profile_completed=true WHERE organization_id=:org AND user_id=:id'),{'org':org,'id':user_id})
    profile=read_org_me(connection,user_id,org)
    organization = connection.execute(text("""
        SELECT o.id, o.name, o.description, i.version AS "iconVersion", m.joined_at AS "joinedAt",
               CASE WHEN o.created_by = m.user_id THEN 'admin' ELSE m.role END AS role,
               (o.created_by = m.user_id) IS TRUE AS "isOwner"
        FROM organizations o
        JOIN memberships m ON m.organization_id = o.id AND m.user_id = :user
        LEFT JOIN organization_icons i ON i.organization_id = o.id
        WHERE o.id = :org AND m.status = 'active'
    """), {"org": org, "user": user_id}).mappings().one()
    return {'organization': Membership.model_validate(organization), 'profile': profile}
