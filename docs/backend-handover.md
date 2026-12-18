# バックエンド引継ぎ

最新の引継ぎは[antigravity-handover.md](antigravity-handover.md)。全体の現在地は[status.md](status.md)。

## 稼働中

F13のPR #123はmain e89c0faへマージ済み。クラウドpublicは0012まで移行済み。複数団体・全体をひな形とする団体プロフィール・団体URLが利用できる。既存14テーブル保持、profileコピー、RLS/TLS、ready200を確認。Web47310/API47311は通常利用のため稼働中。

API299/Web73、型/全体ビルド、E2E26件skipなしとGitHub CIが成功。実OAuthの完了・インターネット公開は別の残作業。古い0011専用ブランチの内容はF13に含まれる。

## 次の作業

[F14](features/F14-organization-administration.md)の団体作成・コード・作成者/指定管理者を実装する。権限と既存団体へのowner割当1組はユーザー承認済みだが、コード・DB・UI・割当は未実施。正確なIDは共有rootのGit対象外JSONを参照し、実データをテストに使わない。

## 制約

- DB削除禁止。既存データとバックアップを保持し、クラウドへpytestを向けない。
- 認証設定やAPIのキーは.env系から読み込み、値を出力/コミットしない。
- worktreeのnode_modulesは共有元へのjunctionを含むため再帰削除しない。
- Issueの作成/本文/状態変更は先に要約を承認してもらう。FE/BEで区分し、個人へ勝手に割り当てない。
