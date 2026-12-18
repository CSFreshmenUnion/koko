# Karno Development System

Node.js 22 と pnpm 11 を使う pnpm workspace です。Karno と Plasmic React Web の UI 開発 package は一つの lockfile と workspace install を共有します。

アプリの実装・検証状況は [docs/status.md](docs/status.md)、仕様の入口は [docs/README.md](docs/README.md)。PR #41のホーム/新規投稿はmainにあり、F12の追加APIはmain反映済みです。認証・クラウドCompose等の追加設定はPR #79でmain反映済みです。文書更新だけで新APIやDB移行が反映されたとは扱わないでください。

## 開発環境（Docker Compose）

Docker Desktop または Docker Engine と Compose plugin が必要です。

初回は Docker が image を取得し、`workspace` が pnpm workspace 全体を install します。起動完了まで少し時間がかかります。2回目以降は volume 内の依存を再利用します。

### アプリ本体だけを操作

```sh
# 起動（Web + API + PostgreSQL）
docker compose up -d web api db

# 状態とログ
docker compose ps web api db
docker compose logs -f web api db

# アプリ本体だけ停止（DB データと依存 volume は保持）
docker compose stop web api db

# 再開
docker compose start db api web

# コンテナを作り直して再起動
docker compose up -d --force-recreate web api db
```

Web と API のみ再起動する場合は `docker compose restart web api` を実行します。DB も含める場合は `docker compose restart db api web` を使います。

### 初回のDB準備とAPIテスト

マイグレーションは自動では適用されません。初回と、マイグレーションが増えたときに実行します。以下はmacOS、Linux、Windows PowerShellで共通です。

```sh
docker compose exec -T api uv run --frozen alembic upgrade head
docker compose exec -T api uv run --frozen python -m app.invitations --create "サンプル研究会"
```

団体と招待コードの扱い、デモデータの入れ方は [シードデータ](docs/seed-data.md) を参照してください。Supabase の接続設定は `.env.example` を `.env` にコピーして記入します（PowerShell は `Copy-Item .env.example .env`）。

APIテストは開発用DBと分けた `karno_test` で実行します。`TEST_DATABASE_URL` を渡さないと、DBを使うテストはスキップされます。

```sh
docker compose exec -T db createdb -U karno karno_test   # 初回だけ
docker compose exec -T -e DATABASE_URL=postgresql+psycopg://karno:karno@db:5432/karno_test api uv run --frozen alembic upgrade head
docker compose exec -T -e TEST_DATABASE_URL=postgresql+psycopg://karno:karno@db:5432/karno_test api uv run --frozen pytest
```

### 旧設計のDBが残っている場合

`alembic upgrade head` が `Can't locate revision identified by '0001'` で失敗する場合、DBは旧設計で作られています（現在の最初のリビジョンは `0001_baseline`）。次のコマンドで確認できます。

```sh
docker compose exec -T db psql -U karno -d karno -c "select version_num from alembic_version"
```

旧データを残したまま新しいDBに切り替えるには、DB名を変えて作り直します。

```sh
docker compose stop api
docker compose exec -T db psql -U karno -d postgres -c "alter database karno rename to karno_old"
docker compose exec -T db createdb -U karno karno
docker compose start api
docker compose exec -T api uv run --frozen alembic upgrade head
```

### UI 開発ツールも起動

```sh
# アプリ本体と Storybook を起動
docker compose up -d web api db storybook

# 全サービスの状態とログ
docker compose ps
docker compose logs -f web api db storybook

# Storybook だけ停止／再開
docker compose stop storybook
docker compose start storybook
```

全部停止する場合は `docker compose down` を実行します。DB データと依存 volume は保持されます。volume も削除する `docker compose down -v` は DB データを消すため、通常の停止には使わないでください。

- Web: <http://localhost:47310>
- API health: <http://localhost:47311/api/health>
- Storybook: <http://localhost:47312>
- PostgreSQL: `localhost:47314`（DB `karno`、user/password `karno`）

Node の各サービスは Linux `node_modules` volume と pnpm store を共有します。ホストの macOS `node_modules` とは分離し、native package の混在を避けます。Karno と Plasmic の UI package は root workspace と単一 lockfile を共有します。

47314 番が使用中なら、別ポートを指定します: `DB_PORT=47315 docker compose up -d web api storybook`。起動を止める場合は `docker compose down`。依存 volume と DB データは保持されます。依存を追加・更新したら `docker compose exec workspace corepack pnpm install` を実行してから、関連サービスを再起動します。

```sh
# 停止・再起動
docker compose stop
docker compose start

# サービスを再作成して反映
docker compose up -d --force-recreate web api storybook
```

## Docker を使わずローカルで起動

```sh
corepack enable
pnpm install
pnpm dev          # Web
pnpm dev:api      # 別ターミナルで API
pnpm dev:storybook # 別ターミナルで Storybook
```

ローカル起動では Node.js 22 以上、pnpm 11.10.0、API 用に uv と Python 3.12 が必要です。Web の `/api` はローカルの API（47311）に proxy されます。

## Mantine と Storybook

Mantine 8 の `@mantine/core` と `@mantine/hooks` は root workspace の依存です。Karno Web package から import して利用できます。Plasmic React Web の Storybook には `MantineProvider` と Mantine CSS を設定済みです。個別の Storybook URL は上記の通りです。

## 品質チェック

```sh
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
```

Compose からは `docker compose --profile tools run --rm test` と `docker compose --profile tools run --rm e2e` を実行できます。E2E は Chromium を初回実行時にインストールします。

## 主な構成

```text
apps/
  api/        FastAPI API (Python 3.12 / uv)
  storybook/  React コンポーネントカタログ
  web/        React + Vite アプリ
 e2e/         Playwright browser tests
 test/        Vitest shared setup
```

デプロイの手順は [docs/deploy.md](docs/deploy.md) を参照してください。

API に route を追加する場合は `apps/api/app/main.py` を編集してください。Web コンポーネントの stories は `apps/storybook/src/` に置きます。

# koko
