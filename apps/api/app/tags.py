"""Tag normalization shared by posts, profiles and activities."""

from collections.abc import Iterable
from unicodedata import normalize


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
