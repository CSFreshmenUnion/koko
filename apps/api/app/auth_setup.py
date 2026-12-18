"""Inspect Supabase login settings and apply only explicitly prepared providers."""

import argparse
import json
from os import environ
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

PROVIDERS = ('email', 'google', 'discord', 'x', 'apple', 'azure', 'github', 'slack_oidc', 'spotify')


def project_url(settings):
    parsed = urlsplit(settings.get('SUPABASE_URL', '').strip().rstrip('/'))
    if (parsed.scheme != 'https' or not parsed.hostname
            or not re.fullmatch(r'[a-z0-9]{20}\.supabase\.co', parsed.hostname)
            or parsed.username or parsed.password or parsed.port not in (None, 443)
            or parsed.path not in ('', '/') or parsed.query or parsed.fragment):
        raise ValueError('SUPABASE_URL must be the hosted project HTTPS URL.')
    return 'https://' + parsed.hostname


def read_json(request):
    try:
        with urlopen(request, timeout=15) as response:
            payload = json.load(response)
        if not isinstance(payload, dict):
            raise ValueError('Supabase returned an unexpected response.')
        return payload
    except HTTPError as error:
        raise ValueError(f'Supabase request failed (HTTP {error.code}); verify access and settings.') from None
    except (URLError, TimeoutError, json.JSONDecodeError):
        raise ValueError('Supabase request failed; check network access.') from None


def provider_plan(settings, providers):
    patch, missing = {}, {}
    for provider in providers:
        if provider not in PROVIDERS:
            raise ValueError('Unsupported provider.')
        if provider == 'email':
            patch['external_email_enabled'] = True
            continue
        prefix = 'SUPABASE_AUTH_' + provider.upper()
        keys = (prefix + '_CLIENT_ID', prefix + '_SECRET')
        if provider == 'azure':
            keys += (prefix + '_URL',)
        absent = [key for key in keys if not settings.get(key, '').strip()]
        if absent:
            missing[provider] = absent
            continue
        patch.update({
            f'external_{provider}_enabled': True,
            f'external_{provider}_client_id': settings[keys[0]].strip(),
            f'external_{provider}_secret': settings[keys[1]].strip(),
        })
        if provider == 'azure':
            tenant_url = settings[keys[2]].strip()
            parsed = urlsplit(tenant_url)
            if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError('Azure tenant URL must use HTTPS.')
            patch['external_azure_url'] = tenant_url
    return patch, missing


def apply_settings(settings, patch, redirects=()):
    base = project_url(settings)
    token = settings.get('SUPABASE_ACCESS_TOKEN', '').strip()
    if not token:
        raise ValueError('SUPABASE_ACCESS_TOKEN is required to apply settings.')
    if not patch:
        raise ValueError('No prepared provider settings to apply.')
    reference = urlsplit(base).hostname.split('.')[0]
    endpoint = f'https://api.supabase.com/v1/projects/{reference}/config/auth'
    if redirects:
        for redirect in redirects:
            parsed = urlsplit(redirect)
            local_http = parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1')
            if (not parsed.hostname or not (parsed.scheme == 'https' or local_http)
                    or parsed.username or parsed.password or parsed.fragment or '*' in redirect):
                raise ValueError('Redirects must be exact HTTPS URLs or local HTTP URLs.')
        current = read_json(Request(endpoint, headers={'Authorization': 'Bearer ' + token}))
        existing = [value.strip() for value in (current.get('uri_allow_list') or '').split(',') if value.strip()]
        patch = {**patch, 'uri_allow_list': ','.join(dict.fromkeys([*existing, *redirects]))}
    # Project keys/DB passwords cannot authorize the Management API.
    read_json(Request(
        endpoint,
        data=json.dumps(patch).encode(), method='PATCH',
        headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
    ))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--providers', nargs='+', choices=PROVIDERS, default=list(PROVIDERS))
    parser.add_argument('--apply', action='store_true', help='Apply prepared credentials; default is read-only.')
    parser.add_argument('--allow-redirect', action='append', default=[], help='Append an exact login return URL without removing existing URLs.')
    args = parser.parse_args()
    try:
        base = project_url(environ)
        key = environ.get('SUPABASE_PUBLISHABLE_KEY', '').strip()
        if not key:
            raise ValueError('SUPABASE_PUBLISHABLE_KEY is required.')
        current = read_json(Request(base + '/auth/v1/settings', headers={'apikey': key}))
        patch, missing = provider_plan(environ, args.providers)
        for provider in args.providers:
            enabled = bool(current.get('external', {}).get(provider))
            state = 'enabled' if enabled else 'disabled'
            readiness = 'credentials missing' if provider in missing else 'ready'
            print(f'{provider}: {state}; {readiness}')
        for provider, keys in missing.items():
            print(provider + ' needs: ' + ', '.join(keys))
        if args.apply:
            apply_settings(environ, patch, args.allow_redirect)
            print('Prepared provider settings applied; test each real login separately.')
        else:
            print('Read-only check complete; no settings changed.')
    except ValueError as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
