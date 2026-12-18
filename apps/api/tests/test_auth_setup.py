from io import BytesIO
import json
from urllib.error import HTTPError

import pytest

from app import auth_setup

SETTINGS = {'SUPABASE_URL': 'https://abcdefghijklmnopqrst.supabase.co', 'SUPABASE_ACCESS_TOKEN': 'test-management-token'}


def test_plan_only_enables_prepared_providers_and_never_disables_existing():
    patch, missing = auth_setup.provider_plan({
        'SUPABASE_AUTH_DISCORD_CLIENT_ID': 'test-client',
        'SUPABASE_AUTH_DISCORD_SECRET': 'test-secret',
    }, ['email', 'discord', 'github'])
    assert patch == {
        'external_email_enabled': True,
        'external_discord_enabled': True,
        'external_discord_client_id': 'test-client',
        'external_discord_secret': 'test-secret',
    }
    assert 'github' in missing
    assert not any(value is False for value in patch.values())


@pytest.mark.parametrize('provider', auth_setup.PROVIDERS[1:])
def test_provider_fields_match_management_api(provider):
    prefix = 'SUPABASE_AUTH_' + provider.upper()
    settings = {prefix + '_CLIENT_ID': 'id', prefix + '_SECRET': 'secret'}
    patch, missing = auth_setup.provider_plan(settings, [provider])
    assert not missing
    assert patch[f'external_{provider}_enabled'] is True
    assert patch[f'external_{provider}_secret'] == 'secret'


def test_missing_management_token_never_sends_a_request(monkeypatch):
    monkeypatch.setattr(auth_setup, 'urlopen', lambda *_a, **_k: pytest.fail('must not send'))
    with pytest.raises(ValueError, match='SUPABASE_ACCESS_TOKEN'):
        auth_setup.apply_settings({'SUPABASE_URL': SETTINGS['SUPABASE_URL']}, {'external_email_enabled': True})


@pytest.mark.parametrize('provider', ['apple', 'azure', 'x', 'spotify'])
def test_deferred_and_removed_providers_cannot_be_prepared(provider):
    with pytest.raises(ValueError, match='Unsupported provider'):
        auth_setup.provider_plan({}, [provider])


def test_apply_targets_only_the_supabase_management_endpoint(monkeypatch):
    def send(request, timeout):
        assert request.full_url == 'https://api.supabase.com/v1/projects/abcdefghijklmnopqrst/config/auth'
        assert request.method == 'PATCH'
        assert request.get_header('Authorization') == 'Bearer test-management-token'
        assert json.loads(request.data) == {'external_email_enabled': True}
        return BytesIO(b'{}')
    monkeypatch.setattr(auth_setup, 'urlopen', send)
    auth_setup.apply_settings(SETTINGS, {'external_email_enabled': True})


@pytest.mark.parametrize('url', ['http://example.com', 'https://example.com', 'https://abcdefghijklmnopqrst.supabase.co/other'])
def test_rejects_nonproject_urls(url):
    with pytest.raises(ValueError):
        auth_setup.project_url({'SUPABASE_URL': url})


def test_http_error_does_not_expose_provider_secrets(monkeypatch):
    def fail(request, timeout):
        raise HTTPError(request.full_url, 400, 'sensitive-secret', None, None)
    monkeypatch.setattr(auth_setup, 'urlopen', fail)
    with pytest.raises(ValueError) as error:
        auth_setup.apply_settings(SETTINGS, {'external_email_enabled': True})
    assert 'sensitive-secret' not in str(error.value)
    assert 'test-management-token' not in str(error.value)


def test_default_cli_is_read_only(monkeypatch, capsys):
    monkeypatch.setattr('sys.argv', ['auth_setup', '--providers', 'email'])
    monkeypatch.setenv('SUPABASE_URL', SETTINGS['SUPABASE_URL'])
    monkeypatch.setenv('SUPABASE_PUBLISHABLE_KEY', 'test-public-key')
    def send(request, timeout):
        assert request.get_method() == 'GET'
        assert request.get_header('Authorization') is None
        return BytesIO(b'{"external":{"email":true}}')
    monkeypatch.setattr(auth_setup, 'urlopen', send)
    auth_setup.main()
    assert 'no settings changed' in capsys.readouterr().out


def test_redirect_update_preserves_existing_urls_and_other_settings(monkeypatch):
    def send(request, timeout):
        if request.get_method() == 'GET':
            return BytesIO(b'{"uri_allow_list":"https://example.com/login","mailer_autoconfirm":false}')
        patch = json.loads(request.data)
        assert patch == {
            'external_email_enabled': True,
            'uri_allow_list': 'https://example.com/login,http://127.0.0.1:47310/login',
        }
        return BytesIO(b'{}')
    monkeypatch.setattr(auth_setup, 'urlopen', send)
    auth_setup.apply_settings(SETTINGS, {'external_email_enabled': True}, ['http://127.0.0.1:47310/login'])


@pytest.mark.parametrize('url', ['http://example.com/login', 'https://*.example.com/login'])
def test_rejects_insecure_or_wildcard_redirects_before_sending(monkeypatch, url):
    monkeypatch.setattr(auth_setup, 'urlopen', lambda *_a, **_k: pytest.fail('must not send'))
    with pytest.raises(ValueError):
        auth_setup.apply_settings(SETTINGS, {'external_email_enabled': True}, [url])
