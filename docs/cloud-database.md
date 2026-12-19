# SupabaseクラウドDBへの切り替え

最新状態（2026-12-19）：ローカルmain `430d673`、クラウド DBは記録069で `0014_organization_settings` まで反映済み（稼働確認は当時の記録）（F13/F14 移行前バックアップ、全15テーブル件数/SHA-256照合、承認済み既存作成者1組設定、RLS/TLS確認、および `--check-schema --check-tls` での `remote TLS active` 確認完了）。移行前バックアップとレポートは共有 root の Git 対象外 `.env.cloud-backup/` に保持。F15移行では事前バックアップと元15テーブルの件数/ハッシュ一致、全16テーブルRLS/TLSを確認した記録がある。今回クラウドを再検査した結果ではない。F16は追加移行なし。現在地の入口は [status.md](status.md) を参照。


## 保存先

Supabase Authへログイン情報、Supabase PostgreSQLへプロフィール・団体・所属・招待コードのハッシュ・投稿・返信・タグ・いいね・活動・成果を保存する。FastAPIを通す構成とRLSは維持し、ブラウザにDBパスワードを渡さない。

F12はmainへマージ済みで、認証ブランチもPR #79作成前に最新mainを取り込み、コード/クラウドとも0010に対応する。認証・クラウドCompose等の差分はPR #79でmain反映済み。画像アップロードや未実装機能を追加する変更ではない。

## 接続文字列

SupabaseのConnectからSession poolerの接続文字列を取得し、Git対象外のルート`.env`の`DATABASE_URL`へ設定する。ホスト・ユーザー名は管理画面の実値を使い、推測しない。パスワードに記号がある場合はURLエンコードする。SSLは`sslmode=require`以上を指定する。

```text
DATABASE_URL=postgresql+psycopg://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require
```

これは置換用の例であり、そのまま使わない。APIキーとDBパスワードは別の値。秘密値はチャット・Issue・コミットに書かない。

公式：[Postgresへの接続](https://supabase.com/docs/guides/database/connecting-to-postgres)。直接接続がIPv6で到達できない場合はIPv4対応のSession poolerを使う。トランザクションモードの6543ではなく、Session modeの5432を使う。

## 切り替えの順番

1. 対象プロジェクトの接続先と、クラウドDBの既存テーブル・Alembicリビジョンを読み取り確認する。未知の既存スキーマを上書きしない。
2. ローカルDBと、既存データがある場合のクラウドDBをバックアップする。バックアップには利用者データが含まれるためGit対象外の場所へ置く。
3. 対象コードのAlembic headを確認し、クラウドDBにマイグレーションを適用する。Supabaseのauth/storage等の管理スキーマは変更しない。
4. 既存ローカルのアプリデータを残す場合は、同じリビジョンのアプリテーブルだけを移す。ID・所属・投稿の会話関係・招待ハッシュを保持する。既存クラウドデータと衝突する場合は停止して整理する。Auth利用者は同じSupabaseプロジェクトなので複製しない。
5. APIをクラウドDBへ接続して再起動する。`DATABASE_URL`を変えただけでは既存のプロセスは切り替わらない。
6. 同じアカウントで所属・プロフィール・投稿を取得し、クラウド側の保存結果と照合する。実データのあるクラウドDBへpytestの`TEST_DATABASE_URL`を向けない。

## ローカル起動

以前の認証検証用ターミナルでは`DATABASE_URL`をローカルDBに上書きしている。新しいPowerShellを使うか、下記のようにプロセス内の上書きを外す。

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$envFile=(Join-Path (Get-Location) '.env').Replace('\','/')
uv run --frozen --env-file $envFile --directory apps/api python -m app.db
# 接続先・バックアップ・スキーマを確認した後だけ実行
uv run --frozen --env-file $envFile --directory apps/api alembic upgrade head
uv run --frozen --env-file $envFile --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 47311
```

## Docker起動

標準ComposeのAPIはローカルdbサービスに接続するため、クラウド用上書きを必ず併用する。

```powershell
docker compose -f compose.yaml -f compose.supabase.yaml up -d web api
docker compose -f compose.yaml -f compose.supabase.yaml exec -T api uv run --frozen python -m app.db
```

上書きによりAPIのローカルDB起動依存も外れる。既存ローカルDBのvolumeやデータは消さない。初回のマイグレーションはAPI起動では自動実行されない。

## 現在の状態

ユーザー提供のSession poolerへSSL接続済み。publicスキーマが空であることを確認後、0009までのマイグレーションを適用し、ローカル認証検証DBの13アプリテーブルを移行した。利用者・団体・有効所属・投稿・投稿タグ・招待試行の計6行をコピーし、全テーブルについて内容のハッシュを照合した。全アプリテーブルでRLS有効。Supabase管理スキーマは変更していない。

その後、ユーザー承認に従いクラウドpublicスキーマを追加バックアップし、最新mainに対応する0010_social_management (head)まで適用した。フォローテーブル・編集削除用の列を追加し、既存データは保持した。

0010適用後、プロフィール・本人いいね・プロフィール投稿・フォロー状態と双方一覧の取得、および架空投稿の作成→編集→いいね→削除済み表示をクラウド上で確認した。確認用投稿を除去し、既存投稿1件を維持した。全アプリテーブルのRLS有効を再確認。Web経由のhealth200、未認証/me401、OpenAPI200とF12ルートの存在も確認済み。APIは最新mainから再起動済みで、ブラウザの再読み込みによる実利用者の最終確認は残る。

Git対象外のルート.envのDATABASE_URLをクラウドへ切り替え済み。python -m app.dbで接続成功。ローカルDBのデータとvolumeは保持した。プロフィール取得と架空投稿の作成・独立DB接続での保存確認・API再取得も成功し、確認用の投稿だけを削除して既存件数を維持した。この確認は本人IDを指定した制御されたAPI呼び出しで、ブラウザでの実メール認証を再実行した意味ではない。

バックアップはGit対象外のルート.env.cloud-backup/に保存。ローカルDBのカスタム形式dumpと以前の.env、0010適用前のクラウドpublicスキーマdumpを保持する。バックアップをGitHubやDiscordへアップロードしない。

認証ブランチの文書更新は、共有フォルダのmain作業を妨げないため.env.cloud-backup/auth-worktreeで行う。この作業フォルダには.envを複製していない。起動時は接続設定を持つルートの.envと最新mainを使用する。
