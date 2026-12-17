# バックエンド引継ぎ書

最終更新: 2026-12-16

## F12バックエンド追加（2026-12-18）

PR #41はマージ済み。`feat/backend-social-management` でプロフィール別投稿・本人用いいね一覧・一方向フォロー・本人の編集/削除を実装。契約は [API仕様書](api.md)、確定条件は [F12](features/F12-account-social-management.md)、DB変更は `0010_social_management`。

新しいコードを起動する前に対象DBのバックアップと接続先を確認し、`alembic upgrade head` を適用する。今回の適用は独立したテストDBのみ。Supabase/既存開発DBには未適用。RLSポリシーは新規公開せず、従来どおりAPI用のDB所有ロールで接続する。

Postに `updatedAt` / `isDeleted` が加わる。削除はID/返信関係を保持し内容を消すため、FEは削除済み表示に対応すること。`GET /posts/{root}/replies` は削除済みの元投稿でも利用可能。削除済みへの新規返信・編集・いいねは404。通知/フォロー中フィード/画像・認証変更・退会は今回対象外。

以下のPR #37時点の項目は履歴として参照する。

> 追記: 以下は PR #37 時点の内容。その後、投稿のタイトル・返信数・検索・いいね、プロフィールとメンバー検索・推薦、活動と成果投稿のAPI、マイグレーション `0006`〜`0009` を追加した。現在の内容は [API仕様書](api.md)、[DB仕様書](database.md)、[MVPの統合確認](mvp-verification.md) を参照する。

## 1. 概要・方針・スケジュール

- **目的**: FastAPI / PostgreSQL / Alembic / Supabase Auth 連携のバックエンド実装について、現状の実装範囲・ローカル環境構築手順・未コミット変更・残作業・注意点をもう1人のバックエンド担当者へ引き継ぐためのまとめ。
- **現行方針**: 広域 times 型の「共有フィールド MVP」（[F11 共有フィールド](features/F11-shared-feed.md)）を最優先とする。①個人の活動・投稿同士のつながりを優先し、②プロジェクト創出・コミュニティ作成は後段に分離している。
- **主要日程**:
  - 12/18（金）: 主要機能完成目標
  - **12/19（土）18:30**: コードフリーズ（13:30 集合、14:20〜18:30 開発）
  - 12/20（日）: 10:20 集合、12:25 資料提出・接続確認、午後発表・ブース展示
- **必読ドキュメント**:
  - [仕様書の入口（SDD運用）](README.md)
  - [議事録・AIチャット引継ぎ](gijiroku.md)
  - [バックエンド仕様書](backend.md) / [API仕様書](api.md) / [DB仕様書](database.md)
  - [F01 認証・団体参加](features/F01-auth.md) / [F11 共有フィールド](features/F11-shared-feed.md)
  - [開発環境：URL と開発ツール](dev-environment.md) / [シードデータ・招待コード運用](seed-data.md)
  - [受入テスト](tests.md) / [未決事項](decisions/open-questions.md) / [決定事項](decisions/decided.md)

---

## 2. 実装済み範囲（`main` にマージ済み: PR #33）

PR #33 により、認証・団体参加・初期プロフィール設定・共有フィールド投稿/返信/関連候補のバックエンド API と DB マイグレーションが `main` にマージされている。

### 2.1 API モジュール構成とエンドポイント（`apps/api/app/`）

- `main.py`: FastAPI アプリ（`karno-api`）。`/api/health`、`/api`、OpenAPI (`/api/v1/openapi.json`)、Swagger UI (`/api/docs`) を提供。`RequestValidationError`（422）を `400 VALIDATION_ERROR` へ変換し、`AuthError` / `PostError` を契約どおりの JSON エラー形式に変換する。
- `auth.py`: `Authorization: Bearer <access_token>` を受け取り、`GET {SUPABASE_URL}/auth/v1/user` で検証する。未認証・匿名ユーザーは `401`、設定不備や認証サービス障害は `503` を返す。`SUPABASE_LOCAL_EMAIL_AUTH=true` が明示された場合に限り、`localhost` / `127.0.0.1` / `host.docker.internal` への HTTP 接続を許可する。
- `db.py`: SQLAlchemy 2 + psycopg3 で接続エンジンを生成し、`python -m app.db` で疎通確認ができる。
- `api_errors.py`: OpenAPI ドキュメント用の共通エラーレスポンス定義。
- `me.py`:
  - `GET /api/v1/me`: 初回アクセス時に `users` レコードを自動作成（初期名 `メンバー`）し、有効な所属があれば `organization` を返す。
  - `PATCH /api/v1/me`: 所属済みユーザーのみ利用可能（未所属は `403 NOT_MEMBER`）。`displayName`（前後空白除去後 1〜30 文字）を保存し `profileCompleted = true` に更新する。
  - `POST /api/v1/organizations/join`: 招待コード（前後空白除去・大文字小文字区別なし）の SHA-256 ハッシュを照合して所属を作成する。認証済みユーザーごとに毎分 10 回のレート制限（超過時は `429 RATE_LIMITED` + `Retry-After` ヘッダ）、無効コードは `404 INVALID_INVITE_CODE`、参加済みは `409 ALREADY_JOINED`。
- `posts.py`（全エンドポイントで認証＋有効な団体所属が必須。未所属 `403 NOT_MEMBER`、他団体 ID は `404 NOT_FOUND`）:
  - `POST /api/v1/posts`: 元投稿および返信（`replyToId` 指定）を作成し `201` を返す。`replyToId` から `rootPostId` をサーバー側で解決し、任意タグは重複除去して保存する。
  - `GET /api/v1/posts`: 同一団体の元投稿を新しい順で返す。カーソルページネーション（`cursor`, `limit` 既定 20・最大 100）対応、`{ items, nextCursor }` 形式。
  - `GET /api/v1/posts/{post_id}`: 同一団体内の投稿または返信の詳細を返す。
  - `GET /api/v1/posts/{post_id}/replies`: 元投稿に属する返信を古い順で返す（カーソルページネーション対応）。
  - `GET /api/v1/posts/{post_id}/related`: 同一団体の投稿・返信から保存タグの完全一致で関連候補を最大 3 件（`limit` で 1〜3 指定可）返す。共通タグ数降順 → 作成日時降順 → ID 降順で並び、`{ post, reason: { commonTags } }` を返す。判定元・閲覧者本人・他団体の投稿は除外、タグなし投稿は空配列。

### 2.2 DB マイグレーション（`apps/api/migrations/versions/`）

| リビジョン | 内容 |
| --- | --- |
| `0001_baseline` | 初期リビジョン |
| `0002_user_memberships` | `users`（`id` は Supabase Auth の UUID）、`organizations`、`memberships` を作成（旧設計の `google_sub` / `sessions` は作成しない） |
| `0003_invite_attempts` | `invite_attempts`（招待コード試行回数の分単位レート制限管理）を作成 |
| `0004_feed_posts` | `feed_posts`、`feed_post_tags` を作成。`(organization_id, id)` の複合外部キーで団体をまたぐ返信を DB 制約レベルで禁止 |
| `0005_protect_api_tables` | 上記 6 テーブルで Row Level Security (RLS) を有効化。Supabase 公開キー経由の直接アクセスを防ぎ、FastAPI 経由のみに制限 |

### 2.3 自動テスト（`apps/api/tests/` 全 16 件）

- `test_auth.py` / `test_db.py` / `test_health.py` / `test_me.py` / `test_openapi.py` / `test_posts.py` / `test_validation.py`
- `TEST_DATABASE_URL` 未設定時は DB 統合テスト 2 件（`test_me_creates_profile_once_and_returns_membership`、`test_feed_and_thread_are_isolated_by_organization`）が skip され、`14 passed, 2 skipped` となる。PostgreSQL 接続先を設定すると全 16 件が実行される。

---

## 3. 引継ぎ PR（`feat/backend-handover`）に含まれる追加実装・ドキュメント

引継ぎ用ブランチ `feat/backend-handover`（`main` 向け PR）には、PR #33 以降の追加実装および引継ぎドキュメントをコミットしている。レビュー・マージのうえ `main` へ取り込むこと。

- `apps/api/app/invitations.py`（新規作成）: サーバー側ターミナルから団体作成＋招待コード発行（`--create "<団体名>"`）およびコード再発行（`--rotate <団体ID>`）を行う CLI。
- `apps/api/app/me.py`: `hash_invite_code` を `app.invitations` から共通利用し、`organizations` 検索に `FOR SHARE` を追加。
- `apps/api/tests/test_me.py`: `issue_invite` を使った団体作成およびコード再発行（旧コード無効化）のテストを追加。
- `docs/api.md`, `docs/backend.md`, `docs/features/F01-auth.md`, `docs/seed-data.md`: 招待コード発行・再発行コマンドのドキュメント追記。
- `docs/backend-handover.md`, `docs/README.md`, `docs/gijiroku.md`: 本引継ぎ書、文書一覧リンク、議事録記録 023 の追加。

---

## 4. ローカル環境構築・実行・テスト手順

### 4.1 現行ポートと URL（`compose.yaml` / `docs/dev-environment.md`）

※ 一部の古い Issue 本文には旧ポート（`5173` / `8787` / `5433`）の記載が残っているため、必ず現行ポートを参照すること。

| サービス | URL / 接続先 | Compose サービス |
| --- | --- | --- |
| Web アプリ | `http://localhost:47310` | `web` |
| API ルート / ヘルス / Swagger UI | `http://localhost:47311/api`・`/api/health`・`/api/docs` | `api` |
| OpenAPI 定義（JSON） | `http://localhost:47311/api/v1/openapi.json` | `api` |
| Storybook | `http://localhost:47312` | `storybook` |
| PostgreSQL | `localhost:47314`（DB/User/Pass: `karno`） | `db` |

### 4.2 起動・マイグレーション・招待コード発行（PowerShell）

`.env.example` をコピーして `.env` を作成して必要な値を設定する（`.env` の値は絶対にコミットしないこと）。

```powershell
docker compose up -d web api db
docker compose exec -T api uv run --frozen python -m app.db
docker compose exec -T api uv run --frozen alembic upgrade head
docker compose exec -T api uv run --frozen python -m app.invitations --create "サンプル研究会"
```

### 4.3 PostgreSQL 統合テスト実行（PowerShell）

```powershell
uv run --locked --directory apps/api alembic upgrade head
$env:TEST_DATABASE_URL = $env:DATABASE_URL
uv run --locked --directory apps/api pytest
Remove-Item Env:TEST_DATABASE_URL
```

### 4.4 ローカル Supabase メール認証の検証状況

- 開発用メールログインリンクの送信・受信箱（`http://localhost:54324`）・PKCE コード交換・`GET /api/v1/me` の未所属確認まではローカル環境で検証済み（`SUPABASE_LOCAL_EMAIL_AUTH=true` 設定時）。
- 残確認: ブラウザでメールリンクを開いてから招待コードによる団体参加・初期プロフィール登録まで一通り通す確認（[受入テスト](tests.md)・[F01 ローカルのメール認証](features/F01-auth.md#ローカルのメール認証)）。

---

## 5. 残作業リスト（優先度順）

### P0-1: 引継ぎ PR（`feat/backend-handover`）のレビュー・`main` マージ（対応 Issue: #2）
- `apps/api/app/invitations.py` などの追加変更を含む `feat/backend-handover` の PR について、GitHub Actions CI（PostgreSQL 統合テスト含む）の成功を確認したうえでレビュー・`main` マージを行う。

### P0-2: 検証用 Supabase 環境での実環境疎通（対応 Issue: #1, #2, #23）
- 検証用 Supabase PostgreSQL に対して `python -m app.db` と `alembic upgrade head`（`0001`〜`0005`）を実行し、テーブル作成と接続を確認する。
- Google OAuth クライアント設定・Supabase Auth の Redirect URLs（`http://localhost:47310/login` と検証環境の `/login`）を整備する。
- `app.invitations --create` で初期団体と招待コードを発行し、実ブラウザで Google ログイン → `/me` → 招待コード参加 → `PATCH /api/v1/me`（表示名登録）を通し確認する。

### P0-3: フロントエンド結合・2ユーザー統合確認（対応 Issue: #24, #25, #26, #27 / 連携 FE: #29, #30, #31, #32）
- 投稿作成/一覧/詳細（#24）、返信/会話取得（#25）、関連投稿候補（#26）をフロント画面と結合する。
- 同一団体の 2 ユーザー＋別団体ユーザーで、投稿・関連候補・返信・再読み込み・他団体アクセス分離（`404` / `403`）を検証環境で確認し、結果を #27 および #32 に共有する。

### P1-1: PR #35 最新フロント設計との API 契約ギャップ確認（対応 Issue: #19, #24）
- 12/16 に `main` へマージされた PR #35（[03-home.md](frontend/03-home.md) の「投稿カード案」「泡の投稿案」）には、現行バックエンド API に未実装の項目が含まれている:
  - 投稿の `title`（現行は `body` のみ）
  - いいね数・いいね追加/取り消し
  - コメント数（返信件数）
  - キーワード検索 / タグ絞り込み / タブ（「すべて」「フォロー中」「おすすめ」）
  - おすすめタグ一覧・未読通知ドット
- 12/19 コードフリーズまでに MVP で採用する項目と削る項目をフロント・PM と合意したうえで、必要なものだけ `docs/api.md`・マイグレーション・API へ追加する。

### P1-2: 各投稿間の関連度設定とマッチング方法の決定・反映（対応 Issue: #19, #26）
- 現行の `GET /api/v1/posts/{post_id}/related` は保存タグの完全一致件数（降順）→ 作成日時降順 → ID 降順で最大 3 件を返す最小実装（タグなし投稿・本文類似は対象外）。
- 残作業: 各投稿間の関連度の算出ルール（共通タグ完全一致のみ維持するか、本文キーワード・Embedding/AI・時間減衰・返信関係等を加味するか）とマッチング方法（閾値、件数上限、点線＝自動候補／実線＝確認済み関係の扱い、AI 障害時のルールベースフォールバック）を決定し、必要に応じて API・DB へ反映する。

### P2: 未決仕様・旧 F01〜F09 Issue の整理（対応 Issue: #3, #4, #5, #6, #19, #24）
- 本文・タグの文字数/件数上限、投稿の編集・削除の採否を確定する（#19, #24）。
- 旧設計の #3（プロフィール詳細・メンバー検索・推薦）、#4（つながり申請・承認・グラフ）、#5（活動募集）、#6（共同活動・成果投稿）を今回の提出範囲に含めるか見送るかをチームで確認する（[open-questions.md](decisions/open-questions.md)）。

---

## 6. 引継ぎ時の注意点・既知の落とし穴

1. **仕様書と実装の正の置き場所**:
   - `docs/api.md`・`docs/database.md`・`docs/backend.md` には旧設計（Cookie 認証、`google_sub`、`sessions`、F01〜F09 の全テーブル案）が参考・草案として残っている。
   - 現行実装の正は FastAPI の OpenAPI（`/api/v1/openapi.json`）、Alembic マイグレーション（`0001`〜`0005`）、および [F11 共有フィールド](features/F11-shared-feed.md) である。
2. **RLS と DB 接続ロール（`0005_protect_api_tables`）**:
   - 6 テーブルすべてで RLS が有効化されており、RLS ポリシーは定義されていない。Supabase に接続する `DATABASE_URL` には**テーブル所有ロール（`BYPASSRLS` 権限またはテーブルオーナー）**を使用すること。非所有ロール（`anon` / `authenticated` など）で接続すると API からのクエリが拒否される。
3. **`SUPABASE_LOCAL_EMAIL_AUTH` の扱い**:
   - `SUPABASE_LOCAL_EMAIL_AUTH=true` はローカル開発のメールリンク認証テスト専用。本番・検証環境では必ず `false`（または未設定）にして HTTPS のみ許可する状態を保つこと。
4. **全体ビルド（Plasmic 依存エラーは 2026-12-17 に解消）**:
   - リポジトリ直下の `pnpm build` は、Plasmic の10パッケージを含めて成功する。変更を取り込んだら `pnpm install` を実行すること（Docker では `docker compose exec workspace corepack pnpm install`）。
   - `plasmic/build.mjs` が使う `@microsoft/api-extractor` と `esbuild` はルートの `package.json` に置き、`plasmic/package.json` と同じ版にそろえる。`pnpm-workspace.yaml` の `packageExtensions` は `swr` が React 19 の型を拾うのを防ぐ設定なので消さない。
5. **秘密情報の管理**:
   - `.env`、DB 接続文字列のパスワード、Supabase の秘密情報、発行した招待コードの実値は、コミット・GitHub Issue・議事録に一切記載しないこと。
