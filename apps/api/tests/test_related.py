import pytest
from sqlalchemy import text

BASE = "/api/v1/posts"


@pytest.fixture
def feed(world):
    organization = world.organization()
    viewer, other = world.user(organization), world.user(organization)
    position = 0

    def post(author, tags, **fields):
        nonlocal position
        position += 1
        response = world.sign_in(author).post(BASE, json={"body": "投稿", "tags": tags, **fields})
        assert response.status_code == 201
        created = response.json()
        with world.engine.begin() as connection:
            connection.execute(
                text("UPDATE feed_posts SET created_at = TIMESTAMPTZ '2026-01-01' + :n * INTERVAL '1 hour' WHERE id = :id"),
                {"n": position, "id": created["id"]},
            )
        return created["id"]

    def related(source, **params):
        response = world.sign_in(viewer).get(f"{BASE}/{source}/related", params=params)
        assert response.status_code == 200
        return [(item["post"]["id"], item["reason"]["commonTags"]) for item in response.json()]

    return viewer, other, post, related


def test_related_posts_are_ordered_by_common_tags_then_newest(world, feed):
    viewer, other, post, related = feed
    source = post(viewer, ["Python", "AI", "Web"])
    three = post(other, ["Python", "AI", "Web"])
    older_two = post(other, ["Python", "AI"])
    newer_two = post(other, ["Web", "AI"])
    post(other, ["Web", "React"])
    post(other, ["DTM", "作曲"])
    expected = [(three, ["AI", "Python", "Web"]), (newer_two, ["AI", "Web"]), (older_two, ["AI", "Python"])]
    assert related(source) == expected
    assert related(source, limit=1) == expected[:1]
    assert world.client.get(f"{BASE}/{source}/related", params={"limit": 4}).status_code == 400


def test_related_posts_exclude_source_viewer_and_other_organizations(world, feed):
    viewer, other, post, related = feed
    source = post(other, ["Python"])
    post(viewer, ["Python"])
    post(world.user(world.organization("別団体")), ["Python"])
    assert related(source) == []
    reply = post(other, ["Python"], replyToId=source)
    assert related(source) == [(reply, ["Python"])]


def test_related_posts_ignore_letter_case_and_keep_source_spelling(feed):
    viewer, other, post, related = feed
    source = post(viewer, ["python"])
    candidate = post(other, ["Python"])
    assert related(source) == [(candidate, ["python"])]


def test_related_posts_are_empty_without_a_match(feed):
    viewer, other, post, related = feed
    post(other, ["Python"])
    assert related(post(viewer, [])) == []
    assert related(post(viewer, ["写真"])) == []
