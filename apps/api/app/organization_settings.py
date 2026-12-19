"""Member-visible organization identity and administrator-only updates."""
from io import BytesIO
from typing import Annotated, Self
from uuid import UUID, uuid4
import warnings

from fastapi import APIRouter, Depends, Request, Response
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool
from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints, model_validator
from sqlalchemy import Connection, Engine, text

from app.access import Database, UserId, resolve_organization
from app.api_errors import AUTH_ERRORS, VALIDATION_ERRORS, ApiError, error_description
from app.db import apply_request_timeouts, get_db_engine
from app.organization_admin import ADMIN_ERRORS, _require_admin_access
from app.organization_identity import OrganizationSettings, read_settings
from app.tags import check_storable

MAX_ICON_BYTES = 2 * 1024 * 1024
IMAGE_TYPES = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
router = APIRouter(prefix="/api/v1/orgs/{organization_id}", tags=["organization-settings"], responses=ADMIN_ERRORS)
image_router = APIRouter(prefix="/api/v1/account/organizations", tags=["organization-settings"], responses={**AUTH_ERRORS, **VALIDATION_ERRORS, 404: error_description("No icon or membership", "NOT_FOUND", "アイコンが見つかりません。")})

class OrganizationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100), AfterValidator(check_storable)] | None = None
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500), AfterValidator(check_storable)] | None = None

    @model_validator(mode="after")
    def valid_changes(self) -> Self:
        if not self.model_fields_set or any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError("変更する項目を指定してください。")
        return self

@router.get("/profile", response_model=OrganizationSettings)
def get_profile(organization_id: UUID, user_id: UserId, connection: Database):
    resolve_organization(connection, user_id, organization_id)
    return read_settings(connection, organization_id)

@router.patch("/profile", response_model=OrganizationSettings)
def patch_profile(organization_id: UUID, payload: OrganizationUpdate, user_id: UserId, connection: Database):
    _require_admin_access(connection, user_id, organization_id, for_update=True, require_owner=False)
    connection.execute(text('''UPDATE organizations SET
        name=COALESCE(CAST(:name AS text),name), description=COALESCE(CAST(:description AS text),description),
        updated_at=CURRENT_TIMESTAMP WHERE id=:org
    '''), {"name": payload.name, "description": payload.description, "org": organization_id})
    return read_settings(connection, organization_id)

def normalize_icon(content: bytes, content_type: str) -> bytes:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content)) as image:
                if image.format != IMAGE_TYPES[content_type] or image.width > 4096 or image.height > 4096 or image.width * image.height > 16_000_000:
                    raise ValueError("画像形式または画像サイズが不正です。")
                image.verify()
            with Image.open(BytesIO(content)) as image:
                normalized = ImageOps.exif_transpose(image).convert("RGBA")
                normalized.thumbnail((256, 256), Image.Resampling.LANCZOS)
                clean = Image.new("RGBA", normalized.size)
                clean.paste(normalized)
                output = BytesIO()
                clean.save(output, format="PNG")
                return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise ApiError(400, "INVALID_IMAGE", "画像を読み込めません。PNG・JPEG・WebPの有効な画像を選んでください。") from None

def _check_icon_admin(engine: Engine, user_id: UUID, organization_id: UUID, *, for_update: bool) -> None:
    with engine.begin() as connection:
        apply_request_timeouts(connection)
        _require_admin_access(connection, user_id, organization_id, for_update=for_update, require_owner=False)


def _store_icon(engine: Engine, user_id: UUID, organization_id: UUID, content: bytes) -> OrganizationSettings:
    with engine.begin() as connection:
        apply_request_timeouts(connection)
        _require_admin_access(connection, user_id, organization_id, for_update=True, require_owner=False)
        connection.execute(text('''INSERT INTO organization_icons(organization_id,version,content)
            VALUES (:org,:version,:content) ON CONFLICT(organization_id) DO UPDATE
            SET version=EXCLUDED.version,content=EXCLUDED.content,updated_at=CURRENT_TIMESTAMP
        '''), {"org": organization_id, "version": uuid4(), "content": content})
        connection.execute(text("UPDATE organizations SET updated_at=CURRENT_TIMESTAMP WHERE id=:org"), {"org": organization_id})
        return read_settings(connection, organization_id)

@router.put("/icon", response_model=OrganizationSettings, responses={
    413: error_description("Icon too large", "IMAGE_TOO_LARGE", "画像は2MB以内にしてください。"),
    415: error_description("Unsupported image type", "UNSUPPORTED_IMAGE_TYPE", "PNG・JPEG・WebPを選んでください。"),
}, openapi_extra={"requestBody": {"required": True, "content": {mime: {"schema": {"type": "string", "format": "binary"}} for mime in IMAGE_TYPES}}})
async def put_icon(
    organization_id: UUID,
    request: Request,
    user_id: UserId,
    engine: Annotated[Engine, Depends(get_db_engine)],
) -> OrganizationSettings:
    await run_in_threadpool(_check_icon_admin, engine, user_id, organization_id, for_update=False)
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in IMAGE_TYPES:
        raise ApiError(415, "UNSUPPORTED_IMAGE_TYPE", "PNG・JPEG・WebPを選んでください。")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_ICON_BYTES:
            raise ApiError(413, "IMAGE_TOO_LARGE", "画像は2MB以内にしてください。")
        data.extend(chunk)
    normalized = await run_in_threadpool(normalize_icon, bytes(data), content_type)
    return await run_in_threadpool(_store_icon, engine, user_id, organization_id, normalized)

@router.delete("/icon", response_model=OrganizationSettings)
def remove_icon(organization_id: UUID, user_id: UserId, connection: Database):
    _require_admin_access(connection, user_id, organization_id, for_update=True, require_owner=False)
    connection.execute(text("DELETE FROM organization_icons WHERE organization_id=:org"), {"org": organization_id})
    connection.execute(text("UPDATE organizations SET updated_at=CURRENT_TIMESTAMP WHERE id=:org"), {"org": organization_id})
    return read_settings(connection, organization_id)

@image_router.get("/{organization_id}/icon", response_class=Response, responses={200: {"content": {"image/png": {"schema": {"type": "string", "format": "binary"}}}}})
def get_icon(organization_id: UUID, user_id: UserId, connection: Database):
    resolve_organization(connection, user_id, organization_id)
    content = connection.execute(text("SELECT content FROM organization_icons WHERE organization_id=:org"), {"org": organization_id}).scalar_one_or_none()
    if content is None:
        raise ApiError(404, "NOT_FOUND", "アイコンが見つかりません。")
    return Response(bytes(content), media_type="image/png", headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
