# SupabaseクラウドDBへの切り替え

## 保存先

Supabase Authへログイン情報、Supabase PostgreSQLへプロフィール・団体・所属・招待コードのハッシュ・投稿・返信・タグ・いいね・活動・成果を保存する。FastAPIを通す構成とRLSは維持し、ブラウザにDBパスワードを渡さない。

このブランチのスキーマは0009まで。F12のフォロー・編集削除用0010は別ブランチのコードと一緒に適用する。画像アップロードや未実装機能を追加する変更ではない。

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

クラウドDBへの直接接続は失敗。既存.envにDBパスワードはあるが、Session poolerの実ホストを確認中。クラウドDBのマイグレーション・既存データ移行・API切り替えはまだ実行していない。認証検証用APIは引き続きローカルDBを使用する。
