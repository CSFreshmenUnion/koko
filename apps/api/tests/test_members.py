from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import event, text

from app import members
from app.main import app

API = "/api/v1"


def tag(name, kind="hobby", visibility="org"):
    return {"name": name, "kind": kind, "visibility": visibility}


def member(world, organization_id, name, *tags, **profile):
    user_id = world.user(organization_id, name)
    response = world.sign_in(user_id).patch(f"{API}/me", json={"tags": list(tags), **profile})
    assert response.status_code == 200
    return user_id


def leave(world, user_id):
    with world.engine.begin() as connection:
        connection.execute(text("UPDATE memberships SET status = 'left' WHERE user_id = :id"), {"id": user_id})


def search(client, **params):
    response = client.get(f"{API}/members", params=params)
    assert response.status_code == 200
    return {item["displayName"] for item in response.json()}


def test_search_matches_names_and_public_tags(world):
    org = world.organization()
    viewer = member(world, org, "Alice", tag("写真"))
    member(world, org, "Bob", tag("React", "skill"), tag("写真"))
    member(world, org, "写真好き", tag("100%_a\\b"))
    client = world.sign_in(viewer)

    assert search(client) == {"Alice", "Bob", "写真好き"}
    assert search(client, q=" ", tag="") == {"Alice", "Bob", "写真好き"}
    assert search(client, q="aLI") == {"Alice"}
    assert search(client, q="写真") == {"Alice", "Bob", "写真好き"}
    assert search(client, tag="写") == {"Alice", "Bob"}
    assert search(client, q="ｒｅａ") == {"Bob"}
    assert search(client, q="alice", tag="写真") == {"Alice"}
    assert search(client, q="alice", tag="react") == set()
    for wildcard in ("%", "_", "\\"):
        assert search(client, q=wildcard) == {"写真好き"}
        assert search(client, tag=wildcard) == {"写真好き"}
    assert search(client, q="該当なし") == set()


@pytest.mark.parametrize("params", [{"q": "a" * 51}, {"tag": "a" * 51}, {"q": "a\0"}, {"tag": "a\0"}])
def test_invalid_search_is_rejected(world, params):
    client = world.sign_in(world.user(world.organization()))
    assert client.get(f"{API}/members", params=params).status_code == 400
    assert client.get(f"{API}/members", params={"q": "a" * 50}).status_code == 200


def test_member_detail_returns_public_profile(world):
    org = world.organization()
    other = member(world, org, "相手", tag("写真"), tag("秘密", visibility="private"), bio="こんにちは")
    client = world.sign_in(world.user(org))
    response = client.get(f"{API}/members/{other}")
    assert response.status_code == 200
    assert response.json() == {
        "id": str(other), "displayName": "相手", "avatarUrl": None, "bio": "こんにちは", "tags": [tag("写真")],
    }
    assert client.get(f"{API}/members/{uuid4()}").status_code == 404
    assert client.get(f"{API}/members/invalid").status_code == 400


def test_hidden_profiles_and_tags_do_not_leak(world):
    org = world.organization()
    marker = uuid4().hex[:8]
    shared = tag(f"共通{marker}")
    viewer = member(world, org, "閲覧者", shared, tag(f"秘密{marker}"))
    visible = member(world, org, "公開", shared, tag(f"秘密{marker}", visibility="private"))
    private = member(world, org, "非公開", shared, tag(f"非公開{marker}"), visibility="private", bio=f"紹介{marker}")
    left = member(world, org, "退会", shared, tag(f"退会{marker}"))
    leave(world, left)
    outsider = member(world, world.organization(), "他団体", shared, tag(f"他団体{marker}"))
    client = world.sign_in(viewer)

    assert search(client) == {"閲覧者", "公開"}
    assert search(client, tag=f"秘密{marker}") == {"閲覧者"}
    assert search(client, q=f"秘密{marker}") == {"閲覧者"}
    assert client.get(f"{API}/tags").json() == sorted([f"共通{marker}", f"秘密{marker}"])
    for hidden in (private, left, outsider):
        response = client.get(f"{API}/members/{hidden}")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
    recommended = client.get(f"{API}/recommendations/members").json()
    assert [item["member"]["id"] for item in recommended] == [str(visible)]
    assert recommended[0]["reasons"] == [f"共通{marker}に興味がある"]
    assert recommended[0]["member"]["tags"] == [shared]

    responses = [
        client.get(f"{API}{path}").text
        for path in ("/members", f"/members/{visible}", "/tags", "/recommendations/members", "/me")
    ]
    for secret in (f"非公開{marker}", f"退会{marker}", f"他団体{marker}", f"紹介{marker}"):
        assert all(secret not in body for body in responses)

    client = world.sign_in(private)
    own = client.get(f"{API}/members/{private}")
    assert own.status_code == 200
    assert own.json()["bio"] == f"紹介{marker}"
    assert search(client, q="非公開") == {"非公開"}
    assert f"非公開{marker}" not in client.get(f"{API}/tags").json()

    world.sign_in(visible)
    assert client.get(f"{API}/tags").json() == sorted([f"共通{marker}", f"秘密{marker}"])
    assert client.get(f"{API}/members/{visible}").json()["tags"] == [shared]

    world.sign_in(left)
    for path in ("/members", f"/members/{visible}", "/tags", "/recommendations/members"):
        assert client.get(f"{API}{path}").status_code == 403


def test_recommendations_score_and_explain_matches(world):
    org = world.organization()
    viewer = member(
        world, org, "閲覧者", tag("React", "learning"), tag("写真", "skill"), tag("映画"), tag("映画", "interest"),
        tag("料理", "interest"), tag("登山"), tag("囲碁", visibility="private"),
    )
    member(world, org, "三点", tag("React", "skill"))
    member(world, org, "二点", tag("写真", "learning"))
    member(world, org, "一点", tag("映画"), tag("映画", "interest"))
    member(world, org, "六点", tag("料理"), tag("写真", "learning"), tag("React", "skill"))
    member(world, org, "同じ得意", tag("写真", "skill"), tag("React", "learning"), tag("映画", "skill"))
    member(world, org, "閲覧者の非公開タグだけ", tag("囲碁"))
    items = world.sign_in(viewer).get(f"{API}/recommendations/members").json()
    assert [(item["member"]["displayName"], item["reasons"]) for item in items] == [
        ("六点", ["Reactを教えてもらえるかも", "写真を教えられるかも"]),
        ("三点", ["Reactを教えてもらえるかも"]),
        ("二点", ["写真を教えられるかも"]),
        ("一点", ["映画に興味がある"]),
    ]
    assert all(item.keys() == {"member", "reasons"} for item in items)


def test_recommendations_rotate_ties_daily_and_return_five(world, monkeypatch):
    org = world.organization()
    viewer = member(world, org, "閲覧者", tag("写真"))
    for number in range(8):
        member(world, org, f"同点{number}", tag("写真"))
    client = world.sign_in(viewer)

    def order(day):
        monkeypatch.setattr(members, "today", lambda: day)
        return tuple(item["member"]["id"] for item in client.get(f"{API}/recommendations/members").json())

    days = [date(2026, 1, 1) + timedelta(days=offset) for offset in range(5)]
    orders = [order(day) for day in days]
    assert all(len(ids) == 5 for ids in orders)
    assert orders == [order(day) for day in days]
    assert len(set(orders)) > 1


def test_empty_profile_has_no_recommendations(world):
    org = world.organization()
    member(world, org, "相手", tag("写真"))
    client = world.sign_in(world.user(org))
    assert client.get(f"{API}/recommendations/members").json() == []


def test_query_count_does_not_grow_with_members(world):
    org = world.organization()
    viewer = member(world, org, "閲覧者", tag("写真"))
    client = world.sign_in(viewer)
    statements = []
    event.listen(world.engine, "before_cursor_execute", lambda *args: statements.append(args[2]))

    def count(path):
        statements.clear()
        assert client.get(f"{API}{path}").status_code == 200
        return len(statements)

    paths = ("/members", "/recommendations/members")
    before = [count(path) for path in paths]
    for number in range(4):
        member(world, org, f"相手{number}", tag("写真"))
    world.sign_in(viewer)
    assert [count(path) for path in paths] == before


def test_member_endpoints_require_membership(world):
    client = world.sign_in(world.user())
    for path in ("/members", f"/members/{uuid4()}", "/tags", "/recommendations/members"):
        response = client.get(f"{API}{path}")
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "NOT_MEMBER"


def test_openapi_describes_member_endpoints():
    paths = app.openapi()["paths"]
    for path in ("/members", "/members/{member_id}", "/tags", "/recommendations/members"):
        operation = paths[API + path]["get"]
        assert {"HTTPBearer": []} in operation["security"]
        assert {"200", "400", "401", "403", "503"} <= operation["responses"].keys()
        assert "422" not in operation["responses"]
    assert "404" in paths[f"{API}/members/{{member_id}}"]["get"]["responses"]
    assert {item["name"] for item in paths[f"{API}/members"]["get"]["parameters"]} == {"q", "tag"}
