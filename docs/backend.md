# バックエンド仕様書

状態: 草案。技術の決定は [decisions/decided.md](decisions/decided.md)。

## 技術構成

FastAPI / Pydantic v2 / SQLAlchemy 2 / Alembic / PostgreSQL / pytest / uv。`apps/api` は土台（`/api/health`, `/api`）のみ実装済み。下は今後の構成。

```text
apps/api/
  app/
    main.py        アプリ生成・ルーター登録・エラー処理
    config.py      環境変数
    deps.py        DB接続・認証ユーザー・所属団体
    routers/       入力検証と応答
    services/      業務ルール・状態遷移
    models/        SQLAlchemy
    schemas/       Pydantic
  migrations/      Alembic
  tests/
```

## 認証（D2）

Supabase Auth連携の共通処理は `Authorization: Bearer <access_token>` を受け取り、Supabase Authのユーザー取得APIでアクセストークンを検証する。API実行環境に `SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` を設定する。認証サービスの障害は未認証と区別して503を返す。利用者・所属を返すルートに組み込む際に、公開APIの認証契約も更新する。

以下は従来のセッションCookie設計。

1. 画面の Google ログインで ID トークンを受け取り、`POST /auth/google` に送る。
2. サーバーが署名・`aud`・`iss`・期限を検証し、利用者を `google_sub` で特定する。
3. ランダムなセッショントークンを発行し、DBにはハッシュだけを保存する。
4. Cookie は `HttpOnly`, `Secure`（本番）, `SameSite=Lax`, 有効期限7日。
5. 更新系リクエストは `Origin` を確認する。

画面と API は同一オリジンにして、CORS は許可しない。

## 認可

- 認証と所属確認は `deps.py` の共通処理で行う
- すべてのクエリを所属団体で絞る。他団体のIDは 404
- 非公開情報は API から返さない

## 環境変数

| 名前 | 用途 |
| --- | --- |
| `DATABASE_URL` | DB接続 |
| `GOOGLE_CLIENT_ID` | ID トークン検証 |
| `APP_ORIGIN` | Origin 確認 |
| `AI_API_KEY` | AI（選定後） |

値はコミットせず、`.env.example` に名前だけ置く。

## DB接続とマイグレーション

開発用SupabaseのPostgreSQL接続URLを、APIを実行する環境の `DATABASE_URL` に設定する。Supabaseで指定されたSSLオプションも含める。ローカルのCompose APIには開発用PostgreSQLのURLが設定される。

リポジトリ直下で次を実行する。

```powershell
uv run --directory apps/api python -m app.db
uv run --directory apps/api alembic upgrade head
uv run --directory apps/api alembic current
```

初期リビジョンはマイグレーション履歴の開始点。アプリ用テーブルは各機能の仕様を確定した後、Alembicのリビジョンとして追加する。

`0005_protect_api_tables` は利用者、所属、招待コードの試行記録、投稿とタグのテーブルに行レベルセキュリティを有効にする。ブラウザーのSupabaseクライアントは認証を担当し、投稿データの操作はFastAPIを通す。現行構成では、FastAPIのDB接続にマイグレーションを適用したテーブル所有ロールを使用し、APIが団体ごとの認可を行う。

### PostgreSQL統合テスト

ローカルのテスト専用DBへ接続する `DATABASE_URL` を設定し、次をリポジトリ直下で実行する。テストは架空の利用者と投稿を作成し、終了時に削除する。

```powershell
uv run --locked --directory apps/api alembic upgrade head
$env:TEST_DATABASE_URL = $env:DATABASE_URL
uv run --locked --directory apps/api pytest
Remove-Item Env:TEST_DATABASE_URL
```

`TEST_DATABASE_URL` を設定しない場合、DBを利用するテストはスキップされる。

## 制限・エラー・ログ（提案）

- レート制限: ログイン・招待コード 10回/分、AI提案 5回/分
- AI のタイムアウト 10秒。失敗時はルールベースの候補を返す
- トークン、招待コード、プロフィール本文はログに出さない
- バッチ・非同期ジョブは使わない
