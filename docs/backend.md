# バックエンド仕様書

## 追加作業（2026-12-18）

同日更新: ユーザーがF12バックエンド仕様を承認。BE1/BE2/BE3を本ブランチに実装し、テスト専用PostgreSQLで検証した。`app/social.py` と `0010_social_management` を追加、`app/posts.py` と `likes.py` は編集/削除後の会話と反応の整合を維持する。以下の追加前の記述のうち未決事項は [F12確定仕様](features/F12-account-social-management.md) で更新する。実Supabase・FE結合は未実施。

[F12](features/F12-account-social-management.md) のBE1（プロフィール別投稿・いいね一覧）、BE2（フォロー）、BE3（投稿編集/削除）を追加計画に含める。プロフィール取得/編集・返信・いいね追加解除の既存APIは再利用する。未決の一覧意味・公開範囲・フォロー方式・削除時の会話保持を確定し、OpenAPI/DB/受入テストを同期してから該当部分を実装する。FE/BEのIssue番号は [要約書](issues-summary.md) を参照。

状態: 草案。技術の決定は [decisions/decided.md](decisions/decided.md)。

## 技術構成

FastAPI / Pydantic v2 / SQLAlchemy 2 / Alembic / PostgreSQL / pytest / uv。現在の作業ブランチでは、ヘルスチェック、Supabase Authのトークン検証、利用者・所属の取得、招待コードによる参加、共有フィールドの投稿・返信・関連候補を実装済み。APIの入出力は [API仕様書](api.md) を参照。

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

## 実装済みの認証・団体参加

FastAPIは `Authorization: Bearer <access_token>` を受け取り、Supabase Authのユーザー取得APIで検証する。API実行環境に `SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` を設定する。未認証は401、認証サービスの障害は503を返す。

`GET /api/v1/me` は初回アクセスでアプリ内の利用者を作成し、有効な所属がある場合は団体情報を返す。`POST /api/v1/organizations/join` は登録済みの招待コードで所属を作成し、試行を利用者ごとに毎分10回までに制限する。サーバー側の [運用コマンド](seed-data.md) で招待コードを生成・登録できる。検証用Supabase環境での疎通確認と発行担当の確定が残っている。

## 従来のセッションCookie設計（参考）

1. 画面の Google ログインで ID トークンを受け取り、`POST /auth/google` に送る。
2. サーバーが署名・`aud`・`iss`・期限を検証し、利用者を `google_sub` で特定する。
3. ランダムなセッショントークンを発行し、DBにはハッシュだけを保存する。
4. Cookie は `HttpOnly`, `Secure`（本番）, `SameSite=Lax`, 有効期限7日。
5. 更新系リクエストは `Origin` を確認する。

画面と API は同一オリジンにして、CORS は許可しない。

## 認可

- 現在の認証処理は `app/auth.py`、共有フィールドの所属確認は `app/posts.py` にある
- すべてのクエリを所属団体で絞る。他団体のIDは 404
- 非公開情報は API から返さない

## 環境変数

| 名前 | 用途 |
| --- | --- |
| `DATABASE_URL` | DB接続 |
| `SUPABASE_URL` | SupabaseプロジェクトのURL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase Authのユーザー取得に使う公開キー |
| `SUPABASE_LOCAL_EMAIL_AUTH` | ローカル開発でメール認証を試す場合に `true`。FastAPIはこの設定時に限り、ローカルSupabaseへHTTPで接続できる |
| `SUPABASE_BROWSER_URL` | Composeでブラウザー用のSupabase URLをAPI用と分けるときに設定する |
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
