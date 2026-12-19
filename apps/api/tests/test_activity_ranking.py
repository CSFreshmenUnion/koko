from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from app import activity_ranking

API = "/api/v1"
JAPAN_TIME = timezone(timedelta(hours=9))


def test_period_start_uses_japan_calendar_boundaries():
    now = datetime(2026, 4, 1, 1, 30, tzinfo=timezone.utc)
    assert activity_ranking.period_start("day", now) == datetime(2026, 4, 1, 0, 0, tzinfo=JAPAN_TIME)
    assert activity_ranking.period_start("month", now) == datetime(2026, 4, 1, 0, 0, tzinfo=JAPAN_TIME)
    assert activity_ranking.period_start("year", now) == datetime(2026, 1, 1, 0, 0, tzinfo=JAPAN_TIME)


def create_post(world, author, body="ranking post", **fields):
    response = world.sign_in(author).post(f"{API}/posts", json={"body": body, **fields})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def set_post_time(world, post_id, created_at):
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE feed_posts SET created_at = :created WHERE id = :id"),
            {"created": created_at, "id": post_id},
        )


def set_like_time(world, post_id, user_id, created_at):
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE feed_post_likes SET created_at = :created WHERE post_id = :post AND user_id = :user"),
            {"created": created_at, "post": post_id, "user": user_id},
        )


def test_activity_ranking_uses_japan_calendar_periods_and_counts_actions(world, monkeypatch):
    org = world.organization()
    alice, bob = world.user(org, "Alice"), world.user(org, "Bob")
    now = datetime(2026, 4, 1, 9, 30, tzinfo=JAPAN_TIME)
    monkeypatch.setattr(activity_ranking, "database_now", lambda _connection: now)

    today_post = create_post(world, alice, "today")
    bob_post = create_post(world, bob, "bob post")
    today_reply = create_post(world, alice, "reply", replyToId=bob_post)
    march_post = create_post(world, alice, "march")
    february_post = create_post(world, alice, "february")
    last_year_post = create_post(world, alice, "last year")

    set_post_time(world, today_post, datetime(2026, 4, 1, 0, 5, tzinfo=JAPAN_TIME))
    set_post_time(world, bob_post, datetime(2026, 2, 1, 12, 0, tzinfo=JAPAN_TIME))
    set_post_time(world, today_reply, datetime(2026, 4, 1, 0, 10, tzinfo=JAPAN_TIME))
    set_post_time(world, march_post, datetime(2026, 3, 31, 23, 59, tzinfo=JAPAN_TIME))
    set_post_time(world, february_post, datetime(2026, 2, 1, 0, 0, tzinfo=JAPAN_TIME))
    set_post_time(world, last_year_post, datetime(2025, 12, 31, 23, 59, tzinfo=JAPAN_TIME))

    for post_id in (february_post, march_post):
        response = world.sign_in(bob).put(f"{API}/posts/{post_id}/like")
        assert response.status_code == 200
    set_like_time(world, february_post, bob, datetime(2026, 4, 1, 0, 15, tzinfo=JAPAN_TIME))
    set_like_time(world, march_post, bob, datetime(2026, 3, 31, 23, 59, tzinfo=JAPAN_TIME))

    client = world.sign_in(alice)
    for period, expected in (
        ("day", (1, 1, 1, 3)),
        ("month", (1, 1, 1, 3)),
        ("year", (3, 1, 2, 6)),
    ):
        response = client.get(f"{API}/activity-ranking", params={"period": period})
        assert response.status_code == 200, response.text
        if period == "day":
            assert [item["memberId"] for item in response.json()] == [str(alice)]
        alice_entry = next(item for item in response.json() if item["memberId"] == str(alice))
        assert (
            alice_entry["postCount"],
            alice_entry["replyCount"],
            alice_entry["receivedLikeCount"],
            alice_entry["activityCount"],
        ) == expected
        if period == "year":
            assert [
                (item["memberId"], item["rank"], item["activityCount"])
                for item in response.json()
            ] == [(str(alice), 1, 6), (str(bob), 2, 1)]


def test_activity_ranking_returns_all_active_members_with_activity(world):
    org = world.organization()
    members = [world.user(org, f"Member {index}") for index in range(12)]
    for member in members:
        create_post(world, member)

    response = world.sign_in(members[0]).get(f"{API}/activity-ranking")
    assert response.status_code == 200, response.text
    entries = response.json()
    assert len(entries) == len(members)
    assert {item["memberId"] for item in entries} == {str(member) for member in members}
    assert [item["rank"] for item in entries] == [1] * len(members)


def test_activity_ranking_uses_database_clock_and_includes_self_like_exclusion(world, monkeypatch):
    org = world.organization()
    alice, bob = world.user(org, "Alice"), world.user(org, "Bob")
    api_now = datetime(2026, 4, 1, 9, 30, tzinfo=JAPAN_TIME)
    database_now = api_now + timedelta(seconds=5)
    monkeypatch.setattr(activity_ranking, "japan_now", lambda: api_now)
    monkeypatch.setattr(activity_ranking, "database_now", lambda _connection: database_now)

    post_id = create_post(world, alice)
    assert world.sign_in(alice).put(f"{API}/posts/{post_id}/like").status_code == 200
    assert world.sign_in(bob).put(f"{API}/posts/{post_id}/like").status_code == 200
    set_post_time(world, post_id, api_now + timedelta(seconds=2))
    for liker in (alice, bob):
        set_like_time(world, post_id, liker, api_now + timedelta(seconds=2))

    response = world.sign_in(alice).get(f"{API}/activity-ranking")
    assert response.status_code == 200, response.text
    entry = response.json()[0]
    assert entry["memberId"] == str(alice)
    assert (entry["postCount"], entry["receivedLikeCount"], entry["activityCount"]) == (1, 1, 2)


def test_activity_ranking_assigns_competition_ranks_to_ties(world, monkeypatch):
    org = world.organization()
    first, second, third = (world.user(org, name) for name in ("First", "Second", "Third"))
    now = datetime(2026, 4, 1, 9, 30, tzinfo=JAPAN_TIME)
    monkeypatch.setattr(activity_ranking, "database_now", lambda _connection: now)
    for author, count in ((first, 2), (second, 2), (third, 1)):
        for index in range(count):
            create_post(world, author, f"{author}-{index}")

    response = world.sign_in(first).get(f"{API}/activity-ranking")
    assert response.status_code == 200, response.text
    assert [(item["memberId"], item["rank"]) for item in response.json()] == [
        (str(first), 1),
        (str(second), 1),
        (str(third), 3),
    ]


def test_activity_ranking_respects_membership_and_profile_visibility(world):
    org = world.organization()
    viewer, private_member, inactive_member = (
        world.user(org, "Viewer"),
        world.user(org, "Private"),
        world.user(org, "Inactive"),
    )
    outsider = world.user(world.organization("別団体"), "Outsider")

    create_post(world, viewer)
    create_post(world, private_member)
    create_post(world, inactive_member)
    create_post(world, outsider)
    world.sign_in(private_member).patch(f"{API}/me", json={"visibility": "private"})
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE memberships SET status = 'left' WHERE user_id = :id"),
            {"id": inactive_member},
        )

    client = world.sign_in(viewer)
    response = client.get(f"{API}/activity-ranking")
    assert response.status_code == 200
    assert [item["memberId"] for item in response.json()] == [str(viewer)]
    assert client.get(f"{API}/orgs/{org}/activity-ranking").status_code == 200
    assert client.get(f"{API}/orgs/{world.organization('別団体')}/activity-ranking").status_code == 404

    own_private = world.sign_in(private_member).get(f"{API}/activity-ranking")
    assert own_private.status_code == 200
    assert {item["memberId"] for item in own_private.json()} == {str(viewer), str(private_member)}


def test_activity_ranking_rejects_unknown_period(world):
    client = world.sign_in(world.user(world.organization()))
    assert client.get(f"{API}/activity-ranking", params={"period": "week"}).status_code == 400
