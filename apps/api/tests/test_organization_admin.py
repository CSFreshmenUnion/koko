"""Tests for F14 organization creation, invite code rotation, and administrator roles."""

from io import BytesIO
import json
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import text

from app import auth
from app.invitations import hash_invite_code
from app.main import app


def test_create_organization_is_atomic_and_stores_only_hashed_invite_code(world):
    creator = world.user()
    client = world.sign_in(creator)
    client.patch("/api/v1/account", json={"displayName": "創立者アカウント", "bio": "全体の自己紹介"})

    response = client.post(
        "/api/v1/account/organizations",
        json={"name": "  LoGeek サークル  ", "description": "  技術共有の場  "},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    org_id = UUID(payload["organization"]["id"])
    world.organizations.append(org_id)

    assert payload["organization"]["name"] == "LoGeek サークル"
    assert payload["organization"]["role"] == "admin"
    assert payload["organization"]["isOwner"] is True
    assert payload["profile"]["displayName"] == "創立者アカウント"
    assert payload["profile"]["bio"] == "全体の自己紹介"
    assert payload["profile"]["profileCompleted"] is True
    invite_code = payload["inviteCode"]
    assert len(invite_code) == 32

    with world.engine.connect() as conn:
        row = conn.execute(
            text("SELECT name, description, invite_code_hash, created_by FROM organizations WHERE id = :id"),
            {"id": org_id},
        ).mappings().one()
        assert row["name"] == "LoGeek サークル"
        assert row["description"] == "技術共有の場"
        assert row["created_by"] == creator
        assert row["invite_code_hash"] == hash_invite_code(invite_code)
        assert row["invite_code_hash"] != invite_code

    # Editing global account afterwards does not alter existing organization profile.
    assert client.patch("/api/v1/account", json={"displayName": "変更後の全体名"}).status_code == 200
    assert client.get(f"/api/v1/orgs/{org_id}/me").json()["displayName"] == "創立者アカウント"

    listed = client.get("/api/v1/account/organizations").json()["items"]
    assert listed == [payload["organization"]]


def test_create_organization_validation_and_spoofing_rejection(world):
    user = world.user()
    client = world.sign_in(user)

    for bad_payload in [
        {"name": "   "},
        {"name": "x" * 101},
        {"name": "Valid", "description": "y" * 501},
        {"name": "Valid", "createdBy": str(uuid4())},
        {"name": "Valid", "role": "admin"},
        {"name": "Valid", "isOwner": True},
        {"name": "bad\x00name"},
    ]:
        assert client.post("/api/v1/account/organizations", json=bad_payload).status_code == 400


def test_join_ignores_metadata_admin_role_spoof(world, monkeypatch):
    org_id = world.organization("ターゲット団体")
    client = world.sign_in(world.user(org_id, "既存"))
    with world.engine.begin() as conn:
        conn.execute(
            text("UPDATE organizations SET invite_code_hash = :hash WHERE id = :id"),
            {"hash": hash_invite_code("join-token-spoof-check"), "id": org_id},
        )

    attacker = uuid4()
    world.users.append(attacker)
    monkeypatch.delitem(app.dependency_overrides, auth.get_authenticated_user_id)
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setattr(
        auth,
        "urlopen",
        lambda *_args, **_kwargs: BytesIO(
            json.dumps(
                {
                    "id": str(attacker),
                    "role": "authenticated",
                    "user_metadata": {"name": "Spoofer", "role": "admin", "isOwner": True},
                }
            ).encode()
        ),
    )

    headers = {"Authorization": "Bearer spoof-token"}
    joined = world.client.post(
        "/api/v1/account/organizations/join",
        headers=headers,
        json={"inviteCode": "join-token-spoof-check"},
    )
    assert joined.status_code == 201, joined.text
    orgs = world.client.get("/api/v1/account/organizations", headers=headers).json()["items"]
    assert orgs[0]["role"] == "member"
    assert orgs[0]["isOwner"] is False
    assert world.client.get(f"/api/v1/orgs/{org_id}/administration", headers=headers).status_code == 403
    assert world.client.post(f"/api/v1/orgs/{org_id}/invite-code", headers=headers).status_code == 403


def test_administration_permissions_privacy_rotation_and_role_lifecycle(world):
    owner = world.user()
    client = world.sign_in(owner)
    created = client.post("/api/v1/account/organizations", json={"name": "管理テスト団体"}).json()
    org_id = UUID(created["organization"]["id"])
    world.organizations.append(org_id)
    initial_code = created["inviteCode"]

    member = world.user()
    third_user = world.user()
    outsider = world.user(world.organization("他団体"))

    # Member joins with initial invite code and sets private profile/tags.
    world.sign_in(member)
    joined = client.post("/api/v1/account/organizations/join", json={"inviteCode": initial_code})
    assert joined.status_code == 201
    assert client.patch(
        f"/api/v1/orgs/{org_id}/me",
        json={
            "displayName": "一般メンバー",
            "bio": "PRIVATE_BIO_SECRET",
            "visibility": "private",
            "tags": [{"name": "PRIVATE_TAG_SECRET", "kind": "hobby", "visibility": "private"}],
        },
    ).status_code == 200

    # Regular member is forbidden from all admin endpoints.
    assert client.get(f"/api/v1/orgs/{org_id}/administration").status_code == 403
    assert client.post(f"/api/v1/orgs/{org_id}/invite-code").status_code == 403
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{member}", json={"isAdmin": True}).status_code == 403

    # Outsider gets 404 (tenant existence hidden).
    world.sign_in(outsider)
    assert client.get(f"/api/v1/orgs/{org_id}/administration").status_code == 404
    assert client.post(f"/api/v1/orgs/{org_id}/invite-code").status_code == 404
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{member}", json={"isAdmin": True}).status_code == 404

    # Owner inspects administration: minimal fields only, no private bio/tags leaked.
    world.sign_in(owner)
    admin_view = client.get(f"/api/v1/orgs/{org_id}/administration")
    assert admin_view.status_code == 200
    body = admin_view.json()
    assert body["viewerIsOwner"] is True
    assert body["canRotateInviteCode"] is True
    assert body["canManageAdministrators"] is True
    assert "PRIVATE_BIO_SECRET" not in admin_view.text
    assert "PRIVATE_TAG_SECRET" not in admin_view.text
    for entry in body["members"]:
        assert set(entry.keys()) == {"id", "displayName", "avatarUrl", "role", "isOwner"}

    # Owner cannot demote self.
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{owner}", json={"isAdmin": False}).status_code == 409
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{outsider}", json={"isAdmin": True}).status_code == 404

    # Owner promotes member -> appointed admin can rotate invite code, cannot manage roles.
    promoted = client.put(f"/api/v1/orgs/{org_id}/administrators/{member}", json={"isAdmin": True})
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"
    assert promoted.json()["isOwner"] is False

    world.sign_in(member)
    appointed_view = client.get(f"/api/v1/orgs/{org_id}/administration").json()
    assert appointed_view["viewerIsOwner"] is False
    assert appointed_view["canRotateInviteCode"] is True
    assert appointed_view["canManageAdministrators"] is False
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{third_user}", json={"isAdmin": True}).status_code == 403

    rotated = client.post(f"/api/v1/orgs/{org_id}/invite-code")
    assert rotated.status_code == 200
    new_code = rotated.json()["inviteCode"]
    assert new_code != initial_code

    # Old code fails, new code succeeds for a third user.
    world.sign_in(third_user)
    assert client.post("/api/v1/account/organizations/join", json={"inviteCode": initial_code}).status_code == 404
    assert client.post("/api/v1/account/organizations/join", json={"inviteCode": new_code}).status_code == 201

    # Owner demotes member -> member loses access immediately.
    world.sign_in(owner)
    demoted = client.put(f"/api/v1/orgs/{org_id}/administrators/{member}", json={"isAdmin": False})
    assert demoted.status_code == 200
    assert demoted.json()["role"] == "member"

    world.sign_in(member)
    assert client.get(f"/api/v1/orgs/{org_id}/administration").status_code == 403
    assert client.post(f"/api/v1/orgs/{org_id}/invite-code").status_code == 403

    # Left member cannot access administration even if previously promoted; owner cannot target left member.
    with world.engine.begin() as conn:
        conn.execute(
            text("UPDATE memberships SET status = 'left', role = 'admin' WHERE organization_id = :org AND user_id = :user"),
            {"org": org_id, "user": member},
        )
    assert client.get(f"/api/v1/orgs/{org_id}/administration").status_code == 404
    world.sign_in(owner)
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{member}", json={"isAdmin": True}).status_code == 404


def test_legacy_org_without_created_by_grants_admin_only_rotate_access(world):
    org_id = world.organization("既存団体")
    appointed = world.user(org_id, "既存管理者")
    with world.engine.begin() as conn:
        conn.execute(
            text("UPDATE memberships SET role = 'admin' WHERE organization_id = :org AND user_id = :user"),
            {"org": org_id, "user": appointed},
        )

    client = world.sign_in(appointed)
    orgs = client.get("/api/v1/account/organizations").json()["items"]
    assert orgs[0]["role"] == "admin"
    assert orgs[0]["isOwner"] is False

    view = client.get(f"/api/v1/orgs/{org_id}/administration")
    assert view.status_code == 200
    assert view.json()["canRotateInviteCode"] is True
    assert view.json()["canManageAdministrators"] is False
    assert client.post(f"/api/v1/orgs/{org_id}/invite-code").status_code == 200
    assert client.put(f"/api/v1/orgs/{org_id}/administrators/{appointed}", json={"isAdmin": False}).status_code == 403


def test_organization_admin_endpoints_in_openapi_without_422():
    with TestClient(app) as client:
        spec = client.get("/api/v1/openapi.json").json()
    paths = spec["paths"]
    for path, method in [
        ("/api/v1/account/organizations", "post"),
        ("/api/v1/orgs/{organization_id}/administration", "get"),
        ("/api/v1/orgs/{organization_id}/invite-code", "post"),
        ("/api/v1/orgs/{organization_id}/administrators/{member_id}", "put"),
    ]:
        op = paths[path][method]
        assert {"HTTPBearer": []} in op["security"]
        assert "422" not in op["responses"]
        assert op["responses"]["400"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/ErrorResponse"
    assert "/api/v1/administration" not in paths
    assert "/api/v1/invite-code" not in paths
