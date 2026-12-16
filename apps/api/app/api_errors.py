from pydantic import BaseModel


class ApiError(Exception):
    """An expected failure returned in the API error format."""

    def __init__(self, status: int, code: str, message: str) -> None:
        self.status = status
        self.code = code
        self.message = message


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

MEMBER_ERRORS = {
    **AUTH_ERRORS,
    **VALIDATION_ERRORS,
    403: error_description("Organization membership required", "NOT_MEMBER", "団体に参加してください。"),
}
