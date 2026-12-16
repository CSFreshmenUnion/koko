# MVPの統合確認

Issue #27（APIの統合テストとフロント接続確認）と #32（画面結合と2ユーザーでの確認）のための記録。画面の通し操作は [デモシナリオ](demo.md#現行mvpの通し確認)、APIの形式は [API仕様書](api.md#共有フィールド) を参照する。

## 確認の範囲

### 自動テストで確認

`apps/api/tests/test_mvp_flow.py` は、団体1の利用者A・Bと団体2の利用者Cの操作をAPIで通す。認証処理は差し替えず、ローカルに立てた偽のSupabase AuthへHTTPで問い合わせる。DBはローカルのPostgreSQLを使う。

| 確認対象 | 内容 |
| --- | --- |
| ログイン後の入口 | 初回の `GET /me` は未所属。招待コードで参加し、表示名を登録すると再取得後も残る |
| 投稿と関連候補 | Aのタグ付き投稿に対し、Bの投稿が共通タグの理由付きで返る。共通タグのない投稿は返らない |
| 会話 | Bの返信とAの返信への返信が、直接の返信先と起点を持ち、再取得後も古い順で残る |
| 団体の分離 | Cの一覧に団体1の投稿が出ない。詳細・返信一覧・関連・返信の投稿は404。団体2の投稿はAの関連候補に出ない |
| 認証と所属 | トークンなしと無効なトークンは401、未所属は403 |
| サンプルJSON | `docs/samples/` のキーと型がAPIのモデルに一致し、エラーがOpenAPIの例に一致する（`test_contract_examples.py`） |

### 未実施

| 確認対象 | 理由・必要なもの |
| --- | --- |
| 実際のSupabaseでのトークン検証 | 自動テストの認証サーバーは偽物。検証環境のSupabase設定が必要 |
| Google OAuth | 検証環境のOAuth設定とテスト用アカウントが必要 |
| 実ブラウザ2セッションでの操作 | 共有フィールドの画面の接続後に行う |
| 画面とAPIの接続 | #32で行う |

## 自動テストの実行

ローカルのテスト専用DBを使う。作成したデータは終了時に削除する。`TEST_DATABASE_URL` がない場合、DBを使うテストはスキップされるため、結果にスキップがないことも確認する。

```sh
export DATABASE_URL=postgresql+psycopg://karno:karno@localhost:47314/<テスト専用DB>
export TEST_DATABASE_URL="$DATABASE_URL"
uv run --locked --directory apps/api alembic upgrade head
uv run --locked --directory apps/api pytest -rs tests/test_mvp_flow.py tests/test_contract_examples.py
```

全体は `pnpm test:api` で実行する。

## サンプルJSON

すべて架空データ。投稿のサンプルは利用者Aから見た応答で、同じ投稿には同じIDを使う。

| ファイル（`docs/samples/`） | API |
| --- | --- |
| [me-unjoined.json](samples/me-unjoined.json) | `GET /api/v1/me`（未所属） |
| [me-joined.json](samples/me-joined.json) | `GET /api/v1/me`（所属済み・初期設定完了） |
| [post-create-request.json](samples/post-create-request.json) | `POST /api/v1/posts` の入力。返信では `replyToId` に返信先のIDを入れる |
| [post.json](samples/post.json) | `POST /api/v1/posts`、`GET /api/v1/posts/{postId}` |
| [posts-page.json](samples/posts-page.json) | `GET /api/v1/posts`（続きがある場合） |
| [replies-page.json](samples/replies-page.json) | `GET /api/v1/posts/{postId}/replies`（続きがない場合） |
| [related.json](samples/related.json) | `GET /api/v1/posts/{postId}/related` |

| エラー | 発生例 | 画面での扱いの例 |
| --- | --- | --- |
| [400](samples/error-400.json) | 本文が空 | 入力の見直しを案内する |
| [401](samples/error-401.json) | トークンがない、または無効 | ログインへ案内する |
| [403](samples/error-403.json) | 未所属 | 団体参加へ案内する |
| [404](samples/error-404.json) | 投稿がない、または他団体の投稿 | 見つからないことを伝える |
| [409](samples/error-409.json) | 団体への参加記録がある | `GET /me` を取り直す |
| [429](samples/error-429.json) | 招待コードの試行が多い | `Retry-After` の秒数を待つよう案内する |
| [503](samples/error-503.json) | 認証サービスに接続できない | 再試行を案内する |

画面の分岐には `error.code` を使う。同じHTTPステータスでも `code` が異なる場合がある（無効な招待コードは404 `INVALID_INVITE_CODE`）。

## フロント担当の確認手順

1. サンプルJSONをモックに使い、一覧・詳細・返信・関連候補・エラーの表示を作る。関連候補が空配列の場合も確認する。
2. [F01のローカルメール認証](features/F01-auth.md#ローカルのメール認証) に沿ってSupabaseとアプリを起動し、[シードデータ](seed-data.md) の手順で団体を2つ作る。
3. 別々のブラウザプロファイルでA・B・Cとしてログインする。A・Bは団体1、Cは団体2の招待コードで参加し、表示名を登録する。
4. Aがタグ付きで投稿し、Bが同じタグで投稿する。Aの投稿の関連候補にBの投稿と共通タグが表示されることを確認する。
5. BがAの投稿に返信し、Aがその返信に返信する。両方の画面を再読み込みし、会話が残り、返信から元投稿に戻れることを確認する。
6. Cの一覧にA・Bの投稿が出ず、Aの投稿のURLを直接開いても内容が表示されないことを確認する。
7. ログアウト後に共有フィールドを開き、ログインへ案内されることを確認する。
8. 検証環境でGoogleログインを使い、手順3〜7を繰り返す。

## 結果の記録

手動で確認したら追記する。メールアドレス、トークン、招待コードは書かない。

| 確認日 | 環境 | 対象のコミット | 手順 | 結果 |
| --- | --- | --- | --- | --- |
| | | | | 未実施 |
