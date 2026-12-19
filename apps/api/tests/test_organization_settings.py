import asyncio
from io import BytesIO
from uuid import UUID

from fastapi import Request
from PIL import Image, PngImagePlugin
import pytest
from sqlalchemy import text

from app import organization_settings

def image_bytes(format="PNG", size=(512, 128)):
    image = Image.new("RGB", size, "navy")
    stream = BytesIO()
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("private-test-metadata", "must be removed")
    image.save(stream, format=format, **({"pnginfo": metadata} if format == "PNG" else {}))
    return stream.getvalue()

def owned(world):
    owner = world.user()
    response = world.sign_in(owner).post('/api/v1/account/organizations', json={'name': '架空の団体', 'description': '紹介'})
    assert response.status_code == 201
    org = UUID(response.json()['organization']['id'])
    world.organizations.append(org)
    return owner, org

def test_owner_and_admin_edit_while_member_only_reads_and_other_org_is_hidden(world):
    owner, org = owned(world)
    member = world.user(org)
    admin = world.user(org)
    outsider = world.user(world.organization())
    with world.engine.begin() as db:
        db.execute(text("UPDATE memberships SET role='admin' WHERE organization_id=:org AND user_id=:id"), {'org': org, 'id': admin})
    path = f'/api/v1/orgs/{org}/profile'
    for user, name in [(owner, '作成者が変更'), (admin, '管理者が変更')]:
        response = world.sign_in(user).patch(path, json={'name': name, 'description': '新しい紹介'})
        assert response.status_code == 200
        assert response.json()['name'] == name
        assert response.json()['iconVersion'] is None
        assert response.json()['updatedAt']
    client = world.sign_in(member)
    assert client.get(path).json()['name'] == '管理者が変更'
    assert client.patch(path, json={'name': '拒否'}).status_code == 403
    assert client.put(f'/api/v1/orgs/{org}/icon', content=image_bytes(), headers={'Content-Type': 'image/png'}).status_code == 403
    assert client.delete(f'/api/v1/orgs/{org}/icon').status_code == 403
    assert world.sign_in(outsider).get(path).status_code == 404
    assert world.sign_in(outsider).patch(path, json={'name': '拒否'}).status_code == 404
    assert world.sign_in(owner).get(f'/api/v1/orgs/{org}/administration').json()['canEditProfile'] is True

@pytest.mark.parametrize('changes', [{}, {'name': ''}, {'name': ' '}, {'name': 'x'*101}, {'description': 'x'*501}, {'name': None}, {'description': None}, {'name': 'x\x00'}, {'createdBy': 'x'}, {'iconVersion': 'x'}])
def test_invalid_profile_update_is_atomic(world, changes):
    owner, org = owned(world)
    client = world.sign_in(owner)
    path = f'/api/v1/orgs/{org}/profile'
    assert client.patch(path, json=changes).status_code == 400
    assert client.get(path).json()['name'] == '架空の団体'

@pytest.mark.parametrize('format,mime', [('PNG', 'image/png'), ('JPEG', 'image/jpeg'), ('WEBP', 'image/webp')])
def test_icons_are_private_normalized_and_metadata_free(world, format, mime):
    owner, org = owned(world)
    client = world.sign_in(owner)
    response = client.put(f'/api/v1/orgs/{org}/icon', content=image_bytes(format), headers={'Content-Type': mime})
    assert response.status_code == 200
    first = response.json()['iconVersion']
    assert first
    image_path = f'/api/v1/account/organizations/{org}/icon'
    downloaded = client.get(image_path)
    assert downloaded.status_code == 200
    assert downloaded.headers['content-type'] == 'image/png'
    assert downloaded.headers['cache-control'] == 'private, no-store'
    assert downloaded.headers['x-content-type-options'] == 'nosniff'
    with Image.open(BytesIO(downloaded.content)) as image:
        assert image.size == (256, 64)
        assert 'private-test-metadata' not in image.info
    member = world.user(org)
    assert world.sign_in(member).get(image_path).status_code == 200
    listed = client.get('/api/v1/account/organizations').json()['items']
    assert listed[0]['iconVersion'] == first
    assert 'content' not in listed[0]
    outsider = world.user(world.organization())
    assert world.sign_in(outsider).get(image_path).status_code == 404
    world.sign_in(owner)
    second = client.put(f'/api/v1/orgs/{org}/icon', content=image_bytes(), headers={'Content-Type': 'image/png'})
    assert second.json()['iconVersion'] != first
    removed = client.delete(f'/api/v1/orgs/{org}/icon')
    assert removed.status_code == 200 and removed.json()['iconVersion'] is None
    assert client.get(image_path).status_code == 404

@pytest.mark.parametrize('content,mime,status', [
    (b'<svg/>', 'image/svg+xml', 415), (b'not an image', 'image/png', 400),
    (b'', 'image/png', 400), (b'x'*(2*1024*1024+1), 'image/png', 413),
    (image_bytes(), 'image/jpeg', 400), (image_bytes(size=(4097, 1)), 'image/png', 400),
])
def test_unsafe_upload_keeps_existing_icon(world, content, mime, status):
    owner, org = owned(world)
    client = world.sign_in(owner)
    path = f'/api/v1/orgs/{org}/icon'
    assert client.put(path, content=image_bytes(), headers={'Content-Type': 'image/png'}).status_code == 200
    before = client.get(f'/api/v1/orgs/{org}/profile').json()
    response = client.put(path, content=content, headers={'Content-Type': mime})
    assert response.status_code == status
    assert client.get(f'/api/v1/orgs/{org}/profile').json() == before

def test_role_is_rechecked_after_image_processing(world, monkeypatch):
    owner, org = owned(world)
    admin = world.user(org)
    with world.engine.begin() as db:
        db.execute(text("UPDATE memberships SET role='admin' WHERE organization_id=:org AND user_id=:id"), {'org': org, 'id': admin})
    original = organization_settings.normalize_icon
    def normalize_then_revoke(content, content_type):
        result = original(content, content_type)
        with world.engine.begin() as db:
            db.execute(text("UPDATE memberships SET role='member' WHERE organization_id=:org AND user_id=:id"), {'org': org, 'id': admin})
        return result
    monkeypatch.setattr(organization_settings, 'normalize_icon', normalize_then_revoke)
    response = world.sign_in(admin).put(f'/api/v1/orgs/{org}/icon', content=image_bytes(), headers={'Content-Type': 'image/png'})
    assert response.status_code == 403
    assert world.sign_in(owner).get(f'/api/v1/orgs/{org}/profile').json()['iconVersion'] is None

def test_icon_upload_releases_database_connection_before_streaming(world):
    owner, org = owned(world)
    content = image_bytes()
    calls = 0

    async def receive():
        nonlocal calls
        assert world.engine.pool.checkedout() == 0
        calls += 1
        if calls == 1:
            return {"type": "http.request", "body": content[:16], "more_body": True}
        if calls == 2:
            return {"type": "http.request", "body": content[16:], "more_body": False}
        return {"type": "http.disconnect"}

    request = Request(
        {
            "type": "http",
            "http_version": "1.1",
            "method": "PUT",
            "scheme": "http",
            "path": f"/api/v1/orgs/{org}/icon",
            "query_string": b"",
            "headers": [(b"content-type", b"image/png")],
            "server": ("testserver", 80),
            "client": ("testclient", 123),
            "path_params": {"organization_id": str(org)},
        },
        receive,
    )

    result = asyncio.run(organization_settings.put_icon(org, request, owner, world.engine))
    assert result.iconVersion is not None
    assert calls == 2
    assert world.engine.pool.checkedout() == 0

def test_identity_update_does_not_touch_personal_or_other_organization_profiles(world):
    owner, org = owned(world)
    client = world.sign_in(owner)
    other = client.post('/api/v1/account/organizations', json={'name': '別団体'}).json()['organization']
    world.organizations.append(UUID(other['id']))
    personal = client.get(f'/api/v1/orgs/{org}/me').json()
    client.patch(f'/api/v1/orgs/{org}/profile', json={'name': '団体の新しい名前', 'description': ''})
    assert client.get(f"/api/v1/orgs/{other['id']}/profile").json()['name'] == '別団体'
    after = client.get(f'/api/v1/orgs/{org}/me').json()
    for key in ['displayName', 'avatarUrl', 'bio', 'tags', 'visibility']:
        assert personal[key] == after[key]
