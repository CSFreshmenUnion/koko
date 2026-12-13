# Karno Development System

Node.js 22 と pnpm 11 を使う pnpm workspace です。Karno と Plasmic React Web の UI 開発 package は一つの lockfile と workspace install を共有します。

## 開発環境（Docker Compose）

Docker Desktop または Docker Engine と Compose plugin が必要です。

初回は Docker が image を取得し、`workspace` が pnpm workspace 全体を install します。起動完了まで少し時間がかかります。2回目以降は volume 内の依存を再利用します。

```sh
# 初回・通常起動（DB のホスト側ポートは 5433）
DB_PORT=5433 docker compose up -d web api storybook pla-ui

# 起動状態とログ
docker compose ps
docker compose logs -f web api storybook pla-ui api db
```

- Web: <http://localhost:5173>
- API health: <http://localhost:8787/api/health>
- Storybook: <http://localhost:6006>
- Pla UI catalog (Plasmic React Web): <http://localhost:6007>
- PostgreSQL: `localhost:5433`（DB `karno`、user/password `karno`）

Node の各サービスは Linux `node_modules` volume と pnpm store を共有します。ホストの macOS `node_modules` とは分離し、native package の混在を避けます。Karno と Plasmic の UI package は root workspace と単一 lockfile を共有します。

5433 番が使用中なら、別ポートを指定します: `DB_PORT=5434 docker compose up -d web api storybook pla-ui`。起動を止める場合は `docker compose down`。依存 volume と DB データは保持されます。依存を追加・更新したら `docker compose exec workspace corepack pnpm install` を実行してから、関連サービスを再起動します。

```sh
# 停止・再起動
docker compose stop
DB_PORT=5433 docker compose start

# サービスを再作成して反映
DB_PORT=5433 docker compose up -d --force-recreate web api storybook pla-ui
```

## Docker を使わずローカルで起動

```sh
corepack enable
pnpm install
pnpm dev          # Web
pnpm dev:api      # 別ターミナルで API
pnpm dev:storybook # 別ターミナルで Storybook
```

ローカル起動では Node.js 22 以上、pnpm 11.10.0、API 用に uv と Python 3.12 が必要です。Web の `/api` はローカルの API（8787）に proxy されます。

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
  api/        Cloudflare Workers API (Wrangler)
  storybook/  React コンポーネントカタログ
  web/        React + Vite アプリ
 e2e/         Playwright browser tests
 test/        Vitest shared setup
```

API に route を追加する場合は `apps/api/src/index.ts` を編集してください。Web コンポーネントの stories は `apps/storybook/src/` に置きます。

# koko
