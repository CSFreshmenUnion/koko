"""Concurrency, latency, and fail-closed outage tests for Supabase Auth checks (#98)."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import threading
import time
from urllib.error import HTTPError, URLError
from uuid import UUID, uuid4

from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
import pytest

from app import auth
from app.main import app


def test_concurrent_delayed_valid_tokens_succeed_in_parallel(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    lock = threading.Lock()
    calls = 0
    mapping = {f"token-{i}": uuid4() for i in range(16)}

    def delayed_urlopen(request, timeout):
        nonlocal calls
        assert timeout == 5
        token = request.headers["Authorization"].removeprefix("Bearer ")
        with lock:
            calls += 1
        time.sleep(0.05)
        return BytesIO(json.dumps({"id": str(mapping[token]), "role": "authenticated", "is_anonymous": False}).encode())

    monkeypatch.setattr(auth, "urlopen", delayed_urlopen)

    started = time.perf_counter()
    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(
            pool.map(
                lambda tok: auth.get_authenticated_user_id(
                    HTTPAuthorizationCredentials(scheme="Bearer", credentials=tok)
                ),
                mapping.keys(),
            )
        )
    elapsed = time.perf_counter() - started

    assert calls == 16
    assert results == [mapping[f"token-{i}"] for i in range(16)]
    assert elapsed < 0.6


def test_concurrent_revoked_and_anonymous_tokens_always_raise_401(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    lock = threading.Lock()
    calls = 0

    def reject_urlopen(request, timeout):
        nonlocal calls
        token = request.headers["Authorization"].removeprefix("Bearer ")
        with lock:
            calls += 1
        idx = int(token.removeprefix("bad-"))
        if idx % 4 == 0:
            raise HTTPError(request.full_url, 401, "expired", None, None)
        if idx % 4 == 1:
            raise HTTPError(request.full_url, 403, "forbidden", None, None)
        if idx % 4 == 2:
            return BytesIO(json.dumps({"id": str(uuid4()), "role": "authenticated", "is_anonymous": True}).encode())
        return BytesIO(json.dumps({"id": str(uuid4()), "role": "anon"}).encode())

    monkeypatch.setattr(auth, "urlopen", reject_urlopen)

    def call_one(idx: int) -> int:
        with pytest.raises(auth.AuthError) as error:
            auth.get_authenticated_user_id(
                HTTPAuthorizationCredentials(scheme="Bearer", credentials=f"bad-{idx}")
            )
        return error.value.status

    with ThreadPoolExecutor(max_workers=16) as pool:
        statuses = list(pool.map(call_one, range(16)))

    assert calls == 16
    assert all(status == 401 for status in statuses)


def test_concurrent_upstream_outages_fail_closed_503_without_retry_amplification(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    lock = threading.Lock()
    calls = 0

    def failing_urlopen(request, timeout):
        nonlocal calls
        token = request.headers["Authorization"].removeprefix("Bearer ")
        with lock:
            calls += 1
        mode = int(token.removeprefix("err-")) % 7
        if mode == 0:
            raise HTTPError(request.full_url, 429, "rate limited", None, None)
        if mode == 1:
            raise HTTPError(request.full_url, 500, "internal", None, None)
        if mode == 2:
            raise HTTPError(request.full_url, 502, "bad gateway", None, None)
        if mode == 3:
            raise HTTPError(request.full_url, 503, "unavailable", None, None)
        if mode == 4:
            raise TimeoutError("timed out")
        if mode == 5:
            raise URLError("network error")
        return BytesIO(b"{malformed-json")

    monkeypatch.setattr(auth, "urlopen", failing_urlopen)

    def call_one(idx: int) -> int:
        with pytest.raises(auth.AuthError) as error:
            auth.get_authenticated_user_id(
                HTTPAuthorizationCredentials(scheme="Bearer", credentials=f"err-{idx}")
            )
        return error.value.status

    with ThreadPoolExecutor(max_workers=14) as pool:
        statuses = list(pool.map(call_one, range(14)))

    assert calls == 14
    assert all(status == 503 for status in statuses)


def test_http_endpoints_preserve_401_and_503_envelopes_on_auth_failures(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    monkeypatch.setattr(
        auth,
        "urlopen",
        lambda req, timeout: (_ for _ in ()).throw(HTTPError(req.full_url, 401, "expired", None, None)),
    )
    with TestClient(app) as client:
        unauth_res = client.get("/api/v1/account", headers={"Authorization": "Bearer revoked-token"})
    assert unauth_res.status_code == 401
    assert unauth_res.json()["error"]["code"] == "UNAUTHENTICATED"

    monkeypatch.setattr(auth, "urlopen", lambda req, timeout: (_ for _ in ()).throw(TimeoutError()))
    with TestClient(app) as client:
        unavailable_res = client.get("/api/v1/account", headers={"Authorization": "Bearer valid-looking-token"})
    assert unavailable_res.status_code == 503
    assert unavailable_res.json()["error"]["code"] == "AUTH_UNAVAILABLE"


@pytest.mark.parametrize("token", ["bad\ntoken", "bad\rtoken", "bad\x00token", "bad\x7ftoken", "トークン", "bad token", ""])
def test_malformed_bearer_token_returns_401_without_calling_auth(monkeypatch, token):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")

    def unexpected_urlopen(request, timeout):
        raise AssertionError("urlopen must not be called for malformed tokens")

    monkeypatch.setattr(auth, "urlopen", unexpected_urlopen)

    with pytest.raises(auth.AuthError) as raised:
        auth.get_authenticated_user_id(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token))
    assert raised.value.status == 401
