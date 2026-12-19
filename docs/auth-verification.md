# 実Supabase認証・招待・投稿の検証

この文書は実施時点の検証履歴。現在はmain 76c1ad4・クラウド0013・API350/Web90/E2E42件まで更新済み。[現在地](status.md)を優先し、当時の未マージ/移行前表記を現状と扱わない。実OAuthは未確認。

## 今回の環境

**後続更新：クラウドDBへのデータ移行と接続設定切り替えを実施した。現在の状態と起動方法は[cloud-database.md](cloud-database.md)を参照。以下のローカルDB構成は移行前の検証記録。**

- 作業ブランチ：`feat/backend-auth`。最新mainを取り込み済み。F12の追加コードは取り込まない。
- Web：`http://127.0.0.1:47310/login`、API：`http://127.0.0.1:47311`。
- Auth：既存`.env`に設定されたクラウドSupabase。公開設定取得はHTTP 200、Googleは無効・メールは有効だった。
- アプリDB：`koko-social-test-db`内の新規`koko_auth_verification`。スキーマ`0009_activity_posts`。
- 既存`karno` DBは`0005_protect_api_tables`だったため、変更せず分離した。クラウドSupabaseのDBも変更していない。認証をクラウド、アプリデータをローカルDBに置く検証であり、クラウドDB接続確認とは別。
- 架空団体と招待コードを作成済み。値はGit対象外の`.env.auth-verification`のみへ保存。招待コード・トークンは文書やチャットに転載しない。

## 起動方法

Docker Desktopを起動し、リポジトリ直下のPowerShellで実行する。依存のインストールは既存環境を使う。

```powershell
docker start koko-social-test-db
$env:DATABASE_URL='postgresql+psycopg://koko_test:koko_test@127.0.0.1:47324/koko_auth_verification'
$envFile=(Join-Path (Get-Location) '.env').Replace('\','/')
uv run --frozen --env-file $envFile --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 47311
```

上記DB認証情報は既存のローカル検証用固定値。実環境用の資格情報ではない。uvへ渡すパスはWindowsのバックスラッシュが起動環境で失われるため、スラッシュへ変換する。

別のPowerShellで、`.env`のSupabase設定をプロセス内だけWebへ渡す。

```powershell
foreach ($line in Get-Content .env) {
  if ($line -match '^SUPABASE_URL=(.*)$') {
    $env:VITE_SUPABASE_URL=$matches[1].Trim().Trim('"').Trim("'")
  }
  if ($line -match '^SUPABASE_PUBLISHABLE_KEY=(.*)$') {
    $env:VITE_SUPABASE_PUBLISHABLE_KEY=$matches[1].Trim().Trim('"').Trim("'")
  }
}
node node_modules/vite/bin/vite.js --config apps/web/vite.config.ts apps/web --host 127.0.0.1 --strictPort
```

`.env`自身は変更しない。自動APIテストにはこの認証検証DBを指定しない。DBテストは架空データを作成・削除するため、別の専用DBを使う。

## 残る認証設定と手動確認

ユーザーがメール認証の追加を指示。通常ログイン画面にもメールリンクを追加し、Googleと併設した。パスワード方式は追加しない。以下の実メール確認は本人の操作待ち。

Googleを使う場合は、Google OAuthクライアントとSupabaseのGoogle provider設定が必要。Google側には当該Supabaseのcallback URLを設定し、Supabase側には実際に使うWebの`/login`を戻り先として許可する。今回のWebは`http://127.0.0.1:47310/login`であり、`localhost`とは別のURLなので一致を確認する。クライアント秘密値はチャットやリポジトリへ書かない。

1. Google設定後、実際に使うブラウザからログインする。アカウント選択や同意は本人が行う。
2. 未所属なら`.env.auth-verification`の招待コードで架空団体に参加する。
3. 架空の表示名を登録し、ホームへ進む。
4. 架空の本文・任意タグで投稿する。
5. 再読み込み後も所属・表示名・投稿が残るか確認する。
6. ログアウトしてログイン画面へ戻ることを確認する。

メール方式では/loginにメールアドレスを入力し「ログインリンクを送る」を押す。受信したリンクを送信時と同じブラウザで開き、手順2以降へ進む。Supabaseの送信設定によって宛先や頻度に制限があるため、未着や送信失敗ならprovider・SMTP設定・レート制限を確認する。実メールの送信やテスト利用者の作成はまだ行っていない。

## 確認結果

- Web経由の`GET /api/health`：200。
- 未認証の`GET /api/v1/me`：401。
- 実Supabaseに対する無効トークンでの`GET /api/v1/me`：401。
- 型チェック・Web10テスト：成功。
- Plasmicを含む`pnpm build`：成功。既存の循環依存等の警告はあるが、ビルド失敗なし。
- main相当のAPI183件：別の専用DBで成功、skipなし。
- F12 `9ebd4f1`：mainへ取り込まず隔離コピーでAPI223件を再実行、成功、skipなし。所有者/団体/非公開情報の制限、会話保持削除、同時操作を差分レビューした範囲で、新たな修正必須の不具合は発見していない。実認証・画面結合の成功を意味しない。
- 追加BEはpush済み・未PR・main未マージ。今回の検証にF12の0010は不要で、認証検証DBには適用していない。
- メール認証の実操作後、APIアクセスログでGET /me 200、招待参加200、プロフィール保存200、投稿作成201、一覧再取得200、いいね追加/解除200を確認。専用検証DBには利用者1件・有効所属1件・初期設定済み1件・投稿1件を確認した。メール認証→Bearer検証→招待→表示名→投稿保存の接続を確認済み。個人情報やトークンは取得していない。
- Googleログイン、複数利用者/別団体、クラウドSupabase DBへのアプリデータ保存、デプロイ環境での通しは未確認。

Web/APIは確認を続けられるよう起動したまま。終了時は各ターミナルで`Ctrl+C`、DBは必要に応じて`docker stop koko-social-test-db`。データやvolumeは削除しない。
