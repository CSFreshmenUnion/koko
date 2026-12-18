# 現在の実装・検証状況

F13の実装PR：[#123](https://github.com/CSFreshmenUnion/koko/pull/123)。main未反映・クラウド未移行。変更は機能ブランチでレビュー可能。

更新：2026-12-18。確認対象mainはfdee73b。実装・外部設定・未実装仕様を区別する。

| 対象 | 現在地 |
| --- | --- |
| 既存MVP/F12 | 投稿・返信・関連・いいね・フォロー・編集削除と団体内プロフィールをmain実装済み。現在のDB/認可は1人1団体 |
| PR #79 | main反映済み。通常メールリンクと管理Auth設定CLI・クラウド接続設定 |
| PR #105/#109 | 関連度API・コミュニティ集約とFE接続がmain反映済み。#106はOPEN、全受入完了とは扱わない |
| PR #110 | 障害JSON、readiness、SQL/ロック期限、テストDB保護、診断ログをmain反映済み |
| UI改善 | #56/#59〜#78はCLOSED、関連PRがmain反映済み |
| Supabase DB | クラウド0010・RLS有効。現行ローカルAPIから接続。DB削除禁止 |
| 認証設定 | メール/Google/Discord/GitHub/Slack OIDC有効。Discordの古いClient IDも修正・管理設定一致確認。メール実ログインは確認済み、OAuth実ログインは未確認 |
| F13 | 複数所属・別タブ別団体・全体をひな形とする団体プロフィールを仕様化。#112〜#121登録済み、BE/FEはfeat/multi-organizationで実装・ローカル検証済み。main未反映、クラウド未移行 |
| 公開環境 | 未デプロイ。ローカルURLが使えることとは区別する |

## 最新のローカル検証

main fdee73bで型・全体ビルド成功、Web68件（Node 24組み込みwebstorage無効化が必要）、API290件・skipなし。独立Chromiumのプレビュー表示/投稿/375px、profile-leave 1件成功。home.spec.ts構文エラーとauth-navigation.spec.ts重複タイトルで一部E2Eは実行前停止。実OAuth・実認証の複数人通しは未実施。詳細は[tests.md](tests.md)。

## 次の作業

1. 現行の実OAuth/複数人/公開環境を#57/#99〜#101で確認。
2. F13はユーザーがAPI/DB契約を確定済み。機能ブランチのレビュー・CI、main反映とクラウド移行を残す。
3. 0011制約検証をF13ブランチへ取り込み済み。0012が複数団体移行。クラウドは0010のままで、main反映後の移行工程を別途行う。

実データのあるクラウドDBへpytestを向けない。秘密値は文書に書かない。[Issue一覧](issues-summary.md)、[クラウドDB](cloud-database.md)、[認証設定](auth-providers.md)。
