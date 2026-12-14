# 開発環境：URL と開発ツール

ローカル開発で使う URL・ポート・開発ツールの使い方をまとめる。起動手順の詳細はルートの [README.md](../README.md) を参照。

## URL 一覧

| サービス | URL | Compose サービス | ポート変更用の環境変数 |
| --- | --- | --- | --- |
| Web アプリ | <http://localhost:47310> | `web` | `WEB_PORT` |
| API ルート | <http://localhost:47311/api> | `api` | `API_PORT` |
| API ヘルスチェック | <http://localhost:47311/api/health> | `api` | `API_PORT` |
| API ドキュメント（Swagger UI） | <http://localhost:47311/api/docs> | `api` | `API_PORT` |
| OpenAPI 定義（JSON） | <http://localhost:47311/api/v1/openapi.json> | `api` | `API_PORT` |
| Storybook（Karno） | <http://localhost:47312> | `storybook` | `STORYBOOK_PORT` |
| Pla UI カタログ（Plasmic React Web） | <http://localhost:47313> | `pla-ui` | `PLA_UI_PORT` |
| PostgreSQL | `localhost:47314`（ホストの 127.0.0.1 のみ） | `db` | `DB_PORT` |

## 各 URL の使い方

### Web アプリ — <http://localhost:47310>

- React + Vite の画面本体。ソースは `apps/web/`。保存すると HMR で即反映される。
- `/api` へのリクエストは Vite の proxy で API に転送される（Compose 内は `http://api:47311`、ローカル起動は `http://127.0.0.1:47311`。`API_PROXY_TARGET` で変更可）。そのためフロントからは `fetch('/api/...')` と同一オリジンで呼べる。
- Playwright E2E のテスト対象もこの URL。

### API — <http://localhost:47311/api>

- FastAPI（Python 3.12 / uv）。ソースは `apps/api/app/`。`--reload` 付きで起動するため保存で再読み込みされる。
- `/api/health`：起動確認用。応答があれば API は動いている。
  ```sh
  curl http://localhost:47311/api/health
  ```
- `/api/docs`：Swagger UI。全エンドポイントの一覧を見て、ブラウザから「Try it out」で直接リクエストを送れる。契約（[api.md](api.md)）と実装の差を確認するときに使う。
- `/api/v1/openapi.json`：機械可読な API 定義。クライアント型の生成や契約の差分確認に使う。

### Storybook — <http://localhost:47312>

- Karno のコンポーネントカタログ（`apps/storybook/`）。stories は `apps/storybook/src/` に置く。
- 画面全体を起動せずに部品単体の見た目・状態（ローディング、エラー、空など）を確認する。
- Addons（Controls / Actions / Interactions）で props を画面上から切り替えて確認できる。

### Pla UI カタログ — <http://localhost:47313>

- Plasmic React Web（`plasmic/packages/react-web/`）の Storybook。
- `MantineProvider` と Mantine CSS を設定済みなので、Mantine 8 のコンポーネントの見た目確認にも使う。

### PostgreSQL — `localhost:47314`

- DB 名 `karno`、ユーザー／パスワード `karno`（ローカル開発専用の値）。
- 接続文字列：`postgresql+psycopg://karno:karno@localhost:47314/karno`（Compose 内の API からは `db:5432`）。
- 接続方法の例：
  ```sh
  # コンテナ内の psql
  docker compose exec db psql -U karno -d karno
  # ホストの psql / GUI クライアント（TablePlus、DBeaver など）
  psql postgresql://karno:karno@localhost:47314/karno
  ```
- 47314 が使用中なら `DB_PORT=47315 docker compose up -d ...` で変更する。
- `docker compose down -v` は DB データを消すため通常は使わない。

## 開発ツール

| ツール | 用途 | 主なコマンド |
| --- | --- | --- |
| Docker Compose | 全サービスの起動・停止 | `docker compose up -d web api db` / `docker compose stop` / `docker compose logs -f web api db` |
| Node.js 22 + pnpm 11.10.0 | フロントの依存管理（workspace・単一 lockfile） | `corepack enable` → `pnpm install`（Compose では `docker compose exec workspace corepack pnpm install`） |
| Vite 7 + React 19 | Web 開発サーバとビルド | `pnpm dev` / `pnpm build` |
| TypeScript 5.9 | 型チェック | `pnpm typecheck` |
| Mantine 8 | UI コンポーネントライブラリ | `@mantine/core`、`@mantine/hooks` を import |
| Storybook 8.6 | コンポーネントカタログ | `pnpm storybook`（`pnpm dev:storybook`）/ `pnpm storybook:build` |
| Vitest 4 + Testing Library + jsdom | フロントの単体テスト | `pnpm test` / `pnpm test:watch`（共通 setup は `test/setup.ts`） |
| Playwright | ブラウザ E2E テスト（Chromium） | `pnpm test:e2e` / `pnpm test:e2e:ui`（テストは `e2e/`） |
| uv + Python 3.12 | API の依存管理と実行 | `pnpm dev:api` |
| FastAPI + uvicorn | API サーバ | `apps/api/app/main.py` に route を追加 |
| pytest | API のテスト | `pnpm test:api` |
| PostgreSQL 17 | データベース | 上記「PostgreSQL」参照 |

### Compose からテストを実行

```sh
docker compose --profile tools run --rm test   # Vitest
docker compose --profile tools run --rm e2e    # Playwright（初回は Chromium をインストール）
```

### Docker を使わない場合

```sh
corepack enable
pnpm install
pnpm dev            # Web（47310）
pnpm dev:api        # API（47311）別ターミナル
pnpm dev:storybook  # Storybook（47312）別ターミナル
```

DB はローカルの PostgreSQL か `docker compose up -d db` を使う。

## 環境変数

`.env.example` をコピーして `.env` を作る（コミットしない）。

| 変数 | 用途 |
| --- | --- |
| `DATABASE_URL` | API の DB 接続先 |
| `GOOGLE_CLIENT_ID` | Google ログイン（F01） |
| `APP_ORIGIN` | Web のオリジン（`http://localhost:47310`） |
| `AI_API_KEY` | AI 提案（F07） |
| `WEB_PORT` / `API_PORT` / `STORYBOOK_PORT` / `PLA_UI_PORT` / `DB_PORT` | 公開ポートの変更 |

## PR 前のチェック

```sh
pnpm typecheck
pnpm test
pnpm test:api
pnpm test:e2e
pnpm build
```
