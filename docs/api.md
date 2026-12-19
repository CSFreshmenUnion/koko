# API契約

統合基準（2026-12-19）：main 76c1ad4、クラウド0013。FE/BE接続と自動受入（API350/Web90/E2E42件）は完了。実OAuth・実認証複数人の手動通しと公開保留は別。[現在地](status.md)を参照。

F13（複数団体）および F14（団体作成・コード再発行・管理者操作）は `main` 反映・クラウド `0013` 適用・稼働中サービス再起動まで完了（[F13仕様](features/F13-multi-organization.md)、[F14仕様](features/F14-organization-administration.md)）。旧団体APIは1所属だけ互換、複数所属は409 `ORGANIZATION_REQUIRED`、GET `/me` の未所属200は維持。

更新: 2026-12-19。ベースパス `/api/v1`。実装の正は対象コードで生成するOpenAPI `/api/v1/openapi.json`、Swagger UIは `/api/docs`。[現在地](status.md) を先に確認する。

## 共通

Supabase Bearer認証、JSON/camelCase、UUID、UTCのISO 8601。GET /meと招待参加を除く非公開APIは有効所属が必要。認証401、所属なし403、他団体の個別対象404、入力400。FastAPIの422は400 `VALIDATION_ERROR` に変換し、OpenAPI仕様上も全 `/api/v1/*` エンドポイントで `HTTPBearer` と `ErrorResponse`（422非露出）を統一する。リクエスト入力モデルは未知キーを禁止（`extra="forbid"`）し、APIを通してDB所有ロールでアクセスし、公開クライアントへDBを開放しない。

エラー形式は `{ "error": { "code": "NOT_FOUND", "message": "…" } }`。画面分岐はcodeで行う。招待無効404 INVALID_INVITE_CODE、参加済み409 ALREADY_JOINED、試行制限429 RATE_LIMITED/Retry-After、認証サービス障害503 AUTH_UNAVAILABLE、DB接続・タイムアウト・設定障害503 DATABASE_UNAVAILABLE、スキーマ未適用/不整合503 SCHEMA_NOT_READY、想定外サーバー障害500 INTERNAL_ERROR。別人のF12更新403はFORBIDDEN。全応答ヘッダに安全な範囲の `X-Request-ID`（英数字・`._-`・最大64文字、不正値時は新規採番）を付与し、`/api/v1/*` には `Cache-Control: private, no-store` と `X-Content-Type-Options: nosniff` も付与する。

## 運用エンドポイント（`/api` 直下）

| API | 内容 |
| --- | --- |
| GET /api/health | プロセス生存確認（liveness）。DB非依存で常に200 |
| GET /api/ready | DB疎通（`SELECT 1`）と Alembic head 一致確認（readiness）。正常時200、DB障害503 `DATABASE_UNAVAILABLE`、スキーマ未移行・不一致503 `SCHEMA_NOT_READY`。接続文字列や秘密値は返さない |

## mainにあるAPI

| API | 内容 |
| --- | --- |
| GET /me | 初回ユーザー作成、所属/null、プロフィール、本人の非公開タグも取得 |
| PATCH /me | displayName/bio/tags/visibilityの指定項目。tagsは全置換。空更新/null/未知キー400 |
| POST /organizations/join | inviteCode。前後空白除去・大小文字を区別せずハッシュ照合。毎分10回 |
| GET /tags | 有効・公開メンバーの公開タグ名 |
| GET /members?q=&tag= | 名前/公開タグ検索、表示名順。本人以外の非公開プロフィールは出さない |
| GET /members/{id} | 同団体の公開プロフィール。本人は自分の非公開プロフィールも可。ただし応答タグは公開分のみ |
| GET /recommendations/members | 公開タグによるルール推薦、最大5件、理由付き。本人除外 |
| GET /activity-ranking?period=day\|month\|year | 団体内の活動があるメンバー全員を順位付け。JSTの暦日/当月/当年で投稿・返信・受け取りいいねを集計 |
| POST /posts | title?/body/tags?/replyToId?。著者/所属はサーバーで決定、201 |
| GET /posts?q=&tag=&cursor=&limit= | 元投稿。新しい順、既定20/最大100、PostPage。qはタイトル/本文/タグのNFKC正規化後部分一致 |
| GET /posts/{id} | 元投稿または返信のPost |
| GET /posts/{rootId}/replies?cursor=&limit= | 元投稿の会話全体、古い順。返信IDをrootとして渡すと404 |
| GET /posts/{id}/related?limit= | 5シグナル（共通タグ・タグ×本文・IDFキーワード・関連語辞書・プロフィール/鮮度）の関連度スコア（0〜100）で別スレッドの元投稿/返信から最大3件。最新100スレッドを候補とし、スレッド内の返信は候補枠を消費しない。`score`, `reason`（`commonTags`, `crossMatchedTags`, `matchedKeywords`, `sharedTopics`, `summary`）。判定元スレッド/閲覧者自身/他団体/削除済みを除外 |
| GET /posts/field?limit= | 団体内の元投稿を関連度35点以上で自動グルーピングし、コミュニティ一覧 `clusters`・単独投稿 `isolated`・橋渡し候補 `bridgeEdges` を返す |
| PUT/DELETE /posts/{id}/like | 追加/解除。本文なし、反復可。{ likeCount, likedByMe } |
| /activities系 | 作成/一覧/詳細、招待、参加/辞退、状態変更 |
| /activities/{id}/posts系 | 参加者の成果/質問/感想。詳細の入力/状態/権限はOpenAPIとF05/F06 |

プロフィールは表示名1〜30字、自己紹介500字、タグ最大30件/各20字、kind=hobby/interest/skill/learning、visibility=org/private。本人の編集はGET /meを元にし、公開メンバー応答だけで非公開タグを上書きしない。表示名保存でprofileCompleted=true。

投稿は本文1〜1000字、任意タイトル1〜100字（返信には不可）、任意タグ最大3件/各1〜30字。タグはNFKC/trim・大小文字で重複除去。qは前後空白除去後1〜50字で、タイトル/本文/タグのNFKC正規化後部分一致、tagは正規化完全一致。両指定はAND。ホーム画面は検索前にタグ名先頭の `#` / `＃` を除くが、APIの `tag` は正規化後のタグ名を受け取る（`C#` の末尾記号は保持）。本文/タグの入力上限は既存実装値として維持し、変更は別途合意する。

Postはid/title/body/author{id,displayName,avatarUrl}/createdAt/replyToId/rootPostId/tags/replyCount/likeCount/likedByMe。rootでは返信先/起点はnull、返信は直接の返信先とrootのIDを持つ。replyCountはrootでは会話全体、返信では直接の返信件数。

PostPageは `{ items: Post[], nextCursor: UUID or null }`。続きを同じ検索条件で取得する。関連候補は外部AIなしのローカルスコア（共通タグ一致・タグ×本文クロス一致・タイトル/本文IDFキーワード・LoGeek関連語グループ・公開プロフィールタグ・鮮度）降順→共通タグ数降順→作成日時降順→ID降順で20点以上から最大3件を返し、0件は空配列。`/posts/field` は35点以上の強い関連（平均関連度ガード付き・最大8件/島）で元投稿を自動クラスタリングし、2人以上参加のコミュニティを優先表示する。

main用の厳密なJSON例は [samples/README.md](samples/README.md)。独自Cookie認証、/connections、/graph、AI活動提案、/games、/notificationsは未実装で、動くエンドポイントとして案内しない。

## F12確定API（main反映済み）

これらのコード/0010はmain cc640b1へ反映済み。クラウド検証DBも0010適用済み。認証・環境設定のPR #79とは別。詳細な権限・並び順・受入条件は [F12](features/F12-account-social-management.md)。

| API | 契約 |
| --- | --- |
| GET /members/{id}/posts?kind=posts または replies | 元投稿が既定。未削除の本人投稿、公開プロフィール/本人の非公開のみ。作成日時・ID降順 |
| GET /me/likes | 本人がいいねした元投稿/返信、本人専用。いいね日時・投稿ID降順、PostPage |
| GET/PUT/DELETE /members/{id}/follow | 状態/追加/解除。{ following: boolean }。一方向・承認なし。自己追加400、他団体/非公開/退会済み対象404 |
| GET /members/{id}/following | { items: MemberSummary[], nextCursor }。公開・有効な対象のみ、フォロー日時・対象ID降順 |
| GET /members/{id}/followers | 同形式。公開・有効なフォロワーのみ、フォロー日時・フォロワーID降順 |
| PATCH /posts/{id} | 本人だけ。body/title/tags部分更新、titleは元投稿のみでnullはタイトル消去。空/未知キー/body・tagsのnull400 |
| DELETE /posts/{id} | 本人だけ、204。本人の反復も204。内容を消して会話参照を残す |

各一覧は既定20/最大100。追加/解除は反復可。DELETE followは非公開/退会済みでも同団体の所属行があれば解除できる。フォローの一覧閲覧先は同団体公開プロフィールか本人自身、候補者は公開のみ。通知/フィードは追加しない。

F12 PostはupdatedAt（未編集null）とisDeletedを追加。削除時はbody=""/title=null/tags=[]/いいね0。通常/プロフィール/いいね一覧と関連候補から除外し、直接取得/会話には印を残す。削除済みへの編集・いいね・直接返信は404、関連候補は空配列。会話の起点/返信先・他人の返信は保持し、返信数は未削除分だけ。

編集は会話構造/著者/所属を変更不可。投稿行ロックで編集/削除/いいね/直接返信を直列化。同時編集は後の更新を採用し、履歴は作らない。投稿カーソルは削除後も位置を保持。解除された関係のカーソルは400、他団体の投稿カーソル404。一覧の関係を変更した後は先頭から再取得する。

例は [F12用サンプル](samples/f12-pending/README.md)。本人操作のUI判定は表示名でなくMe.idとauthor.idを使い、APIも権限を必ず検証する。

## F13 API（main反映済み（PR #123））

| API | 応答 |
| --- | --- |
| GET/PATCH /account | {id,displayName,avatarUrl,bio}。本人だけ、未所属可、PATCHは名前/自己紹介のみ |
| GET /account/organizations | `{items:[{id,name,joinedAt,role,isOwner}]}`（F14拡張済み）。本人のactive所属だけ |
| POST /account/organizations/join | 201 {organization:{id,name,description,iconVersion,joinedAt,role,isOwner},profile:Me}。同団体/退会履歴409、無効404、本人単位毎分10回超429/Retry-After |
| /orgs/{organization_id}/me・posts・members等 | 既存APIの末尾・メソッド・応答を維持。全団体ルーターに明示団体パスを追加 |

UUID形式不正400、未所属の明示団体404。旧APIはactive所属が複数なら409 ORGANIZATION_REQUIRED、0件の団体限定操作403、GET /meは従来通り未所属200。旧joinは従来の単一所属互換として参加履歴があれば409。複数団体への追加は/account/organizations/joinを使う。

## F14 API（団体作成・招待コード再発行・管理者指定）

| API | 応答・権限契約 |
| --- | --- |
| GET /account/organizations | `{ items: [{ id, name, joinedAt, role, isOwner }] }`。active所属のみ |
| POST /account/organizations | 入力 `{ name (1..100字), description? (0..500字) }`（未知キー400）。作成・`created_by`設定・creatorの`admin`所属・団体プロフィール初期コピー（`profileCompleted=true`）を原子的に作成し、`201 { organization, profile, inviteCode }`。平文コードは応答直後のみ |
| GET /orgs/{organization_id}/administration | 当該団体の作成者または指定管理者（active所属）のみ。最小一覧 `{ organization, viewerRole, viewerIsOwner, canRotateInviteCode, canManageAdministrators, members: [{ id, displayName, avatarUrl, role, isOwner }] }`（非公開bio/タグ/他団体情報なし）。一般メンバー403、非所属/退会済み/他団体404 |
| POST /orgs/{organization_id}/invite-code | 作成者または指定管理者のみ。旧コードを即時無効化して再発行し、`{ organizationId, inviteCode }` を返す（一般メンバー403、非所属404） |
| PUT /orgs/{organization_id}/administrators/{member_id} | 作成者のみ（指定管理者は403）。入力 `{ isAdmin: boolean }`（未知キー400）。同団体activeメンバーを`admin`/`member`へ切替。作成者自身の降格は `409 OWNER_IMMUTABLE`、他団体・退会済み・不存在は404 |

## F15 API（団体プロフィール・アイコン設定 / `main`・クラウド `0014` 稼働済み）

詳細は [F15仕様](features/F15-organization-settings.md)。

| API | 応答・権限契約 |
| --- | --- |
| GET /account/organizations | `{ items: [{ id, name, description, iconVersion, joinedAt, role, isOwner }] }`（F15拡張）。画像本体は含めない |
| GET /orgs/{organization_id}/administration | `organization` を `{ id, name, description, iconVersion, updatedAt }` へ拡張し `canEditProfile: true` を追加 |
| GET /orgs/{organization_id}/profile | 当該団体の active メンバーへ `{ id, name, description, iconVersion, updatedAt }` を返す。非所属/他団体404 |
| PATCH /orgs/{organization_id}/profile | 作成者・指定管理者のみ。`name`（1..100字）・`description`（0..500字）の部分更新。空更新/null/未知キー400、一般メンバー403、非所属404 |
| PUT /orgs/{organization_id}/icon | 作成者・指定管理者のみ。生バイナリ送信（`Content-Type: image/png \| image/jpeg \| image/webp`）。2MiB上限・4096px/1600万画素検証・EXIF反映・最大256px PNG化・メタデータ除去して保存。`413 IMAGE_TOO_LARGE` / `400 INVALID_IMAGE` / `415 UNSUPPORTED_IMAGE_TYPE` |
| DELETE /orgs/{organization_id}/icon | 作成者・指定管理者のみ。アイコンを標準表示へ戻す（団体は削除しない） |
| GET /account/organizations/{organization_id}/icon | active 所属メンバーのみ。`image/png`、`Cache-Control: private, no-store`、`X-Content-Type-Options: nosniff`。未設定/非所属/他団体404 |

## F16 API（活動量ランキング）

`GET /api/v1/activity-ranking?period=day|month|year` と `GET /api/v1/orgs/{organization_id}/activity-ranking` を提供。選択団体の有効所属者を対象とし、DB時刻を基準としたJST期間内の未削除投稿・返信・自己いいねを除く有効な受け取りいいねを等しく1件で集計する。同点者には競技順位を付ける。公開範囲・応答項目・順序は [F16](features/F16-activity-ranking.md) と `apps/api/app/activity_ranking.py` を参照。新しいDB移行は不要。
