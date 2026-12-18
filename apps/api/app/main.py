from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.activities import router as activities_router
from app.activity_posts import router as activity_posts_router
from app.api_errors import ApiError
from app.auth import AuthError
from app.likes import router as likes_router
from app.me import router as me_router
from app.members import router as members_router
from app.posts import router as posts_router
from app.social import router as social_router

APP_NAME = "karno-api"

app = FastAPI(title=APP_NAME, version="0.1.0", openapi_url="/api/v1/openapi.json", docs_url="/api/docs")
app.include_router(me_router)
app.include_router(posts_router)
app.include_router(likes_router)
app.include_router(members_router)
app.include_router(activities_router)
app.include_router(activity_posts_router)
app.include_router(social_router)


@app.exception_handler(ApiError)
async def handle_api_error(_request: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status,
        content={"error": {"code": error.code, "message": error.message}},
    )


@app.exception_handler(AuthError)
async def handle_auth_error(_request: Request, error: AuthError) -> JSONResponse:
    if error.status == 401:
        code, message = "UNAUTHENTICATED", "ログインしてください。"
    else:
        code, message = "AUTH_UNAVAILABLE", "現在、認証を確認できません。"
    return JSONResponse(status_code=error.status, content={"error": {"code": code, "message": message}})


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    _request: Request, _error: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "入力内容を確認してください。",
            }
        },
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": APP_NAME, "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/api")
def index() -> dict[str, object]:
    return {"name": APP_NAME, "version": app.version, "endpoints": ["/api/health"]}
