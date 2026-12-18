# バックエンド引継ぎ

F13進捗：#112〜#121はfeat/multi-organizationで実装・検証済み。API299/Web73・型/全体ビルド、E2E全26件、保持移行と危険な巻戻し拒否を確認。PRレビュー・main反映・クラウド0011/0012移行・実OAuthは未実施でOPEN維持。承認済みの10件の進捗本文を反映済み。


現在地は[status.md](status.md)。契約は[api.md](api.md)、[database.md](database.md)、[F12](features/F12-account-social-management.md)。

## 実装場所

- 最新確認：main fdee73b。PR #105で関連度・コミュニティ集約API、PR #110でDB障害JSON化・readiness・SQL/ロック期限・テストDB保護・追跡ログ、PR #109でコミュニティ画面を追加。いずれもマージ済み。
- Google認証の設定も有効化済み。APIコード変更は不要で、実ブラウザでのOAuth成功は別途確認する。FEコミュニティ表示はPR #109でmain反映済み。#106の受入確認は残る。

- main cc640b1：F12/9ebd4f1と0010を取り込み済み。プロフィール別投稿/本人いいね、フォロー、本人編集/会話保持削除の追加PRは不要。
- PR #79（feat/backend-auth）：通常メールリンク、クラウド用Compose、app.auth_setup、追加テストと設定手順。main反映済み。
- クラウドSupabase DB：0010適用済み。ルート.envのDATABASE_URLで現在のローカルAPIが接続する。秘密値を文書に書かない。
- 認証ブランチは共有mainを変更しないため.env.cloud-backup/auth-worktreeで作業。node_modulesは元workspaceへのjunctionを含むので、片づけ時にリンク先を辿って削除しない。

## 確認済みと未確認

PR #79統合版でAPI262件・skipなし、Web38件、型・Webビルド成功。DBテストは専用ローカルDB。メール認証1人の通しとクラウドへの限定保存確認は成功。Discord/GitHub/Slackは設定有効だが各社実ログインは未確認、Googleは設定有効化済み・実ログイン未確認。Apple/Azure保留、X/Spotify削除。

## 次の作業

F13の追加は[仕様](features/F13-multi-organization.md)と[Issue #112〜#121](multi-organization-issues.md)を読む。全体プロフィールは団体参加時のひな形で、団体別の変更を独立保持する。機能ブランチ実装済みだがmain未反映のため、現行の単一所属APIと混同しない。最新ローカルAPI290/Web68件の検証結果と既知E2E停止は[tests.md](tests.md)を参照。

1. PR #79はdfba3d0でmain反映済み。チームの起動環境と秘密設定を最新mainに合わせる。
2. #7/#57でログインボタンを接続し、実OAuthと実認証複数利用者の通しを確認する。
3. 公開デプロイとUI改善を行う。各環境で接続先・コード・DBリビジョンを一致させる。

## 制約

- DB削除禁止。既存データとバックアップを保持する。
- クラウドDBへpytestを実行しない。API用ロールとRLSを維持し、匿名クライアントへ直接DB権限を追加しない。
- app.auth_setupは既定で読み取り専用、反映は--applyのみ。管理トークンや各社secretを出力/コミットしない。
- メールのクラウド利用と開発用SUPABASE_LOCAL_EMAIL_AUTHを混同しない。
- 詳細：[cloud-database.md](cloud-database.md)、[auth-providers.md](auth-providers.md)、[mvp-verification.md](mvp-verification.md)。
