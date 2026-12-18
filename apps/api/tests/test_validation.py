from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from app.access import get_connection
from app.activity_posts import ActivityPostInput
from app.auth import get_authenticated_user_id
from app.db import get_db_engine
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


def _override_auth_without_db(monkeypatch):
    def fake_connection():
        yield object()

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_connection, fake_connection)
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: object())


@pytest.mark.parametrize(
    "path",
    ["/api/v1/organizations/join", "/api/v1/account/organizations/join"],
)
@pytest.mark.parametrize(
    "raw_body",
    [
        b'{"inviteCode": "abc", "extraField": 1}',
        b'{"inviteCode": "abc\\u0000def"}',
        b'{"inviteCode": "   "}',
        b'{"inviteCode": "\\ud800"}',
    ],
)
def test_join_endpoints_reject_extra_nul_whitespace_and_surrogates(monkeypatch, path, raw_body):
    _override_auth_without_db(monkeypatch)
    with TestClient(app) as client:
        response = client.post(path, content=raw_body, headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "LoGeek", "extraField": True},
        {"name": "   "},
        {"name": "a" * 101},
        {"name": "Lo\x00Geek"},
        {"name": "LoGeek", "description": "desc\x00"},
    ],
)
def test_create_organization_rejects_invalid_and_extra_inputs(monkeypatch, payload):
    _override_auth_without_db(monkeypatch)
    with TestClient(app) as client:
        response = client.post("/api/v1/account/organizations", json=payload)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize(
    "path,payload",
    [
        (f"/api/v1/orgs/{uuid4()}/administrators/{uuid4()}", {"isAdmin": True, "extra": 1}),
        (f"/api/v1/orgs/{uuid4()}/administrators/{uuid4()}", {"isAdmin": "not-a-bool"}),
        ("/api/v1/orgs/not-a-uuid/administrators/" + str(uuid4()), {"isAdmin": True}),
    ],
)
def test_set_administrator_rejects_extra_and_invalid_inputs(monkeypatch, path, payload):
    _override_auth_without_db(monkeypatch)
    with TestClient(app) as client:
        response = client.put(path, json=payload)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize(
    "payload",
    [
        {"kind": "result", "content": "ok", "extra": 1},
        {"kind": "unknown", "content": "ok"},
        {"kind": "result", "content": "   "},
        {"kind": "result", "content": "bad\x00text"},
        {"kind": "result", "content": "bad\ud800text"},
    ],
)
def test_activity_post_input_rejects_unstorable_and_invalid_inputs(payload):
    with pytest.raises(ValidationError):
        ActivityPostInput.model_validate(payload)
