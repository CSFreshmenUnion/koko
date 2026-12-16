# API仕様書

状態: 草案。実装後は FastAPI の OpenAPI（`/api/v1/openapi.json`）を正とし、この文書と差が出たら同じPRで直す。

## 共通

- ベースパス `/api/v1`。`GET /api/health` と `GET /api` は実装済み
- JSON、キーは camelCase。IDは UUID 文字列。日時は ISO 8601 UTC
- 実装済みの `GET /me` は Supabase Auth の `Authorization: Bearer <access_token>` で認証する。初回アクセスで利用者を作成し、未所属なら `organization: null` を返す。プロフィールの初期表示名は「メンバー」、タグはプロフィール機能を実装するまで空配列。未認証は401、認証サービスの障害は503。
- 下記の未実装エンドポイントにあるセッションCookie方式の記述は、既存案として残している。
- 所属前に使えるのは `/auth/*`, `GET /me`, `POST /organizations/join`
- 一覧はページネーションなし（100人規模）

## エラー

```json
{ "error": { "code": "ACTIVITY_FULL", "message": "定員に達しています" } }
```

| HTTP | code |
| --- | --- |
| 400 | `VALIDATION_ERROR`, `SELF_CONNECTION` |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN`, `NOT_MEMBER`, `NOT_PARTICIPANT` |
| 404 | `NOT_FOUND`, `INVALID_INVITE_CODE` |
| 409 | `ALREADY_JOINED`, `ACTIVITY_FULL`, `DUPLICATE_CONNECTION`, `INVALID_STATE`, `NOT_YOUR_TURN`, `VERSION_CONFLICT` |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` |

FastAPI 標準の 422 は使わず、400 `VALIDATION_ERROR` に変換する。

## 型

### 共有フィールド

共有フィールドのAPIはSupabase AuthのBearerトークンを使用し、有効な団体所属が必要。個別の投稿・返信は同じ団体内で取得する。

| API | 入出力 |
| --- | --- |
| `POST /api/v1/posts` | `{ body, tags?, replyToId? }` を受け取り、作成した投稿を201で返す。返信の起点はサーバーが決定する |
| `GET /api/v1/posts` | 元投稿を新しい順に返す |
| `GET /api/v1/posts/{postId}` | 投稿または返信の詳細を返す |
| `GET /api/v1/posts/{postId}/replies` | 元投稿に属する返信を古い順に返す |
| `GET /api/v1/posts/{postId}/related` | 同じ団体の関連投稿と返信を理由付きで返す |

関連候補は、保存されたタグの完全一致で判定する。対象の投稿自身と閲覧者本人の投稿を除き、一致したタグが多い順、同数なら新しい順、同時刻ならIDの降順に並べる。最大3件を返し、該当なしは空配列。応答の各要素は `{ post, reason: { commonTags } }`。上限内で件数を減らす場合は `limit` を渡せる。タグがない投稿と本文だけの類似性は判定対象外。

投稿には `id`、`body`、`author`（`id`、`displayName`、`avatarUrl`）、`createdAt`、`replyToId`、`rootPostId`、`tags` が含まれる。一覧は `{ items, nextCursor }` を返し、続きを取得する場合は `cursor` に `nextCursor` を渡す。`limit` は既定20件、最大100件。本文・タグは前後の空白を除去し、空の値は400。タグは省略でき、重複はまとめる。本文とタグの上限は未決。

返信を作るときは、直接の返信先を `replyToId` に指定する。以下は架空データを使った `POST /api/v1/posts` の例。

```json
{
  "body": "写真はどうやって整理した？",
  "replyToId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "tags": ["写真"]
}
```

作成成功時の応答は201。最初の返信では `replyToId` と `rootPostId` が同じになる。返信への返信では直接の返信先と会話の起点をそれぞれ返す。

```json
{
  "id": "0bfaf7a4-99c7-4d3b-9ab0-30dcbd834f51",
  "body": "写真はどうやって整理した？",
  "author": {
    "id": "e1cf1100-ca85-4b47-abc7-3c54eb81a65e",
    "displayName": "テストメンバー",
    "avatarUrl": null
  },
  "createdAt": "2026-12-15T12:00:00Z",
  "replyToId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "rootPostId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "tags": ["写真"]
}
```

返信一覧の取得には `rootPostId` を使い、投稿・返信を直接開くときはその投稿の `id` を使う。エラーの型と応答例はOpenAPIにも記載している。

関連候補を画面に表示するときは、同じ投稿形式を使い、`reason.commonTags` を関連理由として読み込む。候補1件の応答例を示す。

```json
[
  {
    "post": {
      "id": "0bfaf7a4-99c7-4d3b-9ab0-30dcbd834f51",
      "body": "写真はどうやって整理した？",
      "author": {
        "id": "e1cf1100-ca85-4b47-abc7-3c54eb81a65e",
        "displayName": "テストメンバー",
        "avatarUrl": null
      },
      "createdAt": "2026-12-15T12:00:00Z",
      "replyToId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
      "rootPostId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
      "tags": ["写真"]
    },
    "reason": { "commonTags": ["写真"] }
  }
]
```

```ts
type TagKind = 'hobby' | 'interest' | 'skill' | 'learning';
type Tag = { name: string; kind: TagKind; visibility: 'org' | 'private' };
type MemberSummary = { id: string; displayName: string; avatarUrl: string | null; tags: Tag[] };
type Connection = { id: string; requesterId: string; recipientId: string; status: 'pending' | 'accepted' | 'rejected'; other: MemberSummary };
type Member = MemberSummary & { bio: string; connection: Connection | null };
type Me = { id: string; displayName: string; avatarUrl: string | null; bio: string; tags: Tag[];
  organization: { id: string; name: string } | null; profileCompleted: boolean };
type ActivityStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';
type Activity = { id: string; creator: MemberSummary; title: string; description: string; capacity: number;
  durationMinutes: number; tags: string[]; status: ActivityStatus; startedAt: string | null;
  members: { user: MemberSummary; status: 'invited' | 'joined' | 'declined' }[] };
type Post = { id: string; author: MemberSummary; kind: 'result' | 'question' | 'impression'; content: string; createdAt: string };
type Graph = { nodes: { id: string; displayName: string; avatarUrl: string | null }[];
  edges: { source: string; target: string; type: 'confirmed' }[] };
type Suggestion = { title: string; description: string; reason: string; durationMinutes: number; capacity: number };
type GameType = 'meeting' | 'telephone' | 'relay';
type Game = { id: string; activityId: string; type: GameType; prompt: string;
  state: 'waiting' | 'playing' | 'finished'; version: number; deadline: string | null;
  players: MemberSummary[]; currentUserId: string | null;
  turns: { userId: string; index: number; content: string }[] };
type Notification = { id: string; type: 'invitation' | 'connection_request' | 'connection_accepted' | 'activity_updated';
  payload: { activityId?: string; connectionId?: string; actorName: string }; readAt: string | null; createdAt: string };
```

## エンドポイント

| API | 入力 | 成功 | 主なエラー |
| --- | --- | --- | --- |
| `POST /auth/google` | `{ credential }` | 200 `Me` + Cookie | 401, 429 |
| `POST /auth/logout` | ― | 204 | |
| `GET /me` | ― | 200 `Me` | 401 |
| `PATCH /me` | `{ displayName }`。前後の空白を除き1〜30文字を保存し、`profileCompleted` を true にする | 200 `Me` | 400, 401, 403, 503 |
| `POST /organizations/join` | `{ inviteCode }` | 200 `Me` | 404, 409, 429 |

`POST /organizations/join` はSupabase AuthのBearerトークンで認証する。コードの前後の空白を除去し、大文字小文字を区別せず、正規化した文字列のSHA-256を照合する。空欄は400、無効なコードは404、所属記録がある場合は409。認証済みの利用者ごとに、入力検証を通った試行を毎分10回まで受け付け、超過時は429と `Retry-After` を返す。コードの登録と再発行は [サーバー側のコマンド](seed-data.md) を使う。
| `GET /tags` | ― | 200 `string[]` | |
| `GET /members` | `?q=&tag=` | 200 `MemberSummary[]` | |
| `GET /members/:id` | ― | 200 `Member` | 404 |
| `GET /recommendations/members` | ― | 200 `{ member, reasons: string[] }[]`（最大5件） | |
| `GET /graph` | `?scope=self\|all&tag=` | 200 `Graph` | 400 |
| `GET /connections` | `?status=` | 200 `Connection[]`（自分が関係するもの） | |
| `POST /connections` | `{ recipientId }` | 201 `Connection` | 400, 404, 409 |
| `PATCH /connections/:id` | `{ action: 'accept'\|'reject'\|'remove' }` | 200 `Connection`、remove は 204 | 403, 409 |
| `GET /activities` | `?status=` | 200 `Activity[]`（ゲーム用を含まない） | |
| `POST /activities` | `{ title, description, capacity, durationMinutes, tags }` | 201 `Activity` | 400 |
| `GET /activities/:id` | ― | 200 `Activity` | 404 |
| `PATCH /activities/:id` | `{ status }` | 200 `Activity` | 403, 409 |
| `POST /activities/:id/invitations` | `{ userIds }` | 200 `Activity` | 403, 409 |
| `PUT /activities/:id/participation` | `{ joined }` | 200 `Activity` | 409 |
| `GET /activities/:id/posts` | ― | 200 `Post[]`（古い順） | 403 |
| `POST /activities/:id/posts` | `{ kind, content }` | 201 `Post` | 403, 409 |
| `POST /recommendations/activities` | `{ userIds }`（1〜5人） | 200 `{ source: 'ai'\|'rule', suggestions: Suggestion[] }` | 400, 429 |
| `GET /games` | ― | 200 `Game[]` | |
| `POST /games` | `{ type, prompt, capacity }` | 201 `Game` | 400 |
| `GET /games/:id` | ― | 200 `Game` | 404 |
| `POST /games/:id/actions` | `{ action: 'join'\|'start'\|'submit'\|'finish', content?, version }` | 200 `Game` | 403, 409 |
| `GET /notifications` | ― | 200 `Notification[]`（新しい順、50件） | |
| `PATCH /notifications/:id` | `{ read: true }` | 200 `Notification` | 404 |

## ゲームのルール（提案）

`join` は待機中のみ。`start`・`finish` は作成者のみ、開始は2人以上。順番は参加順。画面は3秒ごとにポーリングする。

| type | 進行 | 進行中に返す `turns` | 終了 |
| --- | --- | --- | --- |
| meeting（時間差チーム会議） | 各自1回投稿、制限5分 | 自分の投稿のみ | 全員投稿、期限後の最初の取得、または `finish` |
| telephone（伝言ゲーム） | 順番に1回 | 手番の人にだけ直前の1件 | 全員投稿 |
| relay（共同制作バトン） | 順番に1回 | これまでの全件 | 全員投稿 |
