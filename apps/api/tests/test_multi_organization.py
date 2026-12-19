from sqlalchemy import text
from uuid import uuid4
import pytest


@pytest.mark.parametrize('metadata,expected_name,expected_avatar', [
    ({'name':'OAuth Name','avatar_url':'https://example.com/avatar.png'}, 'OAuth Name','https://example.com/avatar.png'),
    ({},'メンバー',None),
    ({'name':'x'*100,'avatar_url':'javascript:bad'},'x'*30,None),
    ({'name':'bad\x00name','full_name':'Safe'},'Safe',None),
    ({'name':'','avatar_url':'https://user:password@example.com/a'},'メンバー',None),
])
def test_verified_metadata_initializes_template_only_once(world,monkeypatch,metadata,expected_name,expected_avatar):
    from app import auth
    from app.main import app
    from io import BytesIO
    import json
    user=uuid4();world.users.append(user)
    monkeypatch.delitem(app.dependency_overrides,auth.get_authenticated_user_id)
    monkeypatch.setenv('SUPABASE_URL','https://example.invalid')
    monkeypatch.setenv('SUPABASE_PUBLISHABLE_KEY','test')
    monkeypatch.setattr(auth,'urlopen',lambda *_args,**_kwargs:BytesIO(json.dumps({'id':str(user),'role':'authenticated','user_metadata':metadata}).encode()))
    headers={'Authorization':'Bearer test'}
    first=world.client.get('/api/v1/account',headers=headers)
    assert first.status_code==200,first.text
    assert first.json()['displayName']==expected_name
    assert first.json()['avatarUrl']==expected_avatar
    assert world.client.patch('/api/v1/account',headers=headers,json={'displayName':'Manual'}).status_code==200
    assert world.client.get('/api/v1/account',headers=headers).json()['displayName']=='Manual'
    assert world.client.get('/api/v1/account/organizations',headers=headers).json()=={'items':[]}


def test_scoped_openapi_and_invalid_org(world):
    client=world.sign_in(world.user())
    schema=client.get('/api/v1/openapi.json').json()
    parameters=schema['paths']['/api/v1/orgs/{organization_id}/posts']['get']['parameters']
    assert any(p['name']=='organization_id' and p['in']=='path' and p['required'] for p in parameters)
    assert client.get('/api/v1/orgs/not-a-uuid/posts').status_code==400


def test_follow_likes_visibility_and_membership_revocation_stay_scoped(world):
    a,b=world.organization('A'),world.organization('B')
    user=world.user(a,'Viewer');other=world.user(a,'Other')
    with world.engine.begin() as db:
        for member in (user,other):
            db.execute(text('INSERT INTO memberships(organization_id,user_id) VALUES (:org,:id)'),{'org':b,'id':member})
    client=world.sign_in(user)
    base=lambda org:f'/api/v1/orgs/{org}'
    assert client.put(base(a)+f'/members/{other}/follow').json()['following'] is True
    assert client.get(base(b)+f'/members/{other}/follow').json()['following'] is False
    world.sign_in(other)
    client.patch(base(a)+'/me',json={'displayName':'Private A','visibility':'private'})
    post=client.post(base(a)+'/posts',json={'body':'Like me'}).json()['id']
    world.sign_in(user)
    assert client.get(base(a)+f'/members/{other}').status_code==404
    assert client.get(base(b)+f'/members/{other}').status_code==200
    assert client.put(base(a)+f'/posts/{post}/like').status_code==200
    assert len(client.get(base(a)+'/me/likes').json()['items'])==1
    assert client.get(base(b)+'/me/likes').json()['items']==[]
    with world.engine.begin() as db:
        db.execute(text("UPDATE memberships SET status='left' WHERE organization_id=:org AND user_id=:id"),{'org':a,'id':user})
    assert client.get(base(a)+'/posts').status_code==404
    assert client.get(base(b)+'/posts').status_code==200
    assert len(client.get('/api/v1/account/organizations').json()['items'])==1


def test_two_memberships_scope_profiles_and_posts(world):
    a,b,c=world.organization('A'),world.organization('B'),world.organization('C')
    user=world.user(a,'Original')
    client=world.sign_in(user)
    with world.engine.begin() as db:
        db.execute(text('INSERT INTO memberships(organization_id,user_id) VALUES (:org,:user)'),{'org':b,'user':user})
    base=lambda org:f'/api/v1/orgs/{org}'
    assert client.get('/api/v1/me').status_code==409
    assert client.get('/api/v1/posts').status_code==409
    assert client.get(base(c)+'/posts').status_code==404
    assert len(client.get('/api/v1/account/organizations').json()['items'])==2
    assert client.patch('/api/v1/account',json={'displayName':'Global','bio':'template'}).status_code==200
    assert client.patch(base(a)+'/me',json={'displayName':'A Name','visibility':'private'}).status_code==200
    assert client.get(base(b)+'/me').json()['displayName']=='Original'
    assert client.get('/api/v1/account').json()['displayName']=='Global'
    created=client.post(base(a)+'/posts',json={'body':'A secret','tags':['test']})
    assert created.status_code==201,created.text
    post=created.json()['id']
    assert created.json()['author']['displayName']=='A Name'
    assert client.get(base(b)+'/posts').json()['items']==[]
    for suffix in ['', '/related','/replies']:
        assert client.get(base(b)+'/posts/'+post+suffix).status_code==404
    assert client.put(base(b)+'/posts/'+post+'/like').status_code==404
    assert client.post(base(b)+'/posts',json={'body':'cross','replyToId':post}).status_code==404


def test_join_copies_once_and_global_remains_private(world):
    a,b=world.organization('A'),world.organization('B')
    user=world.user(a,'Existing')
    client=world.sign_in(user)
    client.patch('/api/v1/account',json={'displayName':'Template','bio':'Shared initial'})
    with world.engine.begin() as db:
        from app.invitations import hash_invite_code
        db.execute(text('UPDATE organizations SET invite_code_hash=:hash WHERE id=:id'),{'hash':hash_invite_code('code-b'),'id':b})
        icon_version = uuid4()
        db.execute(text("UPDATE organizations SET description='団体紹介' WHERE id=:id"), {'id': b})
        db.execute(
            text("INSERT INTO organization_icons (organization_id, version, content) VALUES (:org, :version, :content)"),
            {'org': b, 'version': icon_version, 'content': b'fictional icon'},
        )
    response=client.post('/api/v1/account/organizations/join',json={'inviteCode':'code-b'})
    assert response.status_code==201,response.text
    assert response.json()['profile']['displayName']=='Template'
    assert response.json()['profile']['tags']==[]
    joined_org = response.json()['organization']
    assert {key: value for key, value in joined_org.items() if key != 'joinedAt'} == {
        'id': str(b),
        'name': 'B',
        'description': '団体紹介',
        'iconVersion': str(icon_version),
        'role': 'member',
        'isOwner': False,
    }
    assert joined_org['joinedAt']
    assert client.post('/api/v1/account/organizations/join',json={'inviteCode':'code-b'}).status_code==409
    client.patch('/api/v1/account',json={'displayName':'Changed'})
    assert client.get(f'/api/v1/orgs/{b}/me').json()['displayName']=='Template'
    outsider=world.user(world.organization('Outside'))
    world.sign_in(outsider)
    assert client.get(f'/api/v1/orgs/{a}/members/{user}').status_code==404
