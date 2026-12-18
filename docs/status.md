# 現在の実装・検証状況

更新：2026-12-18。[Antigravity引継ぎ](antigravity-handover.md)を最初に参照。

| 対象 | 現在地 |
| --- | --- |
| main | PR #123はMERGED、コードe89c0fa。共有ローカルmainも更新済み |
| F13 | 複数所属、全体自動設定→団体プロフィール初期コピー/独立編集、所属一覧、団体URL、2タブ分離/全タブログアウトが利用可能 |
| クラウドDB | 0012_multiple_organizationsまで適用済み。0011も含む。移行前バックアップ、既存14テーブルの元列の件数/ハッシュ一致、プロフィールコピー、RLS/TLS確認済み |
| 通常アプリ | Web47310/API47311を最新mainで起動。Web経由/api/readyは200でdatabase/schema=ok、未認証/accountは401。通常操作は実クラウドへ保存される |
| 認証 | メール/Google/Discord/GitHub/Slack有効。DiscordのClient IDも修正済み。実OAuthの完了確認は別の残作業 |
| F14団体作成・管理 | BE（`account.py`/`organization_admin.py`/`0013_organization_admin`）とFE（`/organizations/new`・`/orgs/:id/admin`）を実装・専用ローカルDB/Web/E2E検証済み。クラウド適用は次工程 |
| 既存団体の作成者 | ユーザーが1組を明示承認済み。Git対象外のowner-assignment JSONに保存。クラウド0013適用後に所属を再確認して設定（次工程） |
| GitHub Issue | #112〜#121はOPEN維持。F13稼働済みへの本文更新/クローズは次回要約承認後。F14 Issueは未作成 |
| 公開デプロイ | Web/APIのインターネット公開は未実施。現在使えるのはローカル画面＋クラウドDB |

## 検証済み

F14実装ブランチ：API 305件（skip なし、専用ローカルDB `koko_latest_test` 上で `0013` 適用・巻戻し・再適用含む）、Web 型チェック・単体 76件・本番ビルド、Playwright E2E 全 27件（`organization-admin.spec.ts` 含む 1ワーカー・skip なし）成功。実データDBへの pytest やクラウド書き込みは未実施（次工程）。

PR #123/main（e89c0fa）では API299/Web73、型・全体ビルド、E2E全26件成功、クラウド 0012 適用・元テーブル照合完了。実ユーザーの実OAuth完了確認とは区別する。

## 次の作業

1. F14 PR の CI 確認・main マージ後、クラウドバックアップ取得 → 旧サービス停止 → クラウド 0013 適用 → 承認済み既存作成者1組の割当 → 最新 main で Web/API 再起動・`/api/ready` 確認を実施する（Stage 2）。
2. #99/#100/#101の実OAuth・実認証複数人・公開環境確認は別途継続。

DB削除禁止・秘密値非掲載・クラウドpytest禁止。rootの未追跡frontend-tasks.mdを保持。起動中の通常サービスを引継ぎだけで止めない。
