from io import BytesIO
from urllib.error import HTTPError
from uuid import UUID

import pytest
from fastapi.security import HTTPAuthorizationCredentials

from app import auth


def test_missing_token():
    with pytest.raises(auth.AuthError) as error:
        auth.get_authenticated_user_id(None)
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
