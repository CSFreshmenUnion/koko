"""Shared request dependencies: transaction, signed-in user and active membership."""

from collections.abc import Iterator
from typing import Annotated
from uuid import UUID

from fastapi import Depends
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


def get_organization_id(user_id: UserId, connection: Database) -> UUID:
    organization_id = connection.execute(
        text("SELECT organization_id FROM memberships WHERE user_id = :id AND status = 'active' FOR SHARE"),
        {"id": user_id},
    ).scalar_one_or_none()
    if organization_id is None:
        raise ApiError(403, "NOT_MEMBER", "団体に参加してください。")
    return organization_id


OrganizationId = Annotated[UUID, Depends(get_organization_id)]
