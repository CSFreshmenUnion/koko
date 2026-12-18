"""Keep the JSON samples for the frontend in step with the API models."""

import json
from pathlib import Path

import pytest
from pydantic import TypeAdapter

from app.api_errors import ErrorResponse
from app.main import app
from app.me import Me
from app.posts import FieldResponse, Post, PostInput, PostPage, PostPatch, RelatedPost
from app.social import FollowState, MemberPage

SAMPLES = Path(__file__).parents[3] / "docs" / "samples"
MODELS = {
    "me-unjoined": Me,
    "me-joined": Me,
    "post-create-request": PostInput,
    "post": Post,
    "posts-page": PostPage,
    "replies-page": PostPage,
    "related": list[RelatedPost],
    "field": FieldResponse,
    "post-deleted": Post,
    "post-edit-request": PostPatch,
    "follow-state": FollowState,
    "member-page": MemberPage,
}
ERRORS = {
    "error-400": ("/api/v1/posts", "post"),
    "error-401": ("/api/v1/posts", "get"),
    "error-403": ("/api/v1/posts", "get"),
    "error-404": ("/api/v1/posts/{post_id}", "get"),
    "error-409": ("/api/v1/organizations/join", "post"),
    "error-429": ("/api/v1/organizations/join", "post"),
    "error-503": ("/api/v1/posts", "get"),
}


def read_sample(name: str) -> str:
    return (SAMPLES / f"{name}.json").read_text(encoding="utf-8")


def assert_matches(model, name: str) -> None:
    """Dumping the parsed sample adds missing optional keys and drops unknown ones."""
    adapter = TypeAdapter(model)
    sample = read_sample(name)
    assert adapter.dump_python(adapter.validate_json(sample, strict=True), mode="json") == json.loads(sample)


def test_every_sample_is_checked():
    assert {path.stem for path in SAMPLES.glob("*.json")} == MODELS.keys() | ERRORS.keys()


@pytest.mark.parametrize("name", MODELS)
def test_sample_matches_model(name):
    assert_matches(MODELS[name], name)


@pytest.mark.parametrize("name", ERRORS)
def test_error_sample_matches_documented_example(name):
    assert_matches(ErrorResponse, name)
    path, method = ERRORS[name]
    response = app.openapi()["paths"][path][method]["responses"][name.removeprefix("error-")]
    assert json.loads(read_sample(name)) == response["content"]["application/json"]["example"]
