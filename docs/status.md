# 現在の実装・検証状況

更新：2026-12-19。[Antigravity引継ぎ](antigravity-handover.md)を最初に参照。

| 対象 | 現在地 |
| --- | --- |
| main | PR #125（F14）をマージ済み（`4c58e76`）。共有ローカルmainも更新済み |
| F13 | 複数所属、全体自動設定→団体プロフィール初期コピー/独立編集、所属一覧、団体URL、2タブ分離/全タブログアウトが利用可能 |
| クラウドDB | `0013_organization_admin` まで適用済み。移行前バックアップ取得・15テーブルの元データ照合・RLS/TLS確認済み |
| 通常アプリ | Web47310/API47311を最新mainで再起動。Web経由`/api/ready`は200で`database=ok`/`schema=ok`、未認証`/account`は401、OpenAPIにF14エンドポイント反映済み |
| 認証 | メール/Google/Discord/GitHub/Slack有効。DiscordのClient IDも修正済み。実OAuthの完了確認は別の残作業 |
| F14団体作成・管理 | 共通画面で団体作成（`/organizations/new`）・コード発行/再発行・固定作成者/指定管理者（`/orgs/:id/admin`）が稼働中 |
| 既存団体の作成者 | 承認済み1組を `0013` 適用後の同一トランザクションで設定・`memberships.role=admin` 更新済み（他レコード・元データの整合性確認済み） |
| GitHub Issue | #112〜#121はOPEN維持。F13稼働済みへの本文更新/クローズは次回要約承認後。F14 Issueは未作成 |
| 公開デプロイ | Web/APIのインターネット公開は未実施。現在使えるのはローカル画面＋クラウドDB |

## 検証済み

PR #125（`4c58e76`）：API 305件（skip なし、専用ローカルDB `koko_latest_test` 上で `0013` 適用・巻戻し・再適用含む）、Web 型チェック・単体 76件・本番ビルド、Playwright E2E 全 27件（`organization-admin.spec.ts` 含む 1ワーカー・skip なし）、GitHub Actions CI（`api`/`verify`）成功。

クラウド反映（Stage 2）：事前バックアップ `cloud-before-f14-20261218T153940Z.dump`（`pg_restore --list` 検証済み）取得後に `0013_organization_admin` 適用、15テーブルの元列件数/SHA-256照合一致、承認済み1組の作成者/管理者割当後の他行・非role列照合一致、RLS/TLS維持、および再起動後 `127.0.0.1:47310` 経由 `/api/ready` 200 を確認。実データ DB へ pytest は実行していない。

PR #123/main（e89c0fa）では API299/Web73、型・全体ビルド、E2E全26件成功、クラウド 0012 適用・元テーブル照合完了。実ユーザーの実OAuth完了確認とは区別する。

## 次の作業

1. #99/#100/#101の実OAuth・実認証複数人・公開環境確認を継続。
2. #112〜#121およびF14に関するGitHub Issue整理・クローズは要約承認後に実施。

DB削除禁止・秘密値非掲載・クラウドpytest禁止。rootの未追跡frontend-tasks.mdを保持。起動中の通常サービスを引継ぎだけで止めない。
