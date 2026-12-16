"""Verify bearer tokens using the configured Supabase Auth project."""

import json
from os import environ
from typing import Annotated
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import UUID

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)


class AuthError(Exception):
    def __init__(self, status: int) -> None:
        self.status = status


def get_authenticated_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> UUID:
    if credentials is None:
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

    request = Request(
        f"{url}/auth/v1/user",
        headers={"apikey": key, "Authorization": f"Bearer {credentials.credentials}"},
    )
    try:
        with urlopen(request, timeout=5) as response:
            payload = json.load(response)
        if payload.get("is_anonymous") is True or payload.get("role") != "authenticated":
            raise AuthError(401)
        return UUID(payload["id"])
    except HTTPError as error:
        raise AuthError(401 if error.code in {401, 403} else 503) from None
    except (URLError, TimeoutError, KeyError, AttributeError, ValueError, TypeError):
        raise AuthError(503) from None
