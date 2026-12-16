"""Text checks and tag normalization shared by posts, profiles and activities."""

from collections.abc import Iterable
from unicodedata import normalize


def check_storable(value: str) -> str:
    """Reject text PostgreSQL cannot store: NUL characters and lone surrogates."""
    value.encode()  # UnicodeEncodeError is a ValueError.
    if "\x00" in value:
        raise ValueError("NUL characters cannot be stored")
    return value


def normalize_tag(value: str) -> str:
    """Unify full-width characters and surrounding spaces; keep the typed letter case."""
    return normalize("NFKC", value).strip()


def unique_tags(values: Iterable[str]) -> list[str]:
    """Normalize tags and keep the first spelling of tags that differ only in letter case."""
    unique: dict[str, str] = {}
    for value in values:
        tag = normalize_tag(value)
        unique.setdefault(tag.lower(), tag)
    return list(unique.values())
