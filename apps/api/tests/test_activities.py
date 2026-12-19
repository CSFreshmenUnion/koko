from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from time import monotonic, sleep
from typing import Annotated
from uuid import UUID, uuid4

import pytest
from fastapi import Header
from fastapi.testclient import TestClient
from sqlalchemy import event, text

from app.auth import get_authenticated_user_id
from app.main import app

BASE = "/api/v1/activities"
VALID = {"title": "写真整理会", "description": "写真を一緒に整理する", "capacity": 3, "durationMinutes": 10, "tags": []}


def create(world, user, **changes) -> dict:
    response = world.sign_in(user).post(BASE, json={**VALID, **changes})
    assert response.status_code == 201, response.text
    return response.json()


def participate(world, user, activity, joined=True):
    return world.sign_in(user).put(f"{BASE}/{activity['id']}/participation", json={"joined": joined})


def invite(world, user, activity, *targets):
    return world.sign_in(user).post(
        f"{BASE}/{activity['id']}/invitations", json={"userIds": [str(target) for target in targets]}
    )


def move(world, user, activity, status):
    return world.sign_in(user).patch(f"{BASE}/{activity['id']}", json={"status": status})


def statuses(activity) -> dict[str, str]:
    return {member["user"]["id"]: member["status"] for member in activity["members"]}


def assert_error(response, status, code):
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)


@pytest.fixture
def user_header(world, monkeypatch):
    """Identify users per request so that parallel requests can come from different users."""

    def read_user(x_test_user: Annotated[UUID, Header()]) -> UUID:
        return x_test_user

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, read_user)


def test_create_list_and_read(world):
    org = world.organization()
    creator, member = world.user(org, "作成者"), world.user(org)
    tag = f"Tag{uuid4().hex[:8]}"
    activity = create(
        world, creator, title="  写真整理会  ", tags=[f" {tag} ", tag.upper(), "写真"]
    )
    user = {"id": str(creator), "displayName": "作成者", "avatarUrl": None}
    assert activity == {
        "id": activity["id"], "creator": user, "title": "写真整理会", "description": VALID["description"],
        "capacity": 3, "durationMinutes": 10, "tags": activity["tags"], "status": "open", "startedAt": None,
        "members": [{"user": user, "status": "joined"}],
    }
    assert set(activity["tags"]) == {tag, "写真"}
    # Another letter case reuses the registered tag.
    assert create(world, creator, tags=[tag.lower()])["tags"] == [tag]

    client = world.sign_in(member)
    assert client.get(f"{BASE}/{activity['id']}").json() == activity
    assert [item["title"] for item in client.get(BASE).json()] == ["写真整理会", "写真整理会"]
    assert client.get(BASE).json()[1] == activity
    move(world, creator, activity, "in_progress")
    assert [item["id"] for item in client.get(BASE, params={"status": "in_progress"}).json()] == [activity["id"]]
    assert client.get(BASE, params={"status": "completed"}).json() == []
    assert_error(client.get(BASE, params={"status": "unknown"}), 400, "VALIDATION_ERROR")


@pytest.mark.parametrize("changes", [
    {"title": "  "}, {"title": "a" * 51}, {"title": "a\x00b"},
    {"description": ""}, {"description": "a" * 1001}, {"description": "\x00"},
    {"capacity": 1}, {"capacity": 101}, {"durationMinutes": 4}, {"durationMinutes": 16},
    {"tags": ["a", "b", "c", "d"]}, {"tags": ["a" * 21]}, {"tags": [" "]}, {"tags": ["a\x00"]},
    {"creatorId": str(uuid4())},
])
def test_invalid_input_is_rejected(world, changes):
    user = world.user(world.organization())
    assert_error(world.sign_in(user).post(BASE, json={**VALID, **changes}), 400, "VALIDATION_ERROR")
    assert world.client.get(BASE).json() == []


def test_lone_surrogate_is_rejected(world):
    user = world.user(world.organization())
    for field in ('"title": "\\ud800"', '"tags": ["\\ud800"]'):
        body = '{"title": "a", "description": "b", "capacity": 2, "durationMinutes": 5, ' + field + "}"
        response = world.sign_in(user).post(BASE, content=body, headers={"Content-Type": "application/json"})
        assert_error(response, 400, "VALIDATION_ERROR")


def test_boundary_values_are_accepted(world):
    user = world.user(world.organization())
    create(world, user, title="あ" * 50, description="あ" * 1000, capacity=2, durationMinutes=5, tags=["a" * 20])
    create(world, user, capacity=100, durationMinutes=15, tags=["a", "b", "c", "A", "Ｂ"])


def test_status_transitions(world):
    org = world.organization()
    creator, member = world.user(org), world.user(org)
    activity = create(world, creator)
    participate(world, member, activity)
    assert_error(move(world, member, activity, "in_progress"), 403, "FORBIDDEN")
    assert_error(move(world, creator, activity, "completed"), 409, "INVALID_STATE")
    assert_error(move(world, creator, activity, "open"), 409, "INVALID_STATE")
    started = move(world, creator, activity, "in_progress").json()
    assert started["status"] == "in_progress" and started["startedAt"] is not None
    assert_error(move(world, creator, activity, "in_progress"), 409, "INVALID_STATE")
    completed = move(world, creator, activity, "completed").json()
    assert completed["status"] == "completed" and completed["startedAt"] == started["startedAt"]

    cancelled = create(world, creator)
    assert move(world, creator, cancelled, "cancelled").json()["startedAt"] is None
    cancelled_later = create(world, creator)
    move(world, creator, cancelled_later, "in_progress")
    assert move(world, creator, cancelled_later, "cancelled").json()["status"] == "cancelled"

    outsider = world.user(org)
    for ended in (activity, cancelled):
        for status in ("open", "in_progress", "completed", "cancelled"):
            assert_error(move(world, creator, ended, status), 409, "INVALID_STATE")
        assert_error(participate(world, outsider, ended), 409, "INVALID_STATE")
        assert_error(invite(world, creator, ended, outsider), 409, "INVALID_STATE")
    assert_error(participate(world, member, activity, joined=False), 409, "INVALID_STATE")


def test_join_decline_and_rejoin(world):
    org = world.organization()
    creator, first, second = (world.user(org) for _ in range(3))
    activity = create(world, creator, capacity=2)
    assert_error(participate(world, first, activity, joined=False), 409, "INVALID_STATE")
    joined = participate(world, first, activity)
    assert joined.status_code == 200
    assert statuses(joined.json()) == {str(creator): "joined", str(first): "joined"}
    again = participate(world, first, activity)
    assert again.status_code == 200 and again.json() == joined.json()
    assert_error(participate(world, second, activity), 409, "ACTIVITY_FULL")
    assert_error(participate(world, creator, activity, joined=False), 409, "INVALID_STATE")

    assert statuses(participate(world, first, activity, joined=False).json())[str(first)] == "declined"
    assert participate(world, first, activity, joined=False).status_code == 200
    move(world, creator, activity, "in_progress")
    assert participate(world, second, activity).status_code == 200
    assert_error(participate(world, first, activity), 409, "ACTIVITY_FULL")
    participate(world, second, activity, joined=False)
    assert statuses(participate(world, first, activity).json())[str(first)] == "joined"


def test_invitations(world):
    org, other_org = world.organization(), world.organization()
    creator, first, second, third = (world.user(org) for _ in range(4))
    outsider, left = world.user(other_org), world.user(org)
    with world.engine.begin() as connection:
        connection.execute(text("UPDATE memberships SET status = 'left' WHERE user_id = :id"), {"id": left})
    activity = create(world, creator, capacity=2)

    invited = invite(world, creator, activity, first, first, creator)
    assert invited.status_code == 200
    assert statuses(invited.json()) == {str(creator): "joined", str(first): "invited"}
    # Invited, declined and unrelated members cannot invite others.
    assert_error(invite(world, first, activity, second), 403, "FORBIDDEN")
    assert_error(invite(world, third, activity, second), 403, "FORBIDDEN")
    # An invitation does not reserve a place.
    assert participate(world, second, activity).status_code == 200
    assert_error(participate(world, first, activity), 409, "ACTIVITY_FULL")

    for missing in (outsider, left, uuid4()):
        assert_error(invite(world, creator, activity, third, missing), 404, "NOT_FOUND")
    assert str(third) not in statuses(world.client.get(f"{BASE}/{activity['id']}").json())

    assert statuses(participate(world, first, activity, joined=False).json())[str(first)] == "declined"
    assert_error(invite(world, first, activity, third), 403, "FORBIDDEN")
    assert statuses(invite(world, second, activity, first, creator).json()) == {
        str(creator): "joined", str(second): "joined", str(first): "invited",
    }
    for user_ids in ([], [str(uuid4()) for _ in range(101)], ["invalid"]):
        response = world.client.post(f"{BASE}/{activity['id']}/invitations", json={"userIds": user_ids})
        assert_error(response, 400, "VALIDATION_ERROR")


def test_private_members_cannot_be_invited(world):
    org = world.organization()
    creator, public, private = (world.user(org) for _ in range(3))
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE organization_profiles SET visibility = 'private' WHERE user_id = :id"), {"id": private}
        )
    activity = create(world, creator)

    assert_error(invite(world, creator, activity, private), 404, "NOT_FOUND")
    assert_error(invite(world, creator, activity, public, private), 404, "NOT_FOUND")
    assert statuses(world.client.get(f"{BASE}/{activity['id']}").json()) == {str(creator): "joined"}
    # Public members can still be invited as before.
    invited = invite(world, creator, activity, public)
    assert invited.status_code == 200
    assert statuses(invited.json()) == {str(creator): "joined", str(public): "invited"}


def test_access_is_limited_to_the_organization(world):
    org = world.organization()
    creator, outsider, unjoined = world.user(org), world.user(world.organization()), world.user()
    activity = create(world, creator)
    for user, status, code in ((outsider, 404, "NOT_FOUND"), (unjoined, 403, "NOT_MEMBER")):
        assert_error(world.sign_in(user).get(f"{BASE}/{activity['id']}"), status, code)
        assert_error(move(world, user, activity, "cancelled"), status, code)
        assert_error(invite(world, user, activity, user), status, code)
        assert_error(participate(world, user, activity), status, code)
    assert world.sign_in(outsider).get(BASE).json() == []
    assert_error(world.sign_in(unjoined).get(BASE), 403, "NOT_MEMBER")
    assert_error(world.client.post(BASE, json=VALID), 403, "NOT_MEMBER")
    assert world.sign_in(creator).get(f"{BASE}/{activity['id']}").json() == activity


def test_list_query_count_does_not_grow(world):
    org = world.organization()
    creator, member = world.user(org), world.user(org)
    statements = []
    event.listen(world.engine, "before_cursor_execute", lambda *args: statements.append(args[2]))

    def count_list_queries() -> int:
        statements.clear()
        assert world.sign_in(creator).get(BASE).status_code == 200
        return len(statements)

    create(world, creator)
    expected = count_list_queries()
    for _ in range(3):
        participate(world, member, create(world, creator, tags=["写真"]))
    assert count_list_queries() == expected


def wait_for_blocked_requests(connection, count):
    deadline = monotonic() + 10
    while monotonic() < deadline:
        blocked = connection.execute(text("""
            SELECT count(*) FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
        """)).scalar_one()
        if blocked >= count:
            return
        connection.execute(text("SELECT pg_stat_clear_snapshot()"))
        sleep(0.02)
    pytest.fail("requests did not overlap")


@pytest.mark.parametrize("same_user", [False, True])
def test_simultaneous_joins_never_exceed_capacity(world, user_header, same_user):
    org = world.organization()
    creator = world.user(org)
    users = [world.user(org)] * 8 if same_user else [world.user(org) for _ in range(8)]
    client = world.client
    activity = client.post(BASE, json=VALID, headers={"X-Test-User": str(creator)}).json()
    url = f"{BASE}/{activity['id']}"

    def join(user):
        return client.put(f"{url}/participation", json={"joined": True}, headers={"X-Test-User": str(user)})

    with ThreadPoolExecutor(len(users)) as executor:
        # Hold the activity until every request is in flight, then let them compete.
        with world.engine.begin() as connection:
            connection.execute(text("SELECT 1 FROM activities WHERE id = :id FOR UPDATE"), {"id": activity["id"]})
            futures = [executor.submit(join, user) for user in users]
            wait_for_blocked_requests(connection, len(users))
        responses = [future.result() for future in futures]

    members = statuses(client.get(url, headers={"X-Test-User": str(creator)}).json())
    if same_user:
        assert [response.status_code for response in responses] == [200] * 8
        assert members == {str(creator): "joined", str(users[0]): "joined"}
    else:
        assert sorted(response.status_code for response in responses) == [200] * 2 + [409] * 6
        assert {r.json()["error"]["code"] for r in responses if r.status_code == 409} == {"ACTIVITY_FULL"}
        assert list(members.values()) == ["joined"] * 3


def test_same_new_tags_can_be_registered_simultaneously(world, user_header):
    org = world.organization()
    users = [world.user(org) for _ in range(8)]
    names = [f"tag{uuid4().hex[:8]}" for _ in range(3)]
    barrier = Barrier(len(users))

    def create_with_tags(index):
        tags = names if index % 2 else [name.upper() for name in reversed(names)]
        barrier.wait(timeout=10)
        return world.client.post(
            BASE, json={**VALID, "tags": tags}, headers={"X-Test-User": str(users[index])}
        )

    with ThreadPoolExecutor(len(users)) as executor:
        responses = list(executor.map(create_with_tags, range(len(users))))
    assert [response.status_code for response in responses] == [201] * 8
    assert len({tuple(response.json()["tags"]) for response in responses}) == 1
    assert {tag.lower() for tag in responses[0].json()["tags"]} == set(names)


def test_openapi_documents_activities():
    with TestClient(app) as client:
        paths = client.get("/api/v1/openapi.json").json()["paths"]
    item = f"{BASE}/{{activity_id}}"
    common = {"400", "401", "403", "503"}
    for path, method, errors in [
        (BASE, "post", common),
        (BASE, "get", common),
        (item, "get", common | {"404"}),
        (item, "patch", common | {"404", "409"}),
        (f"{item}/invitations", "post", common | {"404", "409"}),
        (f"{item}/participation", "put", common | {"404", "409"}),
    ]:
        operation = paths[path][method]
        assert {"HTTPBearer": []} in operation["security"]
        assert "422" not in operation["responses"]
        assert errors <= operation["responses"].keys()
        for status in errors:
            schema = operation["responses"][status]["content"]["application/json"]["schema"]
            assert schema["$ref"] == "#/components/schemas/ErrorResponse"
