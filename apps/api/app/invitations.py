"""Issue invitation codes from a trusted server terminal."""

import argparse
from hashlib import sha256
from secrets import token_hex
from uuid import UUID

from sqlalchemy import Connection, text
from sqlalchemy.exc import SQLAlchemyError

from app.db import create_db_engine


def hash_invite_code(code: str) -> str:
    return sha256(code.strip().casefold().encode("utf-8")).hexdigest()


def issue_invite(
    connection: Connection, *, name: str | None, organization_id: UUID | None
) -> tuple[UUID, str]:
    code = token_hex(16)
    code_hash = hash_invite_code(code)
    if organization_id is None:
        if name is None or not 1 <= len(name.strip()) <= 100:
            raise ValueError("Organization name must be between 1 and 100 characters.")
        organization_id = connection.execute(
            text("INSERT INTO organizations (name, invite_code_hash) VALUES (:name, :hash) RETURNING id"),
            {"name": name.strip(), "hash": code_hash},
        ).scalar_one()
    else:
        updated_id = connection.execute(
            text("UPDATE organizations SET invite_code_hash = :hash WHERE id = :id RETURNING id"),
            {"id": organization_id, "hash": code_hash},
        ).scalar_one_or_none()
        if updated_id is None:
            raise ValueError("Organization was not found.")
    return organization_id, code


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    operations = parser.add_mutually_exclusive_group(required=True)
    operations.add_argument("--create", metavar="NAME", help="Create an organization and issue its first code.")
    operations.add_argument("--rotate", type=UUID, metavar="ID", help="Replace an existing organization's code.")
    args = parser.parse_args()

    try:
        engine = create_db_engine()
        try:
            with engine.begin() as connection:
                organization_id, code = issue_invite(connection, name=args.create, organization_id=args.rotate)
        finally:
            engine.dispose()
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    except SQLAlchemyError:
        parser.exit(1, "Could not issue a code. Check the database connection and migrations.\n")
    print(f"Organization ID: {organization_id}")
    print(f"Invite code: {code}")


if __name__ == "__main__":
    main()
