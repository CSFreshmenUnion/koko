# フロントエンド仕様

更新: 2026-12-18。React 19 + TypeScript + Vite、Storybook、Vitest/Testing Library、Playwright。現在地は [status.md](status.md)。

## mainの画面

| 画面 | 状態 | 接続 |
| --- | --- | --- |
| /login | Googleログインとメールリンク、読み込み/失敗/再試行。ローカルメールモードは専用案内 | Supabase Auth |
| /onboarding | 招待コード、表示名、保存後ホーム | /me、/organizations/join、PATCH /me |
| / | 泡一覧、検索/タグ、いいね、追加読み込み、停止/再開、詳細ダイアログ | GET /posts、PUT/DELETE /posts/{id}/like |
| /posts/new | 本文・任意タイトル・タグ、入力保持、投稿後にホーム | POST /posts |
| /preview/home | 開発限定の同じUI・架空データ、プレビュー内投稿/戻る/サイドバー | 実認証/DBを使用しない。投稿は再読込で消える |

詳細ダイアログは取得済み一覧データを表示する。返信は件数のみで、会話一覧/入力・関連候補は未接続。直接の /posts/{id} 専用表示、アカウント/設定/いいね一覧/フォロー/編集削除も未実装。プロフィール画像の代わりに表示名の先頭文字を表示している。

## 認証と状態

同じ利用者のトークン更新は画面状態を維持し、リクエストは最新トークンを使う。401は1回の更新を試し、復帰不可ならログイン。NOT_MEMBERの403は所属を再取得する。ログアウト/利用者切替では旧利用者の表示を残さない。Supabase設定なしでは接続設定が必要と表示する。

送信中は二重操作を防ぎ、失敗時は入力を保持、取得失敗は再試行、空/検索該当なしを分ける。375px幅・キーボード・prefers-reduced-motionへ対応する。

## 残る画面接続

- #30: GET /posts/{id}・/replies、POST /postsのreplyToIdで会話を接続。直接の返信先/元投稿へ移動する。
- #31: GET /posts/{id}/relatedのreason.commonTagsを表示。0件/失敗でも会話は使える。
- #44/#46/#48: F12のアカウント/いいね/フォロー/編集削除。F12コードはまだmainにないので、[F12仕様](features/F12-account-social-management.md) と [専用JSON例](samples/f12-pending/README.md) を使用する。
- F12ではMe.idとauthor.idで本人判定。isDeletedは空本文の削除済み表示。編集/削除後に詳細・会話件数・関連・いいね一覧を再取得する。

画面の配置/最終URLは #18、共通導線は #38。初期モックのメール/パスワード登録、画像アップロード、通知等を採用済みと扱わない。
