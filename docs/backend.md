# バックエンド仕様

## 監査で見つかった改善候補（2026-12-18）

[監査・Issue投稿案](backend-audit.md)に14件を整理。DB障害のtext/plain 500は障害注入で再現。readiness、待機期限、テストDB保護、一覧ページング等は改善提案であり、現行API契約は変更していない。OAuth・複数ユーザー・公開環境の確認を実装完了と区別する。

更新: 2026-12-18。現在地は [status.md](status.md)、契約は [api.md](api.md)、実テーブルはAlembicを参照する。

## 構成

Python 3.12、FastAPI、Pydantic v2、SQLAlchemy 2、psycopg3、Alembic、pytest、uv。独自Cookieセッションは作らずSupabase AuthのBearerトークンを検証する。

| モジュール | mainでの責務 |
| --- | --- |
| auth.py | Supabase /auth/v1/userで認証。匿名/無効トークン401、設定/サービス障害503 |
| access.py/db.py | 接続・トランザクション・有効所属。成功レスポンス前にcommit |
| me.py/invitations.py | 初回利用者、プロフィール、招待参加、招待発行/再発行CLI |
| posts.py/likes.py | 元投稿/返信、会話、タグ、関連候補、検索、いいね追加/解除 |
| matching.py | 外部AIなしのローカル5シグナル関連度スコアとコミュニティ自動クラスタリング（PR #105） |
| members.py/tags.py | 公開プロフィール・タグ、検索、理由付きルール推薦 |
| activities.py/activity_posts.py | 活動作成/招待/参加/状態/成果投稿 |
| main.py/api_errors.py | ルーターと共通エラー。422を400へ変換 |

## F12のmain反映

9ebd4f1のsocial.py、posts.py/likes.py、0010はmain cc640b1へ反映済み。クラウドDBも0010。認証・クラウドCompose・管理CLIはPR #79でmain反映済み。仕様は[F12](features/F12-account-social-management.md)。

## 接続とセキュリティ

- 現在の設定対象はGoogle・メール・Discord・GitHub・Slack。Apple/Azureは保留、X/Spotifyは削除。Supabase Bearerの共通検証を利用し、外部IDやmetadataで本人/所属を決めない。設定とフロントへ渡す契約は[auth-providers.md](auth-providers.md)。API受入確認と各社OAuthの実設定完了は別。
- 管理用のapp.auth_setupは認証設定の確認/準備済みproviderの有効化/既存を保持した戻り先追加を行う。既定は読み取り専用、反映は--apply時のみ。DB操作機能を持たず、認証トークン/各社secretは出力しない。
- クラウドDBへの集約方針と切り替えは[cloud-database.md](cloud-database.md)。Dockerではcompose.supabase.yamlを併用し、標準ComposeのローカルDB固定接続を上書きする。
- DATABASE_URLにはAPI用のDB所有ロール/BYPASSRLS権限を持つロールを使う。全アプリテーブルでRLS有効、公開クライアントから直接使うポリシーはない。
- SUPABASE_URL / SUPABASE_PUBLISHABLE_KEYで認証を検証。SUPABASE_LOCAL_EMAIL_AUTH=trueの時だけ指定ローカルHTTPを許可。検証/本番はHTTPS。
- 認証と所属は全非公開APIで検証。同団体の別人が本人専用更新をする場合403、他団体の個別対象は404。
- 実値は.env/サービスの秘密設定へ置き、文書・Issue・コミットに残さない。

## PostgreSQL統合テスト

```powershell
$env:DATABASE_URL = '<専用テストDBの接続文字列>'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
uv run --frozen --directory apps/api alembic upgrade head
uv run --frozen --directory apps/api pytest
Remove-Item Env:TEST_DATABASE_URL
```

TEST_DATABASE_URLなしではDBテストがskipする。テストのfixtureは架空データを作成/削除するため、実利用者のいるDBを指定しない。mainは183件、F12コード9ebd4f1は223件という対象の違いを記録する。マイグレーションを自動で本番へ適用しない。
