# DB仕様書

状態: 草案。PostgreSQL。Alembic のマイグレーションはこの定義に合わせる（SQL は未実行・未検証）。

実装済みの `0002_user_memberships` では、`users.id` に Supabase Auth のユーザーUUIDを使い、`google_sub` と `sessions` は作成しない。`organizations` と `memberships` は以下の定義に沿う。

`0004_feed_posts` は共有フィールドの投稿と返信を `feed_posts` に保存する。返信先と元投稿は団体IDを含む外部キーで制約する。`feed_post_tags` は投稿IDとタグ文字列の組を一意にする。

```sql
create table users (
  id uuid primary key default gen_random_uuid(),
  google_sub text not null unique,
  display_name varchar(30) not null,
  avatar_url text,
  bio varchar(500) not null default '',
  profile_completed boolean not null default false,
  created_at timestamptz not null default now()
);
create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name varchar(100) not null,
  description varchar(500) not null default '',
  invite_code_hash text not null unique
);
create table memberships (
  organization_id uuid not null references organizations on delete cascade,
  user_id uuid not null unique references users on delete cascade, -- 初期版は1人1団体
  role text not null default 'member' check (role in ('member','admin')),
  status text not null default 'active' check (status in ('active','left')),
  primary key (organization_id, user_id)
);
create table tags (
  id uuid primary key default gen_random_uuid(),
  name varchar(20) not null unique
);
create table user_tags (
  organization_id uuid not null references organizations on delete cascade,
  user_id uuid not null references users on delete cascade,
  tag_id uuid not null references tags,
  kind text not null check (kind in ('hobby','interest','skill','learning')),
  visibility text not null default 'org' check (visibility in ('org','private')),
  primary key (organization_id, user_id, tag_id, kind)
);
create table connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations on delete cascade,
  requester_id uuid not null references users on delete cascade,
  recipient_id uuid not null references users on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  check (requester_id <> recipient_id)
);
create unique index connections_pair on connections
  (organization_id, least(requester_id, recipient_id), greatest(requester_id, recipient_id));
create table activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations on delete cascade,
  creator_id uuid not null references users,
  kind text not null default 'activity' check (kind in ('activity','game')),
  title varchar(50) not null,
  description varchar(1000) not null,
  capacity int not null check (capacity between 2 and 100),
  duration_minutes int not null check (duration_minutes between 5 and 15),
  status text not null default 'open' check (status in ('open','in_progress','completed','cancelled')),
  started_at timestamptz,
  created_at timestamptz not null default now()
);
create table activity_members (
  activity_id uuid not null references activities on delete cascade,
  user_id uuid not null references users on delete cascade,
  status text not null check (status in ('invited','joined','declined')),
  joined_at timestamptz,
  primary key (activity_id, user_id)
);
create table activity_tags (
  activity_id uuid not null references activities on delete cascade,
  tag_id uuid not null references tags,
  primary key (activity_id, tag_id)
);
create table activity_posts (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references activities on delete cascade,
  author_id uuid not null references users,
  kind text not null check (kind in ('result','question','impression')),
  content varchar(2000) not null,
  created_at timestamptz not null default now()
);
create table game_sessions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null unique references activities on delete cascade,
  game_type text not null check (game_type in ('meeting','telephone','relay')),
  prompt varchar(200) not null,
  state text not null default 'waiting' check (state in ('waiting','playing','finished')),
  version int not null default 0,
  deadline timestamptz
);
create table game_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references game_sessions on delete cascade,
  user_id uuid not null references users,
  turn_index int not null,
  content varchar(500) not null,
  unique (session_id, turn_index),
  unique (session_id, user_id)
);
create table notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations on delete cascade,
  user_id uuid not null references users on delete cascade,
  type text not null,
  payload jsonb not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
```

## 補足

- 定員: 参加処理で `activities` の行を `for update` でロックしてから人数を数える。作成者は作成時に `joined` で登録する
- つながり: 拒否・解除した行は削除し、再申請できるようにする（`rejected` は応答にだけ使う）
- シード: 架空の団体1件、メンバー20人程度、タグ、つながり、活動
