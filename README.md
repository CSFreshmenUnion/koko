# Karno Development System

Node.js 22 と pnpm 11 を使う pnpm workspace です。Karno と Plasmic React Web の UI 開発 package は一つの lockfile と workspace install を共有します。

アプリの実装・検証状況は [docs/status.md](docs/status.md)、仕様の入口は [docs/README.md](docs/README.md)。PR #41のホーム/新規投稿はmainにあり、F12の追加APIはmain反映済みです。認証・クラウドCompose等の追加設定はPR #79でmain反映済みです。文書更新だけで新APIやDB移行が反映されたとは扱わないでください。

## チーム全員で同じSupabaseを使ってテストする

### 共有するもの

同じリポジトリ版と、用意済みの共有フォルダ`.env.team-test/`を使います。各自で別のSupabaseプロジェクトを作る必要はありません。このフォルダはGit対象外なので、リポジトリをclone/pullしただけでは取得できません。作成担当からチーム内の限定された方法で受け取り、リポジトリ直下へ置いてください。

作成担当のPCには`.env.team-test/team-share.zip`も用意済みです。README.md/team.env/web.envの3ファイルを含みます。受け取った人はリポジトリ直下に`.env.team-test`フォルダを作り、その中へ展開してください。このZIPもパスワード/DB接続秘密値を含むため公開しません。

| ファイル | 内容・用途 |
| --- | --- |
| `.env.team-test/README.md` | テストアカウント2件のメール/パスワード、準備済み団体の招待コード、役割と操作順。資格情報を確認する共有用README |
| `.env.team-test/team.env` | 全員共通のSupabase URL・公開キー・API用DB接続先と開発フラグ。APIも各自起動する人に渡す。DBパスワードを含むため公開しない |
| `.env.team-test/web.env` | フロントだけの設定。共通URL・公開キー・開発用パスワード入口のフラグ。DB秘密値なし |

パスワード・招待コード・DB接続秘密値は公開READMEやIssueへ貼らず、上記の私的READMEにまとめています。Supabase管理トークン、service_role、OAuth Client Secret、`.env.supabase-auth`は共有不要です。`VITE_`で始まる変数へ秘密キー/DB接続文字列を入れないでください。

### アカウントと役割

- **管理者役**：専用の「チーム動作確認 12月19日」を作成済み。ログイン→所属一覧から開く→団体管理。固定作成者として招待コード再発行や管理者指定を試せます。作成画面そのものを試す場合は別のテスト名で新規作成します。
- **参加者役**：未所属のまま用意済み。別ブラウザ/別プロファイルでログイン→招待コードで団体に参加→私的READMEのコードを入力→プロフィール確認→ホーム。
- どちらも架空の`example.com`メールIDであり、メール受信箱はありません。メールリンクではなく「チームテスト用ログイン」を使います。
- Auth自体のadmin権限は付けていません。団体を作成した本人だけがその団体の作成者になります。参加者を管理者にする場合は、作成者が団体管理画面から指定します。
- 同じアカウントを複数人で共有すると全員が同じ投稿者になります。2人の違いを確認する場合は必ず管理者役/参加者役を使い分けます。各自が独立した利用者になるには別アカウントが必要です。

### 起動：Docker Composeを使う場合

Docker Desktopを起動し、リポジトリ直下で実行します。クラウドDB用の上書きを必ず指定します。

```sh
docker compose --env-file .env.team-test/team.env -f compose.yaml -f compose.supabase.yaml up -d web api
docker compose --env-file .env.team-test/team.env -f compose.yaml -f compose.supabase.yaml ps web api
```

共有クラウドDBは`0013_organization_admin`まで準備済みです。チーム各自がマイグレーションやシード投入を繰り返す必要はありません。

### 起動：Dockerを使わない場合

依存関係をインストールして`pnpm dev`を実行すると、Viteがリポジトリ直下の`.env.team-test/web.env`を自動で読み込みます。既存の`apps/web/.env.local`やシェルで指定した値があれば、そちらを優先します。共有フォルダを受け取っていない場合は、Supabase接続設定がないためログインできません。

API用ターミナル（リポジトリ直下から）：

```sh
uv run --directory apps/api --env-file ../../.env.team-test/team.env uvicorn app.main:app --host 127.0.0.1 --port 47311
```

Web用ターミナル（リポジトリ直下から）：

```sh
pnpm dev
```

### ログインと動作確認

1. <http://127.0.0.1:47310/login> を開き、「チームテスト用ログイン」を展開。
2. 私的READMEのメール/パスワードでログイン。失敗時はパスワード欄が消えるので、確認して入れ直します。
3. 管理者役と参加者役は別ブラウザ/プロファイルを使い、上記の順で同じテスト団体へ参加。
4. Aが投稿→Bが関連理由を見て返信/いいね→Aが再読込して確認。プロフィールの団体別編集、フォロー、本人の投稿編集/削除を確認。
5. 管理者役だけに団体管理が出ることを確認。コード再発行後は古いコードが無効になるため、新コードを参加者へ共有します。
6. <http://127.0.0.1:47310/api/ready> が200で`database/schema=ok`なら、Web→API→共通DBの接続は正常です。

「チームテスト用ログイン」は開発サーバーでは既定で表示します（`VITE_DEV_PASSWORD_LOGIN=false` で非表示にできます）。本番ビルドでは常に除外し、一般向けパスワード登録/変更画面も追加していません。通常のGoogle/メールリンク等は従来どおり利用できます。

全員の`127.0.0.1`は各自のPCを指します。ローカルURLを送るだけでは他のPCからアクセスできません。各自でWeb/APIを起動し、共通のSupabaseを使う構成です。外部サーバー公開は保留のままです。

既存の実利用団体をテストに使わず、用意した団体を使ってください。クラウドDBへpytestを接続しないこと、DB削除/リセットをしないこと、資格情報をGitへ追加しないことは維持します。

## 開発環境（Docker Compose）

Docker Desktop または Docker Engine と Compose plugin が必要です。

初回は Docker が image を取得し、`workspace` が pnpm workspace 全体を install します。起動完了まで少し時間がかかります。2回目以降は volume 内の依存を再利用し、`web` は起動のたびに lockfile と同期します。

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
