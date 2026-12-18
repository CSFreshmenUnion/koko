"""All configured Supabase login methods share UUID-based API authorization."""

import json
from io import BytesIO
from uuid import uuid4

import pytest

from app import auth
from app.main import app

PROVIDERS = ['email', 'google', 'discord', 'x', 'apple', 'azure', 'github', 'slack_oidc', 'spotify']


def upstream_user(monkeypatch, user_id, provider, **metadata):
    monkeypatch.setenv('SUPABASE_URL', 'https://example.invalid')
    monkeypatch.setenv('SUPABASE_PUBLISHABLE_KEY', 'test-key')
    payload = {
        'id': str(user_id), 'role': 'authenticated', 'is_anonymous': False,
        'app_metadata': {'provider': provider, **metadata},
        # External identifiers and editable metadata are never the application identity.
        'identities': [{'provider': provider, 'id': 'external-account-not-a-uuid'}],
        'user_metadata': {'id': str(uuid4()), 'role': 'admin', **metadata},
    }

    def fetch(request, timeout):
        assert request.full_url == 'https://example.invalid/auth/v1/user'
        assert request.get_header('Authorization') == 'Bearer provider-test-token'
        assert request.get_header('Apikey') == 'test-key'
        return BytesIO(json.dumps(payload).encode())

    monkeypatch.setattr(auth, 'urlopen', fetch)
    monkeypatch.delitem(app.dependency_overrides, auth.get_authenticated_user_id)


@pytest.mark.parametrize('provider', PROVIDERS)
def test_provider_uses_supabase_uuid_and_keeps_profile_and_membership(world, monkeypatch, provider):
    organization = world.organization()
    user = world.user(organization, 'Existing profile')
    upstream_user(monkeypatch, user, provider)
    headers = {'Authorization': 'Bearer provider-test-token'}
    first = world.client.get('/api/v1/me', headers=headers)
    second = world.client.get('/api/v1/me', headers=headers)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert first.json()['id'] == str(user)
    assert first.json()['displayName'] == 'Existing profile'
    assert first.json()['organization']['id'] == str(organization)


@pytest.mark.parametrize('provider', PROVIDERS)
def test_provider_metadata_cannot_replace_invitation_membership(world, monkeypatch, provider):
    organization = world.organization()
    user = world.user()
    upstream_user(monkeypatch, user, provider, organization_id=str(organization), role='admin')
    headers = {'Authorization': 'Bearer provider-test-token'}
    me = world.client.get('/api/v1/me', headers=headers)
    assert me.status_code == 200
    assert me.json()['organization'] is None
    posts = world.client.get('/api/v1/posts', headers=headers)
    assert posts.status_code == 403
    assert posts.json()['error']['code'] == 'NOT_MEMBER'
