# デプロイ手順

状態: デプロイ先は未決。検証環境へのデプロイは未実施。ここではAPIコンテナを動かせるサービスに共通の手順を示す。

mainは0010/F12まで反映済み。クラウド検証DBへも0010適用済みだがWeb/APIの公開デプロイは未完了。認証/クラウドCompose設定はPR #79でmain反映済み。対象版は [status.md](status.md)。

## 環境変数

| 対象 | 変数 | 値 |
| --- | --- | --- |
| API | `DATABASE_URL` | Supabase PostgreSQL の接続文字列。テーブルを所有するロールを使う（RLSが有効なため） |
| API | `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` | 検証用プロジェクトの値 |
| API | `SUPABASE_LOCAL_EMAIL_AUTH` | 設定しない。検証・本番で `true` にしない |
| API | `PORT` | 任意。既定は `47311` |
| Web（ビルド時） | `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | 検証用プロジェクトの値 |

値はサービスの秘密情報の設定に登録し、イメージやリポジトリに含めない。

## 認証の設定

1. Google OAuth クライアントの承認済みリダイレクトURIに、Supabase の `https://<project-ref>.supabase.co/auth/v1/callback` を登録する。
2. Supabase Auth の Redirect URLs に、検証環境の `https://<Webのドメイン>/login` と `http://localhost:47310/login` を登録する。

## リリース

1. イメージを作る: `docker build -t karno-api apps/api`
2. DBのバックアップを取り、接続先が意図したDBであることを確認する。
3. 同じイメージでマイグレーションを1回実行する。起動時には自動実行されない。

   ```sh
   docker run --rm -e DATABASE_URL karno-api uv run --no-sync alembic upgrade head
   ```

4. APIを起動し、`GET /api/health`（プロセス生存）と `GET /api/ready`（DB疎通・Alembic head一致確認）の両方が200を返すことを確認する。CLI単体で確認する場合は `docker run --rm -e DATABASE_URL karno-api uv run --no-sync python -m app.db --check-schema` を実行する。
5. Webをビルドし、`/api` をAPIへ転送し、それ以外のパスは `index.html` を返すように設定する。
6. 同じイメージで `python -m app.invitations --create "<団体名>"` を実行し、招待コードを必要な人にだけ渡す。
7. [デモ台本](demo.md) の手順で通し確認し、結果を記録する。

## ロールバック

アプリは直前のイメージに戻す。`0006`〜`0009` は列とテーブルの追加が中心で、旧版のAPIも動く想定だが未確認。本文1000字とタグ30字の制約は旧版にも適用される。`alembic downgrade` は追加した列とテーブルのデータを削除するため、バックアップなしで実行しない。

F12採用後の0010は削除済みの会話を保持するための列/制約を含む。旧APIへ単純に戻すと削除の印を正しく扱えない可能性がある。巻戻しは削除済み本文を印へ変換し、消した本文/タグ/いいね・フォローを復元しない。コードとDBの互換性を専用環境で検証してから切り替える。
