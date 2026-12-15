from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.main import app


class ExampleInput(BaseModel):
    count: int


def test_invalid_request_uses_api_error_contract():
    test_app = FastAPI(exception_handlers=app.exception_handlers)

    @test_app.post("/example")
    def create_example(payload: ExampleInput) -> ExampleInput:
        return payload

    with TestClient(test_app) as client:
        response = client.post("/example", json={"count": "invalid"})

    assert response.status_code == 400
    assert response.json() == {
        "error": {
            "code": "VALIDATION_ERROR",
            "message": "入力内容を確認してください。",
        }
    }
