# バックエンド仕様

統合基準：main `430d673`。F15/0014の適用記録とF16のランキングAPIを含む。テスト件数は実行時点別に [tests.md](tests.md) で管理し、最新main全体の再検証済みとは扱わない。実OAuth・実認証複数人の手動通しと公開保留は別。[現在地](status.md)を参照。

複数団体・全体/団体プロフィール（F13）および団体作成・招待コード再発行・管理者権限（F14）は `main` 反映済み・クラウド `0014` 適用記録あり。団体認可はURLのorganization_idとactive所属で毎回確認する。単一所属のscalar前提は除去済み。

## 監査で見つかった改善候補（2026-12-18）

[監査・Issue投稿案](backend-audit.md)の14件のうち、非OAuth・非デプロイ系のP1運用信頼性タスク（#88 DB障害JSON化、#89 readiness、#93 SQL・ロックタイムアウト、#94 テストDB誤接続/skip防止、および関連する #96 リクエストID追跡ログ）と、P2のうち3件（#95 リモートDB TLS検証、#97 100人規模SQL計測、#98 Auth遅延/障害耐性試験）を実装・計測済み。一覧ページング（#90〜#92 / A03〜A05）やOAuth/実環境検証（#99〜#101 / A12〜A14）は引き続き範囲合意・環境確認の上で対応する。

更新: 2026-12-19。現在地は [status.md](status.md)、契約は [api.md](api.md)、実テーブルはAlembicを参照する。

## 構成

Python 3.12、FastAPI、Pydantic v2、SQLAlchemy 2、psycopg3、Alembic、Pillow（`>=12,<13`）、pytest、uv。独自Cookieセッションは作らずSupabase AuthのBearerトークンを検証する。

| モジュール | mainでの責務 |
| --- | --- |
| auth.py | Supabase /auth/v1/userで認証。匿名/無効トークン401、設定/サービス障害503 |
| access.py/db.py | 接続・トランザクション・有効所属・`SET LOCAL` SQL/ロックタイムアウト（既定10s/3s）・readiness（`--check-schema`）およびリモートTLS検証（`--check-tls`・`DB_REQUIRE_TLS_REMOTE`）。成功レスポンス前にcommit |
| me.py/invitations.py/account.py | 初回利用者・全体/団体プロフィール・招待参加（レート制限・初期コピー）・団体作成（`POST /account/organizations`） |
| organization_admin.py | 団体作成者・指定管理者向けの管理最小一覧・招待コード再発行・管理者権限更新（団体行→所属行の決定的ロック順、非公開情報非露出） |
| organization_identity.py / organization_settings.py | F15 団体名・紹介・非公開アイコン（PNG/JPEG/WebP 2MiB検証、EXIF反映・256px PNG縮小・メタデータ除去、処理後権限再確認、Bearer必須返却） |
| posts.py/likes.py | 元投稿/返信、会話、タグ、関連候補、検索、いいね追加/解除 |
| matching.py | 外部AIなしのローカル5シグナル関連度スコアとコミュニティ自動クラスタリング（PR #105） |
| members.py/tags.py | 公開プロフィール・タグ、検索、理由付きルール推薦 |
| activities.py/activity_posts.py | 活動作成/招待/参加/状態/成果投稿 |
| main.py/api_errors.py | ルーター、`GET /api/health`・`GET /api/ready`、`X-Request-ID`追跡ログ、DB/想定外例外を含む共通JSONエラー（503 `DATABASE_UNAVAILABLE`/`SCHEMA_NOT_READY`・500 `INTERNAL_ERROR`・422→400変換） |

## F12のmain反映

9ebd4f1のsocial.py、posts.py/likes.py、0010はmain cc640b1へ反映済み。クラウドDBも0014まで移行した記録あり。認証・クラウドCompose・管理CLIはPR #79でmain反映済み。仕様は[F12](features/F12-account-social-management.md)。

## 接続とセキュリティ

- 現在の設定対象はGoogle・メール・Discord・GitHub・Slack。Apple/Azureは保留、X/Spotifyは削除。Supabase Bearerの共通検証を利用し、外部IDやmetadataで本人/所属を決めない。設定とフロントへ渡す契約は[auth-providers.md](auth-providers.md)。API受入確認と各社OAuthの実設定完了は別。
- 管理用のapp.auth_setupは認証設定の確認/準備済みproviderの有効化/既存を保持した戻り先追加を行う。既定は読み取り専用、反映は--apply時のみ。DB操作機能を持たず、認証トークン/各社secretは出力しない。
- クラウドDBへの集約方針と切り替えは[cloud-database.md](cloud-database.md)。Dockerではcompose.supabase.yamlを併用し、標準ComposeのローカルDB固定接続を上書きする。
- DATABASE_URLにはAPI用のDB所有ロール/BYPASSRLS権限を持つロールを使う。全アプリテーブルでRLS有効、公開クライアントから直接使うポリシーはない。
- SUPABASE_URL / SUPABASE_PUBLISHABLE_KEYで認証を検証。SUPABASE_LOCAL_EMAIL_AUTH=trueの時だけ指定ローカルHTTPを許可。検証/本番はHTTPS。
- 認証と所属は全非公開APIで検証。同団体の別人が本人専用更新をする場合403、他団体の個別対象は404。
- APIリクエストごとのDBトランザクションではトランザクションプーラー（PgBouncer等）互換の `SET LOCAL statement_timeout`（`DB_STATEMENT_TIMEOUT_MS`、既定10000ms）と `SET LOCAL lock_timeout`（`DB_LOCK_TIMEOUT_MS`、既定3000ms）を適用し、プール返却時の設定残留を防止する。接続/プール待機は `DB_CONNECT_TIMEOUT_SECONDS` / `DB_POOL_TIMEOUT_SECONDS`（既定各5秒）で制御する。
- 全リクエストに安全な `X-Request-ID`（64文字以内の `A-Za-z0-9._-`、不正文字時は再採番）を応答ヘッダ・JSON構造化ログ（`karno.request`、メソッド・ルート・状態コード・処理時間・エラーコードのみ、トークン/本文/DB URL非出力）へ紐付ける。
- リモートDBのTLS検証（#95）：`DB_REQUIRE_TLS_REMOTE=1` 指定時はローカル専用ホスト以外で `sslmode=require`/`verify-ca`/`verify-full` を要求し、禁止設定を秘密値・ホスト名非出力で拒否する。CLI確認は `python -m app.db --check-schema --check-tls`。
- 100人規模SQL性能計測（#97）とAuth並列遅延/障害耐性（#98）の結果は [benchmarks.md](benchmarks.md) に記録。
- 実値は.env/サービスの秘密設定へ置き、文書・Issue・コミットに残さない。

## PostgreSQL統合テスト

```powershell
$env:DATABASE_URL = '<専用テストDBの接続文字列>'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
uv run --frozen --directory apps/api alembic upgrade head
uv run --frozen --directory apps/api pytest
Remove-Item Env:TEST_DATABASE_URL
```

`TEST_DATABASE_URL` なしではDBテストがskipするが、CIでは `REQUIRE_DB_TESTS=1` を有効化し未実行・無言skip時に即失敗させる。また `apps/api/tests/db_guard.py` により `*.supabase.co` / `*.supabase.com` は常に拒否し、ローカル専用ホスト（`localhost` / `127.0.0.1` / `::1` / `db`）以外へのテスト実行も明示指定なしでは接続前に遮断する。テストのfixtureは架空データを作成/削除するため、実利用者のいるDBを指定しない。mainは183件、F12コード9ebd4f1は223件、PR #105は268件という対象の違いを記録する。マイグレーションを自動で本番へ適用しない。
