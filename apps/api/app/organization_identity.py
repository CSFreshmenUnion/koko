"""Shared organization identity projection; never includes icon bytes in JSON."""
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel
from sqlalchemy import Connection, text

class OrganizationSettings(BaseModel):
    id: UUID
    name: str
    description: str
    iconVersion: UUID | None
    updatedAt: datetime

def read_settings(connection: Connection, organization_id: UUID) -> OrganizationSettings:
    row = connection.execute(text('''
        SELECT o.id,o.name,o.description,i.version AS "iconVersion",o.updated_at AS "updatedAt"
        FROM organizations o LEFT JOIN organization_icons i ON i.organization_id=o.id
        WHERE o.id=:org
    '''), {"org": organization_id}).mappings().one()
    return OrganizationSettings.model_validate(row)
