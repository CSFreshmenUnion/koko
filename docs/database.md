# DB仕様書

## F12マイグレーション（2026-12-18）

`0010_social_management`（親: `0009_activity_posts`）を追加。適用はテスト専用DBのみで実施し、Supabase/既存開発DBには未適用。

- `feed_posts.updated_at` / `deleted_at` を追加。削除済みは空本文・nullタイトル、未削除は非空本文というCHECKに変更。本文上限は既存どおり。削除時にAPIがタグといいねを除去し、ID/会話のFKは保持する。
- プロフィール別投稿に `(organization_id, author_id, created_at DESC, id DESC)` の未削除部分索引。いいね一覧に `(user_id, created_at DESC, post_id DESC)` の索引。
- `member_follows`: 団体ID・follower_id・followed_idの複合PK、自己フォロー禁止、両利用者の団体所属への複合FK、created_at、双方向一覧の索引。RLS有効、公開クライアントの直接アクセスを許すポリシーは作らない。
- 有効所属・公開プロフィールはAPIで検証し、追加時は対象所属/利用者を共有ロック、編集・削除・いいね・直接返信は投稿行ロックで競合を制御する。
- downgradeは新規テーブル/索引/列を除去し、既存の削除済み本文を「削除された投稿」という印へ変換して旧制約を復元する。消した本文/タグ/いいねは復元しない。

状態: PostgreSQL。実テーブルは `apps/api/migrations/versions/` のマイグレーションを正とする。下のSQLは初期の設計案で、実テーブルとの差は次の節にまとめる。

実装済みの `0002_user_memberships` では、`users.id` に Supabase Auth のユーザーUUIDを使い、`google_sub` と `sessions` は作成しない。`organizations` と `memberships` は以下の定義に沿う。

`0004_feed_posts` は共有フィールドの投稿と返信を `feed_posts` に保存する。返信先と元投稿は団体IDを含む外部キーで制約する。`feed_post_tags` は投稿IDとタグ文字列の組を一意にする。

## 0006〜0009 の要約

| マイグレーション | 内容 |
| --- | --- |
| `0006_post_title_likes` | `feed_posts.title`（任意、100字以内）、本文1000字・投稿タグ30字の上限、`feed_post_likes`、タグ照合用と直接の返信用の索引 |
| `0007_profile_tags` | `users.visibility`、`tags`、`user_tags` |
| `0008_activities` | `activities`、`activity_members`、`activity_tags` |
| `0009_activity_posts` | `activity_posts` と、活動ごとに古い順で読む索引 |

本文とタグの上限は `NOT VALID` で追加しており、既存の行は検査せず、以後の追加・更新に適用する。1投稿のタグ3件と、返信にタイトルを付けない制限はAPIだけで検査する。新しいテーブルは行レベルセキュリティを有効にし、APIを経由して読み書きする。

## 設計案のSQLと実テーブルの差

| 対象 | 実テーブル |
| --- | --- |
| `users` | `google_sub` はなく、`visibility`（`org` / `private`、既定 `org`）がある。`id` は自動生成せず Supabase Auth のIDを使う |
| `tags` | `name` の一意制約は `lower(name)` の一意索引。大文字小文字だけが違うタグは登録できない |
| `user_tags` | `(organization_id, user_id)` が `memberships` を参照する。所属の行を削除するとタグも消える |
| `activities` | `kind` はない。`(organization_id, id)` が一意 |
| `activity_members` | `organization_id` を持ち、活動と所属の両方を団体ID付きの外部キーで参照する。他団体の利用者は登録できない |
| `feed_posts` / `feed_post_tags` | 設計案にない。投稿タグは `tags` を参照せず、文字列で保存する |
| `feed_post_likes` | 設計案にない。`(post_id, user_id)` が主キーで、1人1投稿1件。投稿または利用者の削除で消える |
| `invite_attempts` | 設計案にない。招待コードの試行回数を利用者ごとに保存する |
| `sessions`、`connections`、`game_sessions`、`game_turns`、`notifications` | 未作成 |

## 設計案のSQL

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
