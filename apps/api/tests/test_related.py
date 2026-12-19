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
    source_reply = post(other, ["Python"], replyToId=source)
    assert related(source) == []
    assert related(source_reply) == []
    candidate_root = post(other, ["unrelated"])
    candidate_reply = post(other, ["Python"], replyToId=candidate_root)
    assert related(source_reply) == [(candidate_reply, ["Python"])]


def test_related_candidate_limit_counts_threads_not_replies(world, feed):
    viewer, other, post, related = feed
    source = post(viewer, ["Python"])
    older_candidate = post(other, ["Python"])
    busy_thread = post(other, ["unrelated"])
    with world.engine.begin() as connection:
        connection.execute(
            text("""
                INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id, created_at)
                SELECT :org, :author, 'noise', :root, :root,
                       TIMESTAMPTZ '2026-12-20 00:00:00+00' + n * INTERVAL '1 second'
                FROM generate_series(1, 110) AS series(n)
            """),
            {"org": world.organizations[0], "author": other, "root": busy_thread},
        )
        connection.execute(
            text("""
                UPDATE feed_posts SET created_at = TIMESTAMPTZ '2020-01-01 00:00:00+00'
                WHERE id = :id
            """),
            {"id": older_candidate},
        )
    assert related(source) == [(older_candidate, ["Python"])]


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


def test_related_and_field_clusters_support_untagged_topics_and_org_isolation(world, feed):
    viewer, other, post, _ = feed
    outsider = world.user(world.organization("別団体"))
    game_id = post(
        viewer, [], title="文化祭ゲームの敵移動", body="迷路で敵の最短経路を求めるアルゴリズムを作りたい"
    )
    bfs_id = post(
        other, ["AtCoder"], title="BFSの練習", body="幅優先探索で最短経路を求める実装をした"
    )
    cooking_id = post(other, ["料理"], title="カレー", body="スパイスでカレーを作った")
    outsider_post = post(outsider, ["AtCoder"], title="他団体BFS", body="最短経路の練習")

    related_res = world.sign_in(viewer).get(f"{BASE}/{game_id}/related")
    assert related_res.status_code == 200
    items = related_res.json()
    assert [item["post"]["id"] for item in items] == [bfs_id]
    assert items[0]["score"] >= 35
    assert items[0]["reason"]["summary"]

    field_res = world.sign_in(viewer).get(f"{BASE}/field")
    assert field_res.status_code == 200
    field = field_res.json()
    assert len(field["clusters"]) == 1
    assert set(p["id"] for p in field["clusters"][0]["posts"]) == {game_id, bfs_id}
    assert [p["id"] for p in field["isolated"]] == [cooking_id]
    assert all(p["id"] != outsider_post for c in field["clusters"] for p in c["posts"])
    assert all(p["id"] != outsider_post for p in field["isolated"])
