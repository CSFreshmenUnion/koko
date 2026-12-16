from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event, text

from app.main import app

RESULT = {"kind": "result", "content": "試作品ができた"}


def posts_url(activity_id: UUID) -> str:
    return f"/api/v1/activities/{activity_id}/posts"


def error_code(response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


def add_activity(world, organization_id: UUID, creator_id: UUID, status: str = "open", **members: UUID) -> UUID:
    """Insert an activity; pass members as status=user_id."""
    with world.engine.begin() as connection:
        activity_id = connection.execute(
            text("""
                INSERT INTO activities (organization_id, creator_id, title, description, capacity, duration_minutes, status)
                VALUES (:org, :creator, '架空の活動', 'テスト用', 5, 10, :status) RETURNING id
            """),
            {"org": organization_id, "creator": creator_id, "status": status},
        ).scalar_one()
        for member_status, user_id in {"joined": creator_id}.items() | members.items():
            connection.execute(
                text("""
                    INSERT INTO activity_members (organization_id, activity_id, user_id, status)
                    VALUES (:org, :activity, :user, :status)
                """),
                {"org": organization_id, "activity": activity_id, "user": user_id, "status": member_status},
            )
    return activity_id


def set_status(world, activity_id: UUID, status: str) -> None:
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE activities SET status = :status WHERE id = :id"), {"id": activity_id, "status": status}
        )


def test_participants_share_posts_that_remain_after_completion(world):
    org = world.organization()
    creator, member, outsider = world.user(org, "作成者"), world.user(org, "参加者"), world.user(org)
    activity = add_activity(world, org, creator, joined=member)
    other_activity = add_activity(world, org, creator)
    url = posts_url(activity)

    client = world.sign_in(creator)
    assert client.get(url).json() == []
    response = client.post(url, json={"kind": "result", "content": "  1行目\n2行目  "})
    assert response.status_code == 201
    first = response.json()
    assert set(first) == {"id", "author", "kind", "content", "createdAt"}
    assert first["author"] == {"id": str(creator), "displayName": "作成者", "avatarUrl": None}
    assert (first["kind"], first["content"]) == ("result", "1行目\n2行目")

    set_status(world, activity, "in_progress")
    client = world.sign_in(member)
    second = client.post(url, json={"kind": "question", "content": "どう作った？"}).json()
    third = client.post(url, json={"kind": "impression", "content": "楽しかった"}).json()
    assert second["author"]["id"] == str(member)
    assert client.get(url).json() == [first, second, third]

    set_status(world, activity, "completed")
    for user in (creator, member, outsider):
        assert world.sign_in(user).get(url).json() == [first, second, third]
    assert world.sign_in(creator).get(posts_url(other_activity)).json() == []
    with world.engine.connect() as connection:
        rows = connection.execute(
            text("SELECT author_id FROM activity_posts WHERE activity_id = :id ORDER BY created_at"), {"id": activity}
        ).scalars().all()
    assert rows == [creator, member, member]


@pytest.mark.parametrize("membership", [None, "invited", "declined"])
@pytest.mark.parametrize("status", ["open", "in_progress", "completed", "cancelled"])
def test_non_participants_cannot_post_and_read_only_completed(world, membership, status):
    org = world.organization()
    creator, user = world.user(org), world.user(org)
    activity = add_activity(world, org, creator, status, **({membership: user} if membership else {}))
    client = world.sign_in(user)
    assert error_code(client.post(posts_url(activity), json=RESULT)) == (403, "NOT_PARTICIPANT")
    response = client.get(posts_url(activity))
    if status == "completed":
        assert (response.status_code, response.json()) == (200, [])
    else:
        assert error_code(response) == (403, "NOT_PARTICIPANT")


@pytest.mark.parametrize(
    ("status", "can_post"), [("open", True), ("in_progress", True), ("completed", False), ("cancelled", False)]
)
def test_activity_status_controls_posting_by_participants(world, status, can_post):
    org = world.organization()
    creator, member = world.user(org), world.user(org)
    activity = add_activity(world, org, creator, status, joined=member)
    for user in (creator, member):
        client = world.sign_in(user)
        response = client.post(posts_url(activity), json=RESULT)
        if can_post:
            assert response.status_code == 201
        else:
            assert error_code(response) == (409, "INVALID_STATE")
        assert client.get(posts_url(activity)).status_code == 200
    assert len(client.get(posts_url(activity)).json()) == (2 if can_post else 0)


def test_activities_are_isolated_by_organization(world):
    org, other_org = world.organization(), world.organization()
    creator, outsider, unjoined = world.user(org), world.user(other_org), world.user()
    activity = add_activity(world, org, creator, "completed")
    for user, activity_id, expected in (
        (outsider, activity, (404, "NOT_FOUND")),
        (creator, uuid4(), (404, "NOT_FOUND")),
        (unjoined, activity, (403, "NOT_MEMBER")),
    ):
        client = world.sign_in(user)
        assert error_code(client.get(posts_url(activity_id))) == expected
        assert error_code(client.post(posts_url(activity_id), json=RESULT)) == expected


def test_post_input_is_validated(world):
    org = world.organization()
    creator = world.user(org)
    url = posts_url(add_activity(world, org, creator))
    client = world.sign_in(creator)
    for payload in (
        {"kind": "result"},
        {"content": "種類なし"},
        {"kind": "other", "content": "不明な種類"},
        {"kind": "result", "content": " \n　"},
        {"kind": "result", "content": "あ" * 2001},
        {"kind": "result", "content": "a\x00b"},
        {"kind": "result", "content": "a\nb\x00"},
        {**RESULT, "authorId": str(uuid4())},
    ):
        assert error_code(client.post(url, json=payload)) == (400, "VALIDATION_ERROR")
    surrogate = client.post(
        url, content=b'{"kind": "result", "content": "\\ud800"}', headers={"Content-Type": "application/json"}
    )
    assert error_code(surrogate) == (400, "VALIDATION_ERROR")
    assert error_code(client.get(posts_url("invalid"))) == (400, "VALIDATION_ERROR")
    assert client.get(url).json() == []
    assert client.post(url, json={"kind": "result", "content": f" {'😀' * 2000} "}).status_code == 201


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ("UPDATE activities SET status = 'completed' WHERE id = :id", (409, "INVALID_STATE")),
        ("UPDATE activity_members SET status = 'declined' WHERE activity_id = :id AND user_id = :user",
         (403, "NOT_PARTICIPANT")),
    ],
)
def test_post_waits_for_a_concurrent_activity_change(world, change, expected):
    org = world.organization()
    creator, member = world.user(org), world.user(org)
    activity = add_activity(world, org, creator, "in_progress", joined=member)
    client = world.sign_in(member)
    with ThreadPoolExecutor(max_workers=1) as executor:
        with world.engine.begin() as connection:
            connection.execute(text("SELECT 1 FROM activities WHERE id = :id FOR UPDATE"), {"id": activity})
            params = {"id": activity, "user": member} if ":user" in change else {"id": activity}
            connection.execute(text(change), params)
            posting = executor.submit(client.post, posts_url(activity), json=RESULT)
            with pytest.raises(FutureTimeoutError):
                posting.result(timeout=0.5)
        assert error_code(posting.result(timeout=5)) == expected
    assert world.sign_in(creator).get(posts_url(activity)).json() == []


def test_list_uses_a_constant_number_of_queries(world):
    org = world.organization()
    creator, member = world.user(org), world.user(org)
    activity = add_activity(world, org, creator, joined=member)
    statements = []
    event.listen(world.engine, "before_cursor_execute", lambda *args: statements.append(args[2]))

    def count_queries() -> int:
        statements.clear()
        assert world.sign_in(creator).get(posts_url(activity)).status_code == 200
        return len(statements)

    empty = count_queries()
    for user in (creator, member, creator, member):
        assert world.sign_in(user).post(posts_url(activity), json=RESULT).status_code == 201
    assert count_queries() == empty


def test_openapi_describes_activity_posts():
    spec = app.openapi()
    operations = spec["paths"]["/api/v1/activities/{activity_id}/posts"]
    schemas = spec["components"]["schemas"]
    reference = {"$ref": "#/components/schemas/ActivityPost"}
    created = operations["post"]["responses"]["201"]["content"]["application/json"]["schema"]
    listed = operations["get"]["responses"]["200"]["content"]["application/json"]["schema"]
    assert created == reference
    assert (listed["type"], listed["items"]) == ("array", reference)
    assert set(schemas["ActivityPost"]["properties"]) == {"id", "author", "kind", "content", "createdAt"}
    assert "body" in schemas["Post"]["properties"]
    for method, statuses in (("get", ("400", "401", "403", "404", "503")),
                             ("post", ("400", "401", "403", "404", "409", "503"))):
        responses = operations[method]["responses"]
        assert {"HTTPBearer": []} in operations[method]["security"]
        assert "422" not in responses
        for status in statuses:
            schema = responses[status]["content"]["application/json"]["schema"]
            assert schema["$ref"] == "#/components/schemas/ErrorResponse"
        assert set(responses["403"]["content"]["application/json"]["examples"]) == {"NOT_MEMBER", "NOT_PARTICIPANT"}
