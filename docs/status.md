# 現在の実装・検証状況

更新：2026-12-19。全体構成・仕様一覧は [README.md](README.md) を参照。

| 対象 | 現在地 |
| --- | --- |
| main | PR #137（`47b0095`）までマージ済み（PR #125 F14・PR #126 クラウド記録同期・PR #129 `#95/#97/#98`・PR #135 BE契約統一/決定性・PR #137 UX仕上げ/デモ台本を含む）。共有ローカル `main` も更新済み |
| F13 | 複数所属、全体自動設定→団体プロフィール初期コピー/独立編集、所属一覧、団体URL、2タブ分離/全タブログアウトが利用可能 |
| クラウドDB | `0013_organization_admin` まで適用済み。移行前バックアップ取得・15テーブルの元データ照合・RLS/TLS確認済み |
| 通常アプリ | Web47310/API47311を最新mainで再起動。Web経由`/api/ready`は200で`database=ok`/`schema=ok`、未認証`/account`は401、OpenAPIにF14エンドポイント反映済み |
| 認証 | メール/Google/Discord/GitHub/Slack 5方式すべてSupabase Authで有効・ローカル`47310`戻り先2件登録済みを確認。実OAuthのブラウザ完了確認は別の残作業 |
| F14団体作成・管理 | 共通画面で団体作成（`/organizations/new`）・コード発行/再発行・固定作成者/指定管理者（`/orgs/:id/admin`）が稼働中 |
| 既存団体の作成者 | 承認済み1組を `0013` 適用後の同一トランザクションで設定・`memberships.role=admin` 更新済み（他レコード・元データの整合性確認済み） |
| GitHub Issue | BE完了8件（`#95/#97/#98/#112〜#116`）を CLOSED。残り14件（FEフォローアップ/受入 `#57/#106/#117〜#121/#127`、実OAuth/複数人 `#99/#100`、公開保留 `#101`、P2ページング `#90〜#92`）を OPEN（[issues-summary.md](issues-summary.md)） |
| 公開デプロイ | ユーザー指示により本番サーバーのホスティング公開は一旦保留（ローカル画面47310/47311＋クラウドDB構成を維持） |
| 監査P2整備（#95/#97/#98） | リモートDB TLS検証ガード＋`--check-tls`、Auth 16並列耐性検証、100人規模ローカルSQL性能計測（全p99＜125ms）をPR #129で実装・計測済み（[benchmarks.md](benchmarks.md)） |

## 検証済み

PR #137（`47b0095`）：Web 単体テスト **13ファイル・79件**（コミュニティ一覧フォールバック再試行・団体管理再試行/a11y・プロフィール再試行テスト追加）、型チェック・本番ビルド（`tsc --noEmit && vite build`）、モバイル375pxプロフィール編集 E2E（`e2e/home.spec.ts`）、および PR #135（`e351bfc`）における API **350件（skip なし、`koko_latest_test` / `REQUIRE_DB_TESTS=1`）**・OpenAPI 全74操作422ゼロ検証・Markdown リンク切れ0件・GitHub Actions CI（`api`/`verify`）成功。

PR #129（`46525fc`）：API 321件（skip なし、`#95` リモートTLS検査・`#98` Auth 16並列/障害試験追加後）、Web 型チェック・単体 76件・本番/Storybookビルド、Playwright E2E 全 27件（1ワーカー・skip なし）、専用ローカルDB 100人規模ベンチマーク（全p99＜125ms）、GitHub Actions CI（`api`/`verify`）成功。

PR #125（`4c58e76`）：API 305件（skip なし、専用ローカルDB `koko_latest_test` 上で `0013` 適用・巻戻し・再適用含む）、Web 型チェック・単体 76件・本番ビルド、Playwright E2E 全 27件（`organization-admin.spec.ts` 含む 1ワーカー・skip なし）、GitHub Actions CI（`api`/`verify`）成功。

クラウド反映（Stage 2）：事前バックアップ `cloud-before-f14-20261218T153940Z.dump`（`pg_restore --list` 検証済み）取得後に `0013_organization_admin` 適用、15テーブルの元列件数/SHA-256照合一致、承認済み1組の作成者/管理者割当後の他行・非role列照合一致、RLS/TLS維持、および再起動後 `127.0.0.1:47310` 経由 `/api/ready` 200 を確認。実データ DB へ pytest は実行していない。

PR #123/main（e89c0fa）では API299/Web73、型・全体ビルド、E2E全26件成功、クラウド 0012 適用・元テーブル照合完了。実ユーザーの実OAuth完了確認とは区別する。

## 次の作業

1. `#99`/`#100` の実 OAuth ブラウザログイン・実認証複数ユーザー通し確認（`#101` 公開デプロイは現在保留）。
2. FE 関連の OPEN Issue（`#57/#106/#117〜#121/#127`）および別メンバー作成の OPEN PR（`#128, #130〜#134, #136`）のレビュー・マージ後のクローズ確認。

DB削除禁止・秘密値非掲載・クラウドpytest禁止。rootの未追跡frontend-tasks.mdを保持。起動中の通常サービスを引継ぎだけで止めない。
