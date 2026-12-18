# フロントエンド仕様

更新: 2026-12-18。React 19 + TypeScript + Vite、Storybook、Vitest/Testing Library、Playwright。現在地は [status.md](status.md)。

## mainの画面

| 画面 | 状態 | 接続 |
| --- | --- | --- |
| /login | Googleログイン、開発時のみメールリンク、読み込み/失敗/再試行 | Supabase Auth |
| /onboarding | 招待コード、表示名、保存後ホーム | /me、/organizations/join、PATCH /me |
| / | 泡一覧、検索/タグ、いいね、追加読み込み、停止/再開、詳細ダイアログ | GET /posts、PUT/DELETE /posts/{id}/like |
| /posts/new | 本文・任意タイトル・タグ、入力保持、投稿後にホーム | POST /posts |
| /me、/members/:id、/settings | プロフィール閲覧/編集、元の投稿/返信/本人いいね一覧、フォロー | GET/PATCH /me、/members/{id}。一覧・フォローは追加バックエンド9ebd4f1 |
| /members/:id/following・/followers | フォロー中/フォロワー一覧 | 追加バックエンド9ebd4f1 |
| /preview/home | 開発限定の同じUI・架空データ、プレビュー内投稿/戻る/サイドバー | 実認証/DBを使用しない。投稿は再読込で消える |

詳細パネルで会話の取得/返信送信、関連候補、本人の編集/削除を行える（実環境確認待ち）。直接の /posts/{id} 専用表示は未実装。プロフィール画像の代わりに表示名の先頭文字を表示している。

## 認証と状態

同じ利用者のトークン更新は画面状態を維持し、リクエストは最新トークンを使う。401は1回の更新を試し、復帰不可ならログイン。NOT_MEMBERの403は所属を再取得する。ログアウト/利用者切替では旧利用者の表示を残さない。Supabase設定なしでは接続設定が必要と表示する。

送信中は二重操作を防ぎ、失敗時は入力を保持、取得失敗は再試行、空/検索該当なしを分ける。375px幅・キーボード・prefers-reduced-motionへ対応する。

## 残る確認

- #30/#31/#44/#46/#48: 画面は実装済み。F12系は追加バックエンド9ebd4f1がmainに入ってから実環境で確認する（[F12仕様](features/F12-account-social-management.md)）。

画面の配置/最終URLは #18、共通導線は #38。初期モックのメール/パスワード登録、画像アップロード、通知等を採用済みと扱わない。
