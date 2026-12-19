# 2人で会話が続くかの確認（Issue #32）

この文書は実施時点の検証履歴。現在はmain 76c1ad4・クラウド0013・API350/Web90/E2E42件まで更新済み。[現在地](status.md)を優先し、当時の未マージ/移行前表記を現状と扱わない。実OAuthは未確認。

確認日 2026-12-18、origin/main 0210dbc から分岐。実API（FastAPI）と一時PostgreSQLを使用。
Supabase Authは `apps/api/app/auth.py` と同じ `/auth/v1/user` 応答を返すローカルの代役で置き換えた。本番コードは変えていない。

## 結果

| 項目 | 方法 | 結果 |
|---|---|---|
| Aの投稿をBが読める | pytest / Playwright | 成功 |
| 関連理由→返信→返信への返信→最初の投稿へ戻る | pytest（API） | 成功。画面は返信・関連UIがmainに未実装のため未確認 |
| 再取得後も投稿・返信・いいねが残る | pytest / Playwright（再読み込み） | 成功 |
| 別団体のCは一覧・検索で見えず、詳細といいねが404 | pytest / Playwright | 成功 |
| 通信失敗時に再試行できる、0件で壊れない | Playwright | 成功 |
| 375px幅で横にはみ出さない、Enterで詳細を開き閉じるに焦点、Escで閉じる | Playwright | 成功 |
| プロフィール、一覧、フォロー、編集・削除 | — | 未実装のため未確認 |
| 実Supabase・Googleログイン・デプロイ先 | — | 環境がないため未確認 |

見つかった不具合: なし。気づいた点として、泡が常に動くためマウスクリックは安定せず、テストではEnterで開いている。

## 再実行

- API: `cd apps/api && TEST_DATABASE_URL=... uv run --frozen pytest tests/test_two_user_conversation.py`
- 画面: `e2e/two-user.spec.ts` は `TWO_USER_E2E=1` のときだけ動く。先に次を起動する。
  - API: `SUPABASE_URL=http://127.0.0.1:47521 SUPABASE_PUBLISHABLE_KEY=任意 SUPABASE_LOCAL_EMAIL_AUTH=true DATABASE_URL=...` で uvicorn を 47522 番で動かす。
  - Web: `API_PROXY_TARGET=http://127.0.0.1:47522 VITE_SUPABASE_URL=http://localhost:47521 VITE_SUPABASE_PUBLISHABLE_KEY=任意` で vite を動かし、`PLAYWRIGHT_BASE_URL` にそのURLを渡す。
  - 認証の代役はspec内で47521番に立つ。招待コードはspec内で `app.invitations` を呼んで作る。

## 最終チェック

`pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm test`（10件）、`pnpm build` は成功。API pytestは185件成功。
