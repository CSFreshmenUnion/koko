# API仕様書

状態: 草案。実装後は FastAPI の OpenAPI（`/api/v1/openapi.json`）を正とし、この文書と差が出たら同じPRで直す。

## F12 バックエンド契約（2026-12-18）

ユーザーが [F12の確定仕様](features/F12-account-social-management.md) を明示承認。以下を `feat/backend-social-management` で追加。mainへのマージ・Supabase適用・フロント結合は別工程。

| API | 入出力・権限 |
| --- | --- |
| `GET /api/v1/members/{memberId}/posts` | `kind=posts`（既定、元投稿）/`replies`、cursor、limit。`PostPage`。同団体で公開プロフィールのみ、本人は自身の非公開プロフィールも取得可。新しい順 |
| `GET /api/v1/me/likes` | 本人のいいねした元投稿/返信のみ。いいね日時・投稿ID降順の `PostPage`。他人を指定するパラメーターはない |
| `GET /api/v1/members/{memberId}/follow` | `{ following: boolean }`。認証利用者から対象への状態 |
| `PUT /api/v1/members/{memberId}/follow` | 本文なし。フォロー追加し `{ following: true }`。同団体の公開・有効メンバーのみ、自己フォロー400、重複時も200 |
| `DELETE /api/v1/members/{memberId}/follow` | 本文なし。解除し `{ following: false }`。関係がなくても200。対象が非公開/退会済みでも同団体の所属行があれば解除可 |
| `GET /api/v1/members/{memberId}/following` | `{ items: MemberSummary[], nextCursor: UUID or null }`。公開・有効メンバーのみ。フォロー日時・対象ID降順 |
| `GET /api/v1/members/{memberId}/followers` | 同形式。フォロー日時・フォロワーID降順 |
| `PATCH /api/v1/posts/{postId}` | `{ body?, title?, tags? }`。本人のみ、編集後Postを返す。タイトルは元投稿のみ、nullで削除。本文/タグnull・空オブジェクト・未知キーは400 |
| `DELETE /api/v1/posts/{postId}` | 本人のみ、204。削除済みの再削除も204。物理削除せず、本文・タイトル・タグ・当該投稿へのいいねを消し、会話の参照と他人の返信を保持 |

全APIはBearer認証と有効な所属が必須。未認証401、未所属403、別人の編集/削除403 `FORBIDDEN`、他団体/非公開メンバー/不明対象404。一覧は既定20・最大100、カーソルUUID方式。フォロー一覧の閲覧対象プロフィールは同団体で公開、または本人自身。候補者は公開のみ。

投稿応答には `updatedAt`（未編集はnull、以後の編集/削除日時）と `isDeleted` を追加。作成日時/ID/会話構造/著者/所属は編集しない。履歴保存は行わず、同時編集は行ロックで直列化して後の更新を採用する。

削除済みPostは直接取得/会話一覧で `body: ""`、`title: null`、`tags: []`、いいね0、`isDeleted: true` として返す。通常/プロフィール/いいね一覧と関連候補からは除外。削除済みへの編集・いいね・直接の新規返信は404、関連候補は空配列。削除済みの元投稿でも会話一覧は取得可能で、返信への返信の参照を保つ。返信数は削除されていない返信だけを数える。

投稿/プロフィール一覧は削除済みのカーソル位置からも継続する。関係が解除/削除されたいいね・フォローのカーソルは400で先頭から再取得する。他団体の投稿カーソルは404。一覧のカーソルを別利用者/別種別に流用した場合は400。

フロントは削除済み表示を実装し、空本文を取得失敗と扱わない。削除/編集後は詳細・返信数・関連・いいね一覧を再取得する。通知・フォロー中フィード・画像アップロード・認証変更・退会は対象外。

## 共通

- ベースパス `/api/v1`。`GET /api/health` と `GET /api` は実装済み
- JSON、キーは camelCase。IDは UUID 文字列。日時は ISO 8601 UTC
- 実装済みの `GET /me` は Supabase Auth の `Authorization: Bearer <access_token>` で認証する。初回アクセスで利用者を作成し、未所属なら `organization: null` を返す。プロフィールの初期表示名は「メンバー」。未認証は401、認証サービスの障害は503。
- 下記の未実装エンドポイントにあるセッションCookie方式の記述は、既存案として残している。
- 所属前に使えるのは `/auth/*`, `GET /me`, `POST /organizations/join`
- 従来のメンバー検索はページネーションなし（100人規模）。共有フィールド、プロフィール別投稿、いいね/フォロー一覧はカーソル方式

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
| `POST /api/v1/posts` | `{ title?, body, tags?, replyToId? }` を受け取り、作成した投稿を201で返す。返信の起点はサーバーが決定する |
| `GET /api/v1/posts` | 元投稿を新しい順に返す。`?q=&tag=&cursor=&limit=` |
| `GET /api/v1/posts/{postId}` | 投稿または返信の詳細を返す |
| `GET /api/v1/posts/{postId}/replies` | 元投稿に属する返信を古い順に返す。`?cursor=&limit=` |
| `GET /api/v1/posts/{postId}/related` | 同じ団体の関連投稿と返信を理由付きで返す。`?limit=`（1〜3、既定3） |
| `PUT /api/v1/posts/{postId}/like` | いいねを付け、`{ likeCount, likedByMe }` を返す |
| `DELETE /api/v1/posts/{postId}/like` | いいねを取り消し、`{ likeCount, likedByMe }` を返す |

#### 投稿の入力

上限値は担当者の暫定採用で、チーム確認待ち（[未決事項](decisions/open-questions.md)）。

| 項目 | 条件 |
| --- | --- |
| `title` | 任意。前後の空白を除き1〜100字。返信に指定すると400 |
| `body` | 必須。前後の空白を除き1〜1000字 |
| `tags` | 任意。正規化と重複除去の後に最大3件、各1〜30字 |
| `replyToId` | 任意。直接の返信先。同じ団体にない場合は404 |

タグは NFKC で全角・半角をそろえ、前後の空白を除く。大文字小文字だけが違うタグは重複とし、先に入力された表記を残す。字数は正規化後に数える。条件に合わない入力、未定義の項目、NUL文字など保存できない文字を含む入力は400 `VALIDATION_ERROR`。

```json
{
  "title": "写真整理のコツ",
  "body": "旅行の写真を月ごとに分けてみた。",
  "tags": ["写真", "Python"]
}
```

返信では、直接の返信先を `replyToId` に指定する。

```json
{
  "body": "写真はどうやって整理した？",
  "replyToId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "tags": ["写真"]
}
```

#### 投稿の応答

作成・一覧・詳細・返信・関連候補は同じ形式の投稿を返す。以下は上の返信を作成したときの例（201）。

```json
{
  "id": "0bfaf7a4-99c7-4d3b-9ab0-30dcbd834f51",
  "title": null,
  "body": "写真はどうやって整理した？",
  "author": {
    "id": "e1cf1100-ca85-4b47-abc7-3c54eb81a65e",
    "displayName": "テストメンバー",
    "avatarUrl": null
  },
  "createdAt": "2026-12-15T12:00:00Z",
  "updatedAt": null,
  "isDeleted": false,
  "replyToId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "rootPostId": "88e3b27d-7058-4632-b744-b7e7bf34b0db",
  "tags": ["写真"],
  "replyCount": 0,
  "likeCount": 0,
  "likedByMe": false
}
```

- `title`: 未指定の元投稿と返信では `null`。
- `replyToId` / `rootPostId`: 元投稿ではどちらも `null`。返信では直接の返信先と会話の起点。返信一覧は `rootPostId` で取得する。
- `replyCount`: 元投稿は会話全体の未削除の返信数、返信は直接の未削除の返信数。
- `updatedAt` / `isDeleted`: 編集/削除日時と削除済み表示。削除済みでも返信先/元投稿のIDは維持する。
- `likedByMe`: 閲覧者本人がいいねしているか。

#### 一覧と検索

一覧は `{ items, nextCursor }` を返す。続きは `cursor` に `nextCursor` を渡して取得し、`null` なら終わり。`limit` は既定20件、最大100件。検索の続きには同じ `q` と `tag` を渡す。

| 条件 | 動作 |
| --- | --- |
| `q` | `title` または `body` の部分一致。大文字小文字を区別しない。前後の空白を除き1〜50字。`%` `_` `\` は通常の文字として扱う |
| `tag` | タグ全体の一致。投稿時と同じ正規化をし、大文字小文字を区別しない。正規化後1〜30字 |

両方を指定すると両方に一致する投稿を返す。対象は元投稿のみで、返信は含まない。該当なしは空の `items`。例: `GET /api/v1/posts?q=整理&tag=python&limit=20`

#### 関連候補

共通タグの有無を、大文字小文字を区別せずに判定する。対象の投稿自身と閲覧者本人の投稿を除き、共通タグが多い順、同数なら新しい順、同時刻ならIDの降順で最大3件を返す。該当なしは空配列。タグがない投稿と本文だけの類似性は判定対象外。

各要素の `post` は上記の投稿形式。`reason.commonTags` は判定元の投稿側の表記で、小文字にそろえた順に並ぶ。以下は `post` の中身を省略した例。

```json
[
  {
    "post": { "id": "0bfaf7a4-99c7-4d3b-9ab0-30dcbd834f51" },
    "reason": { "commonTags": ["Python", "写真"] }
  }
]
```

#### いいね

元投稿と返信のどちらにも付けられる。入力本文はない。`PUT` と `DELETE` は繰り返しても結果が変わらず、200で更新後の状態を返す。他団体の投稿と存在しない投稿は404。

```json
{ "likeCount": 3, "likedByMe": true }
```

エラーの型と応答例はOpenAPIにも記載している。

```ts
type TagKind = 'hobby' | 'interest' | 'skill' | 'learning';
type Tag = { name: string; kind: TagKind; visibility: 'org' | 'private' };
type UserSummary = { id: string; displayName: string; avatarUrl: string | null };
type MemberSummary = { id: string; displayName: string; avatarUrl: string | null; tags: Tag[] };
type Connection = { id: string; requesterId: string; recipientId: string; status: 'pending' | 'accepted' | 'rejected'; other: MemberSummary };
type Member = MemberSummary & { bio: string }; // connection は F03 の実装時に追加
type Me = { id: string; displayName: string; avatarUrl: string | null; bio: string; tags: Tag[]; visibility: 'org' | 'private';
  organization: { id: string; name: string } | null; profileCompleted: boolean };
type ActivityStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';
type Activity = { id: string; creator: UserSummary; title: string; description: string; capacity: number;
  durationMinutes: number; tags: string[]; status: ActivityStatus; startedAt: string | null;
  members: { user: UserSummary; status: 'invited' | 'joined' | 'declined' }[] };
type ActivityPost = { id: string; author: UserSummary; kind: 'result' | 'question' | 'impression'; content: string; createdAt: string };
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

実装済み: `/me`、`/organizations/join`、`/tags`、`/members`、`/recommendations/members`、`/activities`（成果投稿を含む）と、上記の共有フィールド。いずれも Bearer トークンで認証し、`GET /me` と `POST /organizations/join` 以外は団体所属が必要（未所属は403 `NOT_MEMBER`）。`/auth/*`、`/graph`、`/connections`、`/recommendations/activities`、`/games`、`/notifications` は未実装の草案。

| API | 入力 | 成功 | 主なエラー |
| --- | --- | --- | --- |
| `POST /auth/google` | `{ credential }` | 200 `Me` + Cookie | 401, 429 |
| `POST /auth/logout` | ― | 204 | |
| `GET /me` | ― | 200 `Me` | 401 |
| `PATCH /me` | `{ displayName?, bio?, tags?: { name, kind, visibility? }[], visibility? }`。1項目以上。`tags` は全置換で最大30件 | 200 `Me` | 400, 403 |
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
| `POST /activities` | `{ title, description, capacity, durationMinutes, tags? }`。50字、1000字、2〜100人、5〜15分、タグ3件（各20字）まで | 201 `Activity` | 400 |
| `GET /activities/:id` | ― | 200 `Activity` | 404 |
| `PATCH /activities/:id` | `{ status }` | 200 `Activity` | 403 `FORBIDDEN`, 404, 409 `INVALID_STATE` |
| `POST /activities/:id/invitations` | `{ userIds }`（1〜100件） | 200 `Activity` | 403 `FORBIDDEN`, 404, 409 `INVALID_STATE` |
| `PUT /activities/:id/participation` | `{ joined }` | 200 `Activity` | 404, 409 `ACTIVITY_FULL` / `INVALID_STATE` |
| `GET /activities/:id/posts` | ― | 200 `ActivityPost[]`（古い順） | 403 `NOT_PARTICIPANT`, 404 |
| `POST /activities/:id/posts` | `{ kind, content }`（2000字まで） | 201 `ActivityPost` | 403 `NOT_PARTICIPANT`, 404, 409 `INVALID_STATE` |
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
