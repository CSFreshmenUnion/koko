# デプロイ手順

## 2026-12-19 Cloudflare公開の再開

ユーザーが全PR統合後のCloudflare公開と、`kurimogo.dev` 配下のサブドメイン利用を指示したため、以下の外部公開保留を今回の公開について解除する。

- WebはCloudflare Workers Static Assetsで `https://koko.kurimogo.dev` に配信する。`/login` や団体内URLへの直接アクセスもSPAへ戻す。本番ビルドのため開発用プレビュー・パスワード入口は含めない。
- `/api` と `/api/*` はWorkerから `https://koko-api.kurimogo.dev` へパス・クエリ・メソッド・本文・Bearerを維持して転送する。認可は既存FastAPIが担当する。API応答はキャッシュせず、接続失敗は503 `SERVICE_UNAVAILABLE` の共通JSON形式とする。APIからのリダイレクトは自動追跡しない。
- APIはこのPCのFastAPIをCloudflare Tunnelで公開する。PC/API/Tunnelの停止中はAPIを利用できない。公開するのはAPIのHTTPサービスだけで、DBポートや開発用Webサーバーは公開しない。
- `.env` のSupabase接続先を確認してからAPIを切り替える。既存クラウドDBへのテスト実行や破壊的移行はしない。Supabaseの許可済みRedirect URLsへ `https://koko.kurimogo.dev/login` を追加する。
- 設定は `deploy/cloudflare/wrangler.jsonc`。Webを型チェック・本番ビルドしてから `wrangler deploy --config deploy/cloudflare/wrangler.jsonc` を実行する。秘密値は設定ファイルへ書かない。

受入条件：公開Webと `/login` が200、`/api/health` と `/api/ready` が200、未認証の `/api/v1/posts` が401。ログイン後の所属確認・投稿・返信を通し確認する。Webは公開済みで、`/` と `/login` の200を確認。Supabase設定とTunnel認証が未完了のためAPI・実認証は未確認。Web表示だけを利用開始完了とは扱わない。

現在（2026-12-19）、`main`（`76c1ad4`）・Supabase クラウド DB `0013_organization_admin`・ローカル Web/API（`47310`/`47311`）まで反映済み（起動確認は当時の記録）。外部サーバーへのインターネット公開ホスティング（Issue #101）はユーザー指示により保留中。以下は将来公開を再開する際の手順参照（現在地は [status.md](status.md)）。


## F13の反映順（クラウドDB・ローカルアプリ実施済み）

複数団体の実装はfeat/multi-organizationにあり、クラウドは0012適用済み。旧APIが複数所属を扱えないため、DB制約だけ先に本番で外さない。

1. PR/CI・対象コード・0011→0012の依存を確認し、既存データのバックアップを取る。
2. 古いAPIへのアクセスと書き込みを停止。接続先を秘密値なしで確認し、承認された移行窓でAlembic upgrade headを実行する。
3. 新しいAPIを起動して/api/readyのdatabase/schema=okを確認し、その後F13対応Webを公開する。
4. 既存利用者の名前/非公開範囲/投稿・単一所属互換と、新規複数所属/別タブを確認する。

今回のローカル検証を本番移行成功と扱わない。複数所属後の0012 downgradeはデータ保持のため拒否する。旧コードへ無条件に戻したり、所属/プロフィールを削除して戻したりしない。単一所属でも追加表/列を保持するため、切り戻しは運用判断が必要。画像アップロード/退会/団体作成は含まない。

状態: 外部公開先へのデプロイはユーザー指示により保留中（#101）。再開時には以下の API コンテナ + Web SPA 構成手順を利用する。最新状態は [status.md](status.md)。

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
