"""Shared request dependencies: transaction, signed-in user and active membership."""

from collections.abc import Iterator
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import Connection, Engine, text

from app.api_errors import ApiError
from app.auth import get_authenticated_user_id
from app.db import apply_request_timeouts, get_db_engine


def get_connection(engine: Annotated[Engine, Depends(get_db_engine)]) -> Iterator[Connection]:
    with engine.begin() as connection:
        apply_request_timeouts(connection)
        yield connection


# Function scope commits before the response is sent.
Database = Annotated[Connection, Depends(get_connection, scope="function")]
UserId = Annotated[UUID, Depends(get_authenticated_user_id)]


def resolve_organization(connection: Connection, user_id: UUID, explicit: UUID | None = None) -> UUID:
    if explicit is not None:
        found = connection.execute(text("SELECT organization_id FROM memberships WHERE user_id=:id AND organization_id=:org AND status='active' FOR SHARE"), {"id":user_id,"org":explicit}).scalar_one_or_none()
        if found is None:
            raise ApiError(404, "NOT_FOUND", "団体が見つかりません。")
        return found
    organizations = connection.execute(
        text("SELECT organization_id FROM memberships WHERE user_id = :id AND status = 'active' FOR SHARE"),
        {"id": user_id},
    ).scalars().all()
    if not organizations:
        raise ApiError(403, "NOT_MEMBER", "団体に参加してください。")
    if len(organizations) != 1:
        raise ApiError(409, "ORGANIZATION_REQUIRED", "団体を選択してください。")
    return organizations[0]


def request_organization(request: Request) -> UUID | None:
    value = request.path_params.get("organization_id")
    if value is None:
        return None
    try:
        return UUID(str(value))
    except ValueError:
        raise ApiError(400,"VALIDATION_ERROR","団体IDが無効です。") from None


def get_organization_id(user_id: UserId, connection: Database, request: Request) -> UUID:
    return resolve_organization(connection,user_id,request_organization(request))


OrganizationId = Annotated[UUID, Depends(get_organization_id)]
