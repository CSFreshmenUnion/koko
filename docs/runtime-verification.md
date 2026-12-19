# 通常環境の起動・疎通確認

2026-12-19 13:30頃、main `42720ae`。コード変更・クラウドDB書き込み・Auth設定変更なしで確認した結果。

## 起動先

- ログイン：<http://127.0.0.1:47310/login>
- 所属一覧：<http://127.0.0.1:47310/organizations>（未ログインならログインへ）
- 架空プレビュー：<http://127.0.0.1:47310/preview/home>
- API仕様：<http://127.0.0.1:47311/api/docs>

以下は当時の起動記録。最新main `430d673` の現状確認では47310/47311の待受はなく、現在起動中という意味ではない。APIは既存のSupabaseクラウドDBに接続する。ローカルURLでも実データ環境であるため、テストデータの投入先と混同しない。

## 結果

| 確認 | 結果 |
| --- | --- |
| DBスキーマ/TLSの読み取り検査 | readiness OK、remote TLS active |
| Web経由GET /api/ready | 200、database/schemaともok |
| 未認証のaccount/所属一覧/団体投稿API | 3件とも401 |
| Supabase採用方式 | メール/Google/Discord/GitHub/Slackがenabled、既存CLIの読み取りのみ |
| OAuth開始 | Google→accounts.google.com、Discord→discord.com、GitHub→github.com、Slack→slack.comへ302。Client IDあり、Discordは数値形式 |
| 未認証/organizations | /loginへ遷移 |
| PC1280px・スマホ375px | ログイン/架空プレビューとも横はみ出しなし、OAuth4ボタン表示、pageerrorなし |

OAuthは開始時のリダイレクトだけを確認。外部の同意・callback・所属一覧への復帰を確認した意味ではない。Googleでの実確認はユーザー操作待ち（#57/#99）。実認証での複数人通し（#100/#127）も残る。

## 再起動の目安（Windows PowerShell）

まず47310/47311の既存プロセスを確認し、起動中なら重複起動しない。API用とWeb用の2つのターミナルを使う。

APIはリポジトリのapps/apiから実行する。

```powershell
uv run --env-file ../../.env uvicorn app.main:app --host 127.0.0.1 --port 47311
```

Webはリポジトリルートから、.envの公開設定だけを渡して実行する。値を画面へ出力しない。

```powershell
$webSettings = @{}
Get-Content -LiteralPath .env -Encoding UTF8 | ForEach-Object {
  if ($_ -match '^([A-Z_]+)=(.*)$') {
    $webSettings[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
  }
}
$env:VITE_SUPABASE_URL = $webSettings['SUPABASE_URL']
$env:VITE_SUPABASE_PUBLISHABLE_KEY = $webSettings['SUPABASE_PUBLISHABLE_KEY']
$env:VITE_AUTH_PROVIDERS = 'google,discord,github,slack_oidc'
$env:API_PROXY_TARGET = 'http://127.0.0.1:47311'
& node_modules/.bin/vite.cmd apps/web --host 127.0.0.1 --port 47310 --strictPort
```

## ローカルの予備素材

Git対象外の`.env.cloud-backup/demo-artifacts/`へログイン/プレビューのPC・スマホ画像、smoke-report.json、preview-only-demo.webmを保存。録画は外部APIを遮断した架空プレビューでの表示切替と検索操作であり、ログインやクラウド保存の成功証拠にはしない。

資料/録画に秘密値や実利用者情報は含めていない。通常サービスは利用できる状態を保ち、外部公開は保留を維持する。
