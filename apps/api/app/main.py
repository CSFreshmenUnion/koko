import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Request, APIRouter
from app.account import router as account_router
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.activities import router as activities_router
from app.activity_posts import router as activity_posts_router
from app.activity_ranking import router as activity_ranking_router
from app.api_errors import ApiError, VALIDATION_ERRORS, error_description
from app.auth import AuthError
from app.db import (
    DatabaseConfigurationError,
    check_database_readiness,
    get_db_engine,
    is_transient_db_error,
)
from app.likes import router as likes_router
from app.me import router as me_router
from app.members import router as members_router
from app.organization_admin import router as organization_admin_router
from app.organization_settings import router as organization_settings_router, image_router as organization_image_router
from app.posts import router as posts_router
from app.social import router as social_router

APP_NAME = "karno-api"
REQUEST_ID_HEADER = "X-Request-ID"
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
REQUEST_LOGGER = logging.getLogger("karno.request")


app = FastAPI(title=APP_NAME, version="0.1.0", openapi_url="/api/v1/openapi.json", docs_url="/api/docs")
app.include_router(me_router)
app.include_router(posts_router)
app.include_router(likes_router)
app.include_router(members_router)
app.include_router(activity_ranking_router)
app.include_router(activities_router)
app.include_router(activity_posts_router)
app.include_router(social_router)
app.include_router(account_router)
app.include_router(organization_admin_router)
app.include_router(organization_settings_router)
app.include_router(organization_image_router)

# Reuse the same endpoints and response contracts with explicit tenant context.
def explicit_organization_path(organization_id: UUID) -> None:
    """Declare and validate the tenant path in OpenAPI as well as at runtime."""

organization_router = APIRouter(prefix='/api/v1/orgs/{organization_id}', dependencies=[Depends(explicit_organization_path)])
for source in (me_router,posts_router,likes_router,members_router,activities_router,activity_posts_router,social_router,activity_ranking_router):
    for route in source.routes:
        suffix=route.path.removeprefix('/api/v1')
        if suffix=='/organizations/join':
            continue
        org_responses = {
            **VALIDATION_ERRORS,
            404: error_description("Organization not found", "NOT_FOUND", "団体が見つかりません。"),
            **route.responses,
        }
        organization_router.add_api_route(suffix,route.endpoint,methods=list(route.methods),
            response_model=route.response_model,status_code=route.status_code,
            responses=org_responses,tags=route.tags,name='org_'+route.name)
app.include_router(organization_router)


def resolve_request_id(raw_value: str | None) -> str:
    if isinstance(raw_value, str) and REQUEST_ID_PATTERN.fullmatch(raw_value):
        return raw_value
    return uuid4().hex


def _route_label(request: Request) -> str:
    route = request.scope.get("route")
    route_path = getattr(route, "path", None)
    return str(route_path) if route_path else request.url.path


def _emit_request_log(
    *,
    request_id: str,
    method: str,
    path: str,
    status_code: int,
    duration_ms: float,
    error_code: str | None = None,
    error_type: str | None = None,
) -> None:
    payload: dict[str, object] = {
        "request_id": request_id,
        "method": method,
        "path": path,
        "status_code": status_code,
        "duration_ms": round(duration_ms, 2),
    }
    if error_code is not None:
        payload["error_code"] = error_code
    if error_type is not None:
        payload["error_type"] = error_type
    level = logging.ERROR if status_code >= 500 else logging.INFO
    REQUEST_LOGGER.log(level, json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


def _emit_request_log_once(
    request: Request,
    *,
    request_id: str,
    method: str,
    path: str,
    status_code: int,
    duration_ms: float,
    error_code: str | None = None,
    error_type: str | None = None,
) -> None:
    if getattr(request.state, "request_log_emitted", False):
        return
    request.state.request_log_emitted = True
    _emit_request_log(
        request_id=request_id,
        method=method,
        path=path,
        status_code=status_code,
        duration_ms=duration_ms,
        error_code=error_code,
        error_type=error_type,
    )


def _ensure_request_id(request: Request) -> str:
    existing = getattr(request.state, "request_id", None)
    if isinstance(existing, str) and REQUEST_ID_PATTERN.fullmatch(existing):
        return existing
    request_id = resolve_request_id(request.headers.get(REQUEST_ID_HEADER))
    request.state.request_id = request_id
    return request_id


def _api_security_headers(request: Request) -> dict[str, str]:
    if request.url.path == "/api/v1" or request.url.path.startswith("/api/v1/"):
        return {
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        }
    return {}


def _error_response(
    request: Request,
    status_code: int,
    code: str,
    message: str,
    *,
    error_type: str | None = None,
) -> JSONResponse:
    request_id = _ensure_request_id(request)
    request.state.error_code = code
    if error_type is not None:
        request.state.error_type = error_type
    headers = {REQUEST_ID_HEADER: request_id, **_api_security_headers(request)}
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
        headers=headers,
    )


@app.middleware("http")
async def attach_request_id_and_log(request: Request, call_next):
    request_id = _ensure_request_id(request)
    request.state.error_code = None
    request.state.error_type = None
    request.state.request_log_emitted = False
    started_at = time.perf_counter()
    request.state.started_at = started_at
    response = await call_next(request)
    response.headers[REQUEST_ID_HEADER] = request_id
    for name, value in _api_security_headers(request).items():
        response.headers.setdefault(name, value)
    _emit_request_log_once(
        request,
        request_id=request_id,
        method=request.method,
        path=_route_label(request),
        status_code=response.status_code,
        duration_ms=(time.perf_counter() - started_at) * 1000,
        error_code=getattr(request.state, "error_code", None),
        error_type=getattr(request.state, "error_type", None),
    )
    return response


@app.exception_handler(ApiError)
async def handle_api_error(request: Request, error: ApiError) -> JSONResponse:
    return _error_response(request, error.status, error.code, error.message)


@app.exception_handler(AuthError)
async def handle_auth_error(request: Request, error: AuthError) -> JSONResponse:
    if error.status == 401:
        code, message = "UNAUTHENTICATED", "ログインしてください。"
    else:
        code, message = "AUTH_UNAVAILABLE", "現在、認証を確認できません。"
    return _error_response(request, error.status, code, message)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    request: Request, _error: RequestValidationError
) -> JSONResponse:
    return _error_response(request, 400, "VALIDATION_ERROR", "入力内容を確認してください。")


@app.exception_handler(DatabaseConfigurationError)
async def handle_database_configuration_error(
    request: Request, error: DatabaseConfigurationError
) -> JSONResponse:
    return _error_response(
        request,
        503,
        "DATABASE_UNAVAILABLE",
        "現在、データベースに接続できません。しばらくしてからもう一度お試しください。",
        error_type=type(error).__name__,
    )


@app.exception_handler(SQLAlchemyError)
async def handle_sqlalchemy_error(request: Request, error: SQLAlchemyError) -> JSONResponse:
    if is_transient_db_error(error):
        return _error_response(
            request,
            503,
            "DATABASE_UNAVAILABLE",
            "現在、データベースに接続できません。しばらくしてからもう一度お試しください。",
            error_type=type(error).__name__,
        )
    return _error_response(
        request,
        500,
        "INTERNAL_ERROR",
        "サーバーでエラーが発生しました。しばらくしてからもう一度お試しください。",
        error_type=type(error).__name__,
    )


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, error: Exception) -> JSONResponse:
    started_at = getattr(request.state, "started_at", None)
    duration_ms = (time.perf_counter() - started_at) * 1000 if isinstance(started_at, float) else 0.0
    _emit_request_log_once(
        request,
        request_id=_ensure_request_id(request),
        method=request.method,
        path=_route_label(request),
        status_code=500,
        duration_ms=duration_ms,
        error_code="INTERNAL_ERROR",
        error_type=type(error).__name__,
    )
    return _error_response(
        request,
        500,
        "INTERNAL_ERROR",
        "サーバーでエラーが発生しました。しばらくしてからもう一度お試しください。",
        error_type=type(error).__name__,
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": APP_NAME, "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get(
    "/api/ready",
    responses={
        200: {"description": "Database and schema are ready"},
        503: error_description(
            "Database or schema unavailable",
            "DATABASE_UNAVAILABLE",
            "現在、データベースに接続できません。しばらくしてからもう一度お試しください。",
        ),
    },
)
def ready(engine: Annotated[Engine, Depends(get_db_engine)]) -> dict[str, str]:
    state = check_database_readiness(engine)
    if state == "schema_not_ready":
        raise ApiError(503, "SCHEMA_NOT_READY", "データベースのスキーマが最新ではありません。")
    if state != "ok":
        raise ApiError(
            503,
            "DATABASE_UNAVAILABLE",
            "現在、データベースに接続できません。しばらくしてからもう一度お試しください。",
        )
    return {
        "status": "ok",
        "service": APP_NAME,
        "database": "ok",
        "schema": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api")
def index() -> dict[str, object]:
    return {"name": APP_NAME, "version": app.version, "endpoints": ["/api/health", "/api/ready"]}
