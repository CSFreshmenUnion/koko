from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import text

from app.invitations import issue_invite


def test_join_invite_errors_and_membership(world):
    organization_id = world.organization()
    with world.engine.begin() as connection:
        _, code = issue_invite(connection, name=None, organization_id=organization_id)
    user_id = world.user()
    client = world.sign_in(user_id)
    base = "/api/v1/organizations/join"

    assert client.post(base, json={"inviteCode": "invalid-fictional-code"}).status_code == 404
    joined = client.post(base, json={"inviteCode": code})
    assert joined.status_code == 200
    assert joined.json()["organization"]["id"] == str(organization_id)
    assert client.post(base, json={"inviteCode": code}).status_code == 409
    other_org = world.organization("別のテスト団体")
    with world.engine.begin() as connection:
        _, other_code = issue_invite(connection, name=None, organization_id=other_org)
    assert client.post(base, json={"inviteCode": other_code}).status_code == 409


def test_join_rate_limit_returns_retry_after(world):
    base = "/api/v1/organizations/join"
    user_id = world.user()
    client = world.sign_in(user_id)
    with world.engine.begin() as connection:
        connection.execute(text("""
            INSERT INTO invite_attempts (user_id, window_start, attempts)
            VALUES (:user, date_trunc('minute', statement_timestamp()), 10)
        """), {"user": user_id})
    limited = client.post(base, json={"inviteCode": "fictional-invalid"})
    assert limited.status_code == 429
    assert 1 <= int(limited.headers["Retry-After"]) <= 60
    assert limited.json()["error"]["code"] == "RATE_LIMITED"


def test_concurrent_join_creates_one_membership(world):
    organization_id = world.organization()
    with world.engine.begin() as connection:
        _, code = issue_invite(connection, name=None, organization_id=organization_id)
    user_id = world.user()
    world.sign_in(user_id)

    def join():
        return world.client.post("/api/v1/organizations/join", json={"inviteCode": code}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: join(), range(2)))
    assert sorted(results) == [200, 409]
    with world.engine.connect() as connection:
        count = connection.execute(
            text("SELECT count(*) FROM memberships WHERE user_id = :user AND organization_id = :org"),
            {"user": user_id, "org": organization_id},
        ).scalar_one()
    assert count == 1


def test_unjoined_user_cannot_access_organization_api(world):
    world.organization()
    client = world.sign_in(world.user())
    assert client.get("/api/v1/posts").status_code == 403


def test_unstorable_invite_code_is_rejected(world):
    client = world.sign_in(world.user())
    response = client.post(
        "/api/v1/organizations/join",
        content=b'{"inviteCode": "\\ud800"}', headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 400
