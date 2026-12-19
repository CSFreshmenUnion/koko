"""Verify bearer tokens using the configured Supabase Auth project."""

import json
import re
from os import environ
from typing import Annotated
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request as URLRequest, urlopen
from uuid import UUID

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)
BEARER_TOKEN_PATTERN = re.compile(r"[A-Za-z0-9._~+/-]+={0,}\Z")


class AuthError(Exception):
    def __init__(self, status: int) -> None:
        self.status = status


def _is_valid_token(token: str) -> bool:
    # Reject values that cannot form a valid HTTP header (control chars, whitespace,
    # non-ASCII) as client errors instead of letting urllib raise ValueError (-> 503).
    return bool(token) and all("!" <= char <= "~" for char in token)


def get_authenticated_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    request: Request = None,
) -> UUID:
    if credentials is None or not _is_valid_token(credentials.credentials):
        raise AuthError(401)
    if not BEARER_TOKEN_PATTERN.fullmatch(credentials.credentials):
        raise AuthError(401)

    url = environ.get("SUPABASE_URL", "").strip().rstrip("/")
    key = environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
    parsed = urlsplit(url)
    local_http = (
        environ.get("SUPABASE_LOCAL_EMAIL_AUTH") == "true"
        and parsed.scheme == "http"
        and parsed.hostname in {"localhost", "127.0.0.1", "host.docker.internal"}
    )
    if not key or not parsed.hostname or (parsed.scheme != "https" and not local_http):
        raise AuthError(503)

    auth_request = URLRequest(
        f"{url}/auth/v1/user",
        headers={"apikey": key, "Authorization": f"Bearer {credentials.credentials}"},
    )
    try:
        with urlopen(auth_request, timeout=5) as response:
            payload = json.load(response)
        if payload.get("is_anonymous") is True or payload.get("role") != "authenticated":
            raise AuthError(401)
        user_id = UUID(payload["id"])
        if request is not None:
            request.state.auth_metadata = payload.get("user_metadata", {})
        return user_id
    except HTTPError as error:
        raise AuthError(401 if error.code in {401, 403} else 503) from None
    except (URLError, TimeoutError, KeyError, AttributeError, ValueError, TypeError):
        raise AuthError(503) from None
