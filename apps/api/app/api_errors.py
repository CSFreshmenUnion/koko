from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


def error_description(description: str, code: str, message: str) -> dict:
    return {
        "model": ErrorResponse,
        "description": description,
        "content": {"application/json": {"example": {"error": {"code": code, "message": message}}}},
    }


AUTH_ERRORS = {
    401: error_description("Authentication required", "UNAUTHENTICATED", "ログインしてください。"),
    503: error_description("Authentication unavailable", "AUTH_UNAVAILABLE", "現在、認証を確認できません。"),
}

VALIDATION_ERRORS = {
    # FastAPI treats a documented 4XX response as covering automatic validation errors.
    "4XX": {"model": ErrorResponse, "description": "Client error"},
    400: error_description("Invalid input", "VALIDATION_ERROR", "入力内容を確認してください。"),
}
