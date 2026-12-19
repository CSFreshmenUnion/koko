from io import BytesIO
from urllib.error import HTTPError, URLError
from uuid import UUID

import pytest
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient

from app import auth
from app.db import get_db_engine
from app.main import app


def test_missing_token():
    with pytest.raises(auth.AuthError) as error:
        auth.get_authenticated_user_id(None)
    assert error.value.status == 401


@pytest.mark.parametrize("token", ["", "has space", "bad\r\nheader", "control\x7f", "日本語"])
def test_invalid_bearer_tokens_are_rejected_before_upstream_call(monkeypatch, token):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setattr(auth, "urlopen", lambda *_args, **_kwargs: pytest.fail("invalid token reached Supabase"))
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(auth.AuthError) as error:
        auth.get_authenticated_user_id(credentials)
    assert error.value.status == 401


@pytest.mark.parametrize(
    ("url", "enabled", "allowed"),
    [
        ("http://host.docker.internal:54321", "true", True),
        ("http://127.0.0.1:54321", "false", False),
        ("http://example.invalid", "true", False),
    ],
)
def test_http_requires_explicit_local_auth(monkeypatch, url, enabled, allowed):
    monkeypatch.setenv("SUPABASE_URL", url)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setenv("SUPABASE_LOCAL_EMAIL_AUTH", enabled)
    user_id = UUID("dbccfaac-463c-408f-b28a-f8776039ea12")

    def fetch(request, timeout):
        assert allowed
        assert request.full_url == f"{url}/auth/v1/user"
        return BytesIO(f'{{"id":"{user_id}","role":"authenticated"}}'.encode())

    monkeypatch.setattr(auth, "urlopen", fetch)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="example-token")
    if allowed:
        assert auth.get_authenticated_user_id(credentials) == user_id
    else:
        with pytest.raises(auth.AuthError) as error:
            auth.get_authenticated_user_id(credentials)
        assert error.value.status == 503


@pytest.mark.parametrize("status", [200, 401, 503])
def test_supabase_token_verification(monkeypatch, status):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    user_id = UUID("dbccfaac-463c-408f-b28a-f8776039ea12")

    def fetch(request, timeout):
        assert request.full_url == "https://example.invalid/auth/v1/user"
        assert request.get_header("Authorization") == "Bearer example-token"
        if status != 200:
            raise HTTPError(request.full_url, status, "test", None, None)
        return BytesIO(f'{{"id":"{user_id}","role":"authenticated"}}'.encode())

    monkeypatch.setattr(auth, "urlopen", fetch)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="example-token")
    if status == 200:
        assert auth.get_authenticated_user_id(credentials) == user_id
    else:
        with pytest.raises(auth.AuthError) as error:
            auth.get_authenticated_user_id(credentials)
        assert error.value.status == status


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ('{"id":"dbccfaac-463c-408f-b28a-f8776039ea12","role":"authenticated","is_anonymous":true}', 401),
        ('{"id":"dbccfaac-463c-408f-b28a-f8776039ea12","role":"service_role"}', 401),
    ],
)
def test_rejected_token_claims(payload, expected, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setattr(auth, "urlopen", lambda *_args, **_kwargs: BytesIO(payload.encode()))
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="example-token")
    with pytest.raises(auth.AuthError) as error:
        auth.get_authenticated_user_id(credentials)
    assert error.value.status == expected


@pytest.mark.parametrize("failure", ["expired", "connection", "timeout", "json", "settings"])
def test_auth_failures_have_expected_status(monkeypatch, failure):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    def fetch(request, timeout):
        if failure == "expired":
            raise HTTPError(request.full_url, 401, "expired", None, None)
        if failure == "connection":
            raise URLError("offline")
        if failure == "timeout":
            raise TimeoutError
        return BytesIO(b"{")

    monkeypatch.setattr(auth, "urlopen", fetch)
    if failure == "settings":
        monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="example-token")
    with pytest.raises(auth.AuthError) as error:
        auth.get_authenticated_user_id(credentials)
    assert error.value.status == (401 if failure == "expired" else 503)


def test_auth_errors_use_http_error_envelope(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: None)
    monkeypatch.setattr(auth, "urlopen", lambda *_args, **_kwargs: BytesIO(b'{"role":"bad"}'))
    with TestClient(app) as client:
        response = client.get("/api/v1/me", headers={"Authorization": "Bearer fake"})
        anonymous = client.get("/api/v1/me")
    envelope = {"error": {"code": "UNAUTHENTICATED", "message": "ログインしてください。"}}
    assert response.status_code == 401 and response.json() == envelope
    assert anonymous.status_code == 401 and anonymous.json() == envelope
