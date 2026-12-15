from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth import AuthError
from app.me import router as me_router
from app.posts import PostError, router as posts_router

APP_NAME = "karno-api"

app = FastAPI(title=APP_NAME, version="0.1.0", openapi_url="/api/v1/openapi.json", docs_url="/api/docs")
app.include_router(me_router)
app.include_router(posts_router)


@app.exception_handler(PostError)
async def handle_post_error(_request: Request, error: PostError) -> JSONResponse:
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
