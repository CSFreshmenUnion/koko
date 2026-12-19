# 議事録・AIチャット引継ぎ

## 運用ルール

- 作業開始時に、この運用ルール、全記録のうち `[重要]` が付いた有効な項目、最新の記録10件を読む。必要な背景は参照先や過去の記録から補う。
- 1件は `### 記録ID` から始まる一まとまり。新しい記録を上に追加し、IDは増加させる。テンプレートは件数に含めない。
- 意味のある相談・作業の区切りに、意見案、変更案、合意、未決事項、実施結果、次に必要な作業を記録する。同じ内容を会話ごとに重複追加しない。
- 日付、区分、発言者または根拠、内容、仕様への反映状況を明記する。AIの提案をユーザーやチームの合意として扱わない。
- 毎回参照する必要のある方針・制約・前提には `[重要]` を付ける。単なる案を重要扱いする場合も、提案であることを明記する。
- 重要項目が変更・撤回されたら、旧項目に後継IDと失効を記し、旧見出しの `[重要]` を外す。変更理由は新しい記録に残す。
- この文書は検討経緯の引継ぎ。実装仕様の確定には既存のSDD手順を使う。正式仕様と食い違う場合は差分を明記し、勝手に実装しない。
- 秘密情報や個人情報を追加しない。

## 記録

### 071 全PR統合・追加不具合修正・Cloudflare Web公開

- 日付 — 2026-12-19
- 根拠 — ユーザーの全PR統合、Cloudflare公開、対応可能Issue修正、簡略テスト・時間制限の指示。
- 実施 — 13PRをGitHub main `16e89fc` に統合しCI成功。追加#669は競合を解消しローカル `824c6db` へ統合。#533のサイドバー経由未保存確認、#647の開いたドロワーのPC幅切替、#642の空名Avatarを修正し回帰確認。
- 検証 — Web133/API396件成功、変更箇所45件と#533/#647/#642の回帰成功。型・Web本番ビルド・Docker全体ビルド成功。ブラウザ20件成功、設定依存32件skip。クラウドDBへのpytest・秘密値コミットなし。
- 公開 — `https://koko.kurimogo.dev` のWeb公開・200確認。Supabase設定未提供・Tunnel認証未完了のため実ログイン/公開APIは未完了。
- 障害 — #669のpush時にGitHubが「Repository is disabled」403を返した。追加変更をコミットし、再試行で `2ab18ee` までpush成功。予備バンドルを `/tmp/koko-unpushed-20261219.bundle` に保存。Issue本文・状態は変更していない。


### 070 [重要] 他AI反映後のmainを確認し、現在地と過去の検証記録を整理

- 日付 — 2026-12-19
- 根拠 — ユーザーの現状把握・文書最新化の指示。
- 確認 — main `430d673`（PR #463まで）。F15はPR #155・記録069でマージ/クラウド0014適用済み。以降、話題別バブル/演出/投稿カルーセル（#151/#160）、F16活動量ランキング（#161）、サービス別ログインアイコン（#144）、DEVログイン既定表示（#462）、共有Supabase設定自動読込みとDocker依存同期（#463）を含む。
- 文書 — status/入口/FE/BE/API/DB接続/決定/未決/テスト/タスク/Issue一覧の時点を整理。F16の活動量集計と#139の抽選/独自ポイント案を分離。過去のテスト件数を最新mainの成功として扱わない。
- 現状 — 直前の確認で47310/47311の待受なし。今回はコードテスト・クラウド検査を再実行せず、GitHub Issue/PRも変更していない。旧Issue一覧は棚卸し時点の履歴と明記。
- 保護 — 製品コード・DB・秘密値は無変更。未追跡docs/frontend-tasks.mdを保持。

### 069 [重要] F15 の `main` マージ・クラウド `0014` 移行・通常サービス（`47310`/`47311`）再起動を完了

- 日付 — 2026-12-19
- 根拠 — PR #155 の CI 全通過後のユーザー承認（「よろしく」）。
- 実施 —
  1. PR #155 を `main`（`65e669a`）へ squash merge し、旧 Web/API（`47310`/`47311`）を停止して共有 `main` を同期、`uv sync --frozen --directory apps/api` で `pillow==12.3.0` を導入。
  2. Git 対象外 `.env.cloud-backup/f15-release.py` により事前バックアップ `cloud-before-f15-20261219T071117Z.dump`（`pg_restore --list` 検証済み）を取得し、クラウド DB へ `0014_organization_settings` を適用。
  3. 移行後に全 15 元テーブルの件数/SHA-256 完全一致、`organizations.updated_at` の NULL 0件、`organization_icons` 初期 0件、全 16 テーブルの RLS 有効、TLS 維持を確認（`f15-release-20261219T071117Z.json`）。
  4. 最新 `main` で Web（`47310`）・API（`47311`）を再起動し、Web 経由 `/api/ready` 200（`database=ok`/`schema=ok`）、未認証 `/api/v1/account` 401、OpenAPI の F15 3ルート掲載、`/organizations` 200 を確認。
- 保護 — 実データ DB への pytest・DB 削除・秘密値出力なし。未追跡 `docs/frontend-tasks.md` とバックアップを保持。

### 068 F15（団体プロフィール・非公開アイコン設定）を Codex から引継ぎ、E2E修正・全件検証・文書同期を実施

- 日付 — 2026-12-19
- 根拠 — Codex トークン切れに伴うユーザーからの引継ぎ指示（作成者・指定管理者による編集、PNG/JPEG/WebP・2MB上限アップロード、既存 Supabase PostgreSQL への保存・追加管理キー不要の構成）。
- 実装・修正 —
  1. Codex 実装（`feat/organization-settings`：`0014_organization_settings`、`organization_identity.py`、`organization_settings.py`、`Pillow>=12,<13`、`OrganizationProfileEditor.tsx`、`OrganizationIcon.tsx`、API/Web/E2E テスト、`docs/features/F15-organization-settings.md`）を確認し引継ぎ。
  2. 隔離 Playwright E2E 実行で発見した UI バグ 2件を修正：`OrganizationProfileEditor.tsx` の `<label>` 内包によるアクセシブル名崩れを `htmlFor`/`id` 明示紐付けへ修正、`Sidebar.tsx` / `HomePage.tsx` で管理画面（`managing`）表示中に「ホーム」リンクがクリック不能だった問題を修正。
- 検証 — 専用ローカル PostgreSQL `koko_latest_test`（`0014` 適用済み）上で API **372 passed / 0 skipped**（`REQUIRE_DB_TESTS=1`）、Web **14ファイル・98 passed**、`tsc --noEmit && vite build` 成功、隔離 E2E `e2e/organization-admin.spec.ts` **1 passed (7.2s)**。
- 文書 — `docs/README.md`, `api.md`, `database.md`, `backend.md`, `frontend.md`, `tests.md`, `status.md`, `decisions/decided.md`, 本記録を同期。
- 保護・残工程 — クラウド DB（`0013`）・通常稼働中 Web/API（`47310`/`47311`）・共有 `main`・`.env*`・`docs/frontend-tasks.md`・GitHub Issue は無変更。PR/CI 通過・ユーザー確認後に `main` マージおよびクラウド `0014` 反映（バックアップ・照合付き）へ進む。

### 067 共有Supabaseのチームテスト2アカウント・開発用ログイン・README共有手順

- 日付 — 2026-12-19
- 根拠 — ユーザーの開発用メール/パスワード2件、作成管理者と後参加ユーザー、チーム共通Supabase、README記載の指示。
- 実装 — DEVかつVITE_DEV_PASSWORD_LOGIN=trueだけで既存ログイン画面にパスワード入口を表示。Supabase SDKで認証し、既存の団体認可へ接続。二重送信防止、成功/失敗時の秘密入力消去、本番ビルドへの入口非混入を確認。一般向け登録/パスワード変更は追加しない。
- 準備 — 専用Authアカウント2件を作成し、実Supabaseパスワード認証とブラウザで所属一覧への到達を確認。管理者役は専用団体を作成して固定作成者の管理画面へ到達。参加者役は未所属のまま、後の招待参加に残す。既存ユーザー/団体は変更しない。
- 共有 — 通常READMEへ役割、Docker/ローカル起動、共通接続・テスト順を記載。資格情報/コード/DB接続秘密値はGit対象外.env.team-testの私的README/team.env/web.envへ保存し、3ファイルのteam-share.zipを用意。管理トークン/service_role/OAuth秘密値は共有パッケージに含めない。
- 検証 — 型チェック、Web94件、本番Webビルド、フラグtrueでも本番入口が含まれない検査、Compose共通クラウド設定の検査を実施。Auth導線12件とPKCE/開発用ログイン6件のブラウザ確認。クラウドpytestは行わない。
- 範囲 — 実OAuth4方式や実認証での複数人会話の全受入を完了扱いしない。Issueはこの作業で変更しない。DB削除/既存団体への権限付与なし。

### 066 通常Web/API起動・読み取り疎通とデモ予備素材の準備

- 日付 — 2026-12-19
- 根拠 — ユーザーの「やれることやって」。未決機能・公開保留を追加実装せず、既存機能の利用開始と確認を進めた。
- 実施 — main 42720aeで通常Web47310/API47311を起動。クラウドスキーマ/TLSとready200、未認証3APIの401、5方式有効、4OAuth開始の認証先への302を読み取り確認。PC/375pxのログイン/架空プレビューに横はみ出し・pageerrorなし。
- 予備素材 — Git対象外demo-artifactsへ架空プレビュー画像4枚と短い表示切替/検索録画を保存。外部APIを遮断し、実認証/クラウド保存を示す録画とは扱わない。
- 残作業 — ユーザーはGoogleで実ログインを確認する方式を選択した。成功の報告はまだなく、実OAuth完了や実認証複数人の確認済みとは記録しない。
- 保護 — DB/Auth設定・製品コード・Issueは変更なし。通常サービスは起動を維持。実ユーザートークンを取得せず、秘密値を出力/記録しない。

### 065 全Issue棚卸し・FE/BE資料の統合後同期

- 日付 — 2026-12-19
- 根拠 — ユーザーの「フロントも含めた全部のissueと文書を更新してmainにマージ」と、79件本文整理/6件クローズの要約への明示承認。
- Issue — 全89件を確認し、開発/企画79件をmain 76c1ad4・実装範囲・検証・残作業へ同期。旧受入条件を履歴保持。#106/#117〜#121を完了クローズ、#57/#99/#100/#127は実認証未確認を残しOPEN、#90〜#92/#101は保留、#139は未承認案。相談/テスト10件、題名/担当/ラベルは維持。
- 文書 — status/tasks/issues-summaryと全79件のinventory、README、FE/BE/認証/仕様/テスト/開発環境/デモ/決定/未決・F13等を整理。古い接続待ち/未マージ/クラウド0010の現在扱いを修正。現在の起動状態を過去のready確認と混同しない。
- 根拠検証 — 直前の統合でAPI350/Web90/型・ビルド成功、固定コミットのE2E42件一括成功。今回の文書変更で実OAuth成功やクラウド実認証確認を追加したとは扱わない。
- 反映 — 文書専用ブランチdocs/post-integration-syncでPRを作成し、CI確認後mainへマージする。DB/Auth設定・製品コード・秘密値・未追跡frontend-tasks.mdは無変更。


### 064 全OPEN PRの統合と競合解消・統合検証

- 日付 — 2026-12-19
- 根拠 — ユーザーの「とりあえず全部のPRマージしてほしい」。対象は確認時点の8件（#128/#130/#131/#132/#133/#134/#136/#140）。
- 実施 — 受入テスト、全体プロフィール、招待参加、団体別URL、作者情報更新、タブ状態分離を順に統合。競合は双方の機能と受入テストを保持し、隔離worktreeで解消。最後の #140 に統合後の修正を含め、CI成功確認後にマージする。
- 修正 — 団体プロフィール確認のキャンセル文言を保持。検索タグの正規化、編集リンク、再読込時の会話復元にE2Eを合わせ、所属取得後の副作用はwaitForで検証する。
- 検証 — API350件成功（専用ローカルDB、skipなし）。統合候補のWeb90件・型チェック成功、Web本番ビルド成功。共有mainの全体ビルド（Plasmic/Storybook含む）成功。ブラウザ42項目は修正後の再実行を含む分割検証で全項目成功（認証/ホーム等28件、複数団体4件、団体管理1件、複数ユーザー9件）。実OAuth成功とは区別する。
- 保護 — クラウドDB・Auth設定・秘密ファイルは無変更。未追跡docs/frontend-tasks.mdを保持。Issueの本文・状態はこの作業から直接変更しない（マージに伴うGitHub自動クローズは別）。

### 063 開発ひと段落に伴う各種文書最新化・不要引継ぎ書削除・完了済み BE Issue 整理を実施

- 日付 — 2026-12-19
- 根拠 — ユーザー指示（「開発がひと段落したため、すべての各種文書とissueを更新して、このときにいらない引継ぎ書とかは削除して」）。
- 実施 —
  1. **直前マージ内容の確定**: PR #135（OpenAPI `422` ゼロ化・`JoinOrganizationRequest` `extra="forbid"`・`GET /me` タイムアウト・`matching.py` 決定性・API 350件通過）および PR #137（Copilot UX 改善・再試行導線・a11y・モバイル E2E・Web 79件・デモ台本最新化）を `main`（`47b0095`）へ反映済み。
  2. **不要引継ぎ書の削除**: 役割を終えた一時引継ぎ書 4 ファイル（`docs/antigravity-handover.md`, `docs/backend-handover.md`, `docs/copilot-ux-polish-handover.md`, `docs/pr41-next-steps.md`）を削除し、`docs/status.md` / `docs/README.md` へ集約（未追跡 `docs/frontend-tasks.md` は保持）。
  3. **文書同期**: `README.md`, `status.md`, `issues-summary.md`, `tasks.md`, `cloud-database.md`, `deploy.md`, `tests.md`, `frontend.md`, `decisions/decided.md`, `decisions/open-questions.md` を最新 `main`（`47b0095` / クラウド `0013` / `#101` 保留）へ同期。
  4. **GitHub Issue 更新**: 実装・検証完了済みの BE Issue 8件（`#95, #97, #98, #112〜#116`）を完了コメント付きでクローズし、残る OPEN Issue 14件（FEフォローアップ/受入 `#57, #106, #117〜#121, #127`、実 OAuth/複数人 `#99, #100`、保留中 `#101`、P2 ページング `#90〜#92`）へ進捗同期コメントを反映。
- 保護 — `.env*`・`.env.cloud-backup/`・クラウド DB 実データ・稼働中 Web/API（`47310`/`47311`）・`docs/frontend-tasks.md` は無変更。

### 062 本番サーバー公開の保留方針と BE 監査検証（#95 TLS・#97 100人規模計測・#98 Auth並列耐性）を実施

- 日付 — 2026-12-19
- 根拠 — ユーザー指示（「本番環境のサーバーを保留にしたい」「supabaseなら進めていい」「他にissueとか各種文書見てやれることをやりまくって」、および Copilot 並列作業のための隔離 worktree 分離）。
- 実施 —
  1. 本番サーバー構築（Render 等）は保留とし、ローカルアプリ＋クラウド DB 構成を維持。
  2. `.dockerignore` へ `.env`・`.env.*`・`.env.cloud-backup` を追記し秘密情報のビルドコンテキスト混入を防止。
  3. **#95 リモート DB TLS 検証（`app/db.py`, `test_db.py`）**: `DB_REQUIRE_TLS_REMOTE=1` 時に非ローカル接続先へ `sslmode=require`/`verify-ca`/`verify-full` を必須化（秘密値・ホスト名非出力）し、`python -m app.db --check-tls` CLI を追加。クラウド DB に対し読み取り専用で `--check-schema --check-tls` を実行し `remote TLS active` を確認。
  4. **Supabase Auth 読み取り確認**: 採用 5 方式（メール・Google・Discord・GitHub・Slack）有効および `http://127.0.0.1:47310/login` / `http://localhost:47310/login` の登録済みを無変更で確認。
  5. **#98 Auth 並列遅延・障害耐性（`test_auth_resilience.py`）**: 16 並列の遅延正常応答・401/403/匿名拒否・429/5xx/タイムアウト/破損 JSON の 503 fail-closed と再試行増幅なし（呼出 1 回）を検証。
  6. **#97 100人規模ローカル性能計測（`scripts/benchmark_feed.py`, `docs/benchmarks.md`）**: 専用 `koko_latest_test` へ架空 100人・元投稿 300件・返信 300件を投入・計測後全削除し、一覧/返信/関連/泡コミュニティ/いいね全操作で p99 ＜ 125 ms と `EXPLAIN ANALYZE` を記録。
- 検証 — API **321 passed / 0 skipped**（`REQUIRE_DB_TESTS=1`）、Web 型チェック・**76 passed**・Web/Storybook 両ビルド成功、隔離 Playwright E2E **27 passed / 0 skipped**。Copilot 作業中の共有 `koko/`・`apps/web/src/**`・`e2e/**`・`docs/demo.md`・クラウド実データ・GitHub Issue 状態は一切未変更。

### 061 [重要] F14 のクラウド `0013` 移行・承認済み作成者 1 組設定・サービス再起動を完了（Stage 2）

- 日付 — 2026-12-19
- 根拠 — Codex 引継ぎ（`058`〜`059`）と PR #125 マージ後の継続移行指示。
- 実施 — 旧 Web（47310）・API（47311）を停止し共有 `main` を `4c58e76` へ更新（未追跡 `docs/frontend-tasks.md` 保持）。事前バックアップ `cloud-before-f14-20261218T153940Z.dump`（`pg_restore --list` 検証済み）を取得した後、`.env.cloud-backup/f14-release.py` でクラウドへ `0013_organization_admin` を適用し、Git 対象外 `organization-owner-assignment.json` の承認済み 1 組について `created_by IS NULL` と `status = 'active'` を検証のうえ同一トランザクションで `created_by` と `role = 'admin'` を設定した（`applied=true` 記録済み、他団体・他ユーザーへの推測付与なし）。
- 検証 — 移行・割当後に全 15 テーブルの元データ件数/SHA-256（および `memberships` の非対象行・対象行の非 role 列）が完全一致し、全アプリテーブルの RLS と接続の TLS を確認。再起動した Web（47310）・API（47311）経由で `/api/ready` 200（`database=ok`, `schema=ok`）、未認証 `/api/v1/account` 401、OpenAPI への F14 エンドポイント反映、`/organizations` 200 を確認。実データ DB へ pytest・DB 削除・秘密値出力は行っていない。
- 残作業 — #99/#100/#101 の実 OAuth・実認証複数ユーザー・公開環境確認、および承認後の GitHub Issue（#112〜#121・F14）整理。

### 060 [重要] F14（団体作成・招待コード再発行・作成者/指定管理者）のコード/0013/UI/テスト実装完了（Stage 1）

- 日付 — 2026-12-19
- 根拠 — Codex からの引継ぎ（`docs/antigravity-handover.md`, `058`〜`059`）に基づく F14 実装指示。クラウド適用前の Stage 1 として PR #124 を main へマージし、隔離 worktree `feat/organization-administration` 上で実装。
- 実装 —
  1. DB: `0013_organization_admin` で `organizations.created_by`（`users(id)` FK `ON DELETE SET NULL`・部分索引）を追加（既存団体は `NULL` 保持、RLS 維持）。
  2. BE: `POST /api/v1/account/organizations`（原子的な団体作成・`created_by` 設定・creator `admin` 所属・団体プロフィール初期コピー・32文字hexコード一度限り返却）、`GET /api/v1/account/organizations` へ `role`/`isOwner` 追加、`apps/api/app/organization_admin.py`（`/orgs/{organization_id}/administration`・`invite-code`・`administrators/{member_id}`、団体行先ロック、`OWNER_IMMUTABLE` 409、非公開bio/タグ・他団体・退会済み遮断）を実装。
  3. FE: `OrganizationAdmin.tsx`（`/organizations/new` 作成・招待コード一度限り表示/コピー/Storage非保存、`/orgs/:id/admin` 作成者の権限管理・コード再発行確認）、`OrganizationApp.tsx`/`HomePage.tsx`/`LoginPage.tsx`（`/organizations/new` 許可パス維持）・`organizations.css` を実装。
- 検証 — 専用ローカル PostgreSQL `koko_latest_test` 上で `0013` の upgrade/downgrade/re-upgrade および API 全 305 件（skip なし）、Web 型・76 件・本番ビルド、隔離 E2E 全 27 件（`organization-admin.spec.ts` 含む・1ワーカー・skip なし）がすべて成功。実データ DB・共有 `47310/47311`・秘密設定・既存 GitHub Issue は未変更。
- 次工程（Stage 2） — PR マージ・CI 確認後に、クラウドバックアップ取得 → 旧サービス停止 → クラウド `0013` 適用 → 承認済み既存作成者1組の割当 → 最新 `main` での Web/API 再起動と `/api/ready` 確認を実施する。

### 059 Antigravity引継ぎを優先して記録

- 日付 — 2026-12-19
- 根拠 — トークン上限前に各種資料を更新し、Antigravity向け引継ぎ書を作ってほしいとのユーザー指示。
- 内容 — antigravity-handover.mdを作成。F13稼働済みとF14未実装を分け、起動中サービス・ブランチ/worktree・テスト・秘密設定の場所・バックアップ・次の作業順を記録。
- 状態 — F14のコード/DB/UIはまだ変更していない。feat/organization-administrationを作ったのみ。引継ぎはdocs/antigravity-handoverで更新し共有mainへ同期する。通常Web/APIは起動したまま残す。
- 注意 — 実ユーザー/団体の承認済みIDはGit対象外JSONだけに保存。文書やテストへコピーしない。

### 058 [重要] 団体作成・作成者と指定管理者の追加

- 日付 — 2026-12-19
- 根拠 — ユーザーの追加指示と権限質問への明示承認。
- 決定 — 共通一覧から団体作成・コード発行。作成者は固定管理者で他の同団体参加者の管理者指定/解除は作成者だけ。指定管理者もコード再発行可、一般メンバーは不可。再発行で旧コード無効、平文表示は発行直後のみ。
- 保護 — 管理用一覧は名前/画像/権限だけ。非公開自己紹介/タグ・他団体情報は出さない。団体削除/作成者変更/他人の投稿の管理者削除は追加しない。
- 既存団体 — ユーザーは今すぐ設定したいと希望し、確認画面で1組を明示承認。正確なIDは共有rootのGit対象外.env.cloud-backup/organization-owner-assignment.jsonに保存。まだ適用していない。F14のschema追加後にactive所属を再検証して設定し、他の対象を推測しない。
- 反映 — F14仕様書へ記録。機能未実装・Issue未作成。F13の団体作成対象外は今回の追加方針で上書き。

### 057 [重要] F13をmain・クラウドへ反映し利用開始

- 日付 — 2026-12-18
- 根拠 — ユーザーの「利用開始までやって」。056時点の未適用状態から、ここでクラウド反映を明示承認。
- 実施 — CI全件成功のPR #123をsquashマージ（e89c0fa）し共有mainをpull。Web/API停止後Supabase publicをバックアップし復元リスト検証、0010→0011→0012を適用。
- 保持 — 元の14テーブルの元列について件数/ハッシュを前後照合し一致。profileコピー一致・RLS/TLSも確認。Auth/storageを変更せず、DB/実データ削除なし。
- 起動 — 最新mainでWeb47310/API47311を起動。Web経由ready200（database/schema=ok）、未認証account401、Chromiumログイン表示・pageerrorなし。ユーザー用/organizationsを開いた。新しい実OAuth完了は未確認。
- 記録 — バックアップ/レポートは共有rootのGit対象外.env.cloud-backup。#112〜#121はOPEN、完了整理には要約承認が必要。


### 056 [重要] F13の契約確定と複数団体BE/FE実装

- 日付 — 2026-12-18
- 根拠 — ユーザーのFE/BEを問わず全実装の指示、および/account・団体URL・旧API互換/404・プロフィール移行・0011→0012の契約への明示承認。クラウドは今回適用しないことも承認済み。
- 実装 — feat/multi-organizationのae4d66c。初回全体自動設定、本人所属一覧/参加、初期コピー後の団体別編集、全団体APIのURL認可、旧APIの単一所属互換/複数409、全体/所属一覧/参加/団体画面、団体別キャッシュ/下書き、全タブログアウト。後続コミットで契約・検証・更新日時を整備。
- 検証 — API299/Web73、型・全体ビルド成功。実API/代役Authの2タブ分離と画面参加/プロフィール編集、既存2ユーザー6件を含め全E2E26件skipなし、専用DBでの既存情報保持移行・単一所属再適用・複数所属巻戻し拒否を確認。E2Eの既存構文/重複を修正し新導線へ移行。
- Issue — #112〜#121の進捗本文を要約承認後に更新。OPEN・担当・ラベルを維持。main反映・クラウド移行・実OAuth確認を残工程とする。
- 制約 — クラウド/実ユーザーは変更せず、DB削除なし。API用の秘密値をGitへ含めず、Plasmicソースは変更しない。現在起動中の通常Web/APIは共有mainのまま。
- PR — [#123](https://github.com/CSFreshmenUnion/koko/pull/123)を作成。機能ブランチをpush済み。mainマージ・クラウド移行は未実施。レビューとCI結果を確認して次工程へ進む。

### 055 複数団体Issueの依存関係整理と文書PR準備

- 日付 — 2026-12-18
- 根拠 — ユーザーのIssue整理・各種文書更新・PRからマージまでの指示と、13件の本文整理への明示承認。
- Issue — #112〜#121へ依存Issue番号/担当範囲/実装前レビューを追記。#100は現行実認証とF13検証を分離、#106はPR #109マージ済みとE2E未通過を反映、#57は認証確認と新導線を分離。元の依頼/受入条件と担当/ラベル/状態を保持。新規作成/クローズなし。
- 文書 — F13仕様・Issue詳細とAPI/DB/画面/決定事項の参照をまとめ、Issue一覧を現在のOPEN/CLOSEDに同期。別ブランチの検証記録053とtestsの結果も文書だけ取り込んだ。F13は未実装と明記。
- 確認 — 差分/参照を確認し文書のみのPRを作成、CI成功を確認してユーザー指示どおりマージする。DB・製品コードは変更しない。

### 054 [重要] 複数団体・全体プロフィールをひな形とする団体プロフィール

- 日付 — 2026-12-18
- 根拠 — ユーザーの複数所属/別タブ別団体の希望、自動設定と団体別編集への明示承認、その後の「全体を引き継いで団体ごとの作成を楽にする」補足。
- 決定 — Supabaseの同一アカウントで複数所属し、各タブはURLで対象団体を保持。全体は初回に名前/画像から自動設定、欠落時は仮値。団体参加時に表示名/画像/自己紹介を初期コピーし、その後は独立編集。全体の変更は既存団体へ自動波及しない。全体管理と所属一覧は本人のみ、他人には同団体公開情報だけ。画像アップロードは追加しない。
- 文書 — features/F13-multi-organization.mdとmulti-organization-issues.mdを作成し関連文書へ参照を追加。現行コードは1人1団体のまま。API/DB設計案は実装前レビューが必要。
- Issue — BE5件/FE5件を詳細化し、要約の明示承認後に#112〜#121へ登録済み。個人へ割り当てず、既存Issueを再オープンしていない。対応表はmulti-organization-issues.md。
- 制約 — DB操作なし・製品コード変更なし。記録053は別ブランチdocs/latest-test-resultsに存在するため054を使用。

### 053 最新main fdee73bのローカル動作テスト

- 日付 — 2026-12-18
- 根拠 — 最新版をpullしたためアプリをテストしたいとのユーザー指示。
- 成功 — 型チェック、API290件（専用ローカルDB・skipなし）、Web68件、Plasmic/Storybookを含む全体ビルド。WebテストはNode 24の組み込みlocalStorage衝突で初回15件失敗したが、プロセス限定NODE_OPTIONS=--no-experimental-webstorageで全件成功。
- ブラウザ — profile-leaveの1件成功。別の独立したChromium確認でプレビュー表示・投稿成功、375px幅の横はみ出しなし、pageerrorなし。
- 残る問題 — e2e/home.spec.tsの構文エラー（末尾200行で検出）、auth-navigation.spec.tsの同名テスト重複（66/129行）により該当E2Eは実行前に停止。これらはテストコードの問題であり、アプリの全操作が正常という意味ではない。実OAuth・複数ユーザー通しは今回未実施。
- 起動 — 古いAPIを終了し最新mainで47311へ起動し直した。/api/readyはDB/schemaともokで200。Web47310は200。テスト専用Web47518は停止済み。
- 保護 — 実データDBへのpytest・クラウド書き込み・DB削除なし。製品コードやE2Eソースは編集していない。未追跡frontend-tasks.mdを保持。検証結果は別文書ブランチへ記録し、Issue投稿はしていない。

### 052 Antigravityの文書・実装更新を取り込み現在地を同期

- 日付 — 2026-12-18
- 区分・根拠 — Antigravity更新取り込みと文書/Issue更新のユーザー指示。origin/main 1990205とGitHub状態を再取得。
- 取り込み — PR #105の関連度/field APIとPR #110の信頼性整備を取り込み。議事録050の番号重複は、mainのP1実装記録を050、Google設定記録を051として両方保持した。
- 整理 — status/backend-handover/auth-providers/backend-audit/issues-summary/tasks/testsを更新。#88/#89/#93/#94/#96は既にCLOSED。Google設定有効と実ログイン未確認、PR #109未マージを区別する。
- Issue — 9件の本文同期と#108クローズの要約を提示し、ユーザー承認後に反映済み。#88/#89/#93/#94/#96/#99/#108/#57/#106が対象。実ログイン確認は#99へ引き継いだ。既存の担当/ラベル・他Issueの状態は維持。
- 確認 — PR #110のapi/verify全件成功をGitHubから確認。今回製品コードの編集やDB操作は行わず、取り込んだコードと新たな実装を混同しない。

### 051 Google OAuth資格情報をSupabaseへ反映

- 日付 — 2026-12-18
- 区分・根拠 — Google認証追加のユーザー指示と、資格情報をローカルへ保存済みとの連絡。
- 実施 — 保存値を表示せず管理APIでGoogleだけを有効化。再取得で管理設定の有効状態・Client ID一致・公開設定のGoogle有効を確認。他方式の有効状態は不変。直後の公開設定は反映待ちだったが再確認で解消。
- 残作業 — 実ブラウザでGoogleログイン→/meを確認する。設定有効化だけで実ログイン成功としない。
- 制約 — DB・製品コード・他providerは変更なし。秘密値は文書・Gitへ掲載しない。結果はauth-providers.mdにも記録。

### 050 バックエンドP1運用信頼性・readiness・SQLタイムアウト・テストDB保護・追跡ログの実装

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの依頼（CodexがSupabase Google認証作業中でVS Code非接触の間に未対応作業を実施）。`docs/backend-audit.md` のうちOAuth・公開デプロイに依存せず仕様確度が高いP1運用課題（#88/#89/#93/#94）と診断ログ（#96）を対象化。
- 内容 — 隔離worktree `koko-reliability-worktree`（ブランチ `fix/backend-p1-reliability`）上で以下を実施:
  1. **#88 DB/想定外例外の共通JSON化（`app/main.py`, `app/db.py`）**: `OperationalError`/`TimeoutError`/`DatabaseConfigurationError`・ロック/文タイムアウト（`55P03`/`57014`）を503 `DATABASE_UNAVAILABLE`、非過渡的 `SQLAlchemyError` や想定外例外を500 `INTERNAL_ERROR` の共通JSONで返し、秘密値・SQL文を非露出化。
  2. **#89 Readiness（`GET /api/ready`, `python -m app.db --check-schema`）**: `/api/health`（liveness）を維持しつつDB疎通＋Alembic head一致検査を追加（未移行・不一致時は503 `SCHEMA_NOT_READY`）。
  3. **#93 SQL・ロック待ち期限（`app/db.py`, `app/access.py`, `app/me.py`）**: 接続/プール待機上限に加え、トランザクションごとにプーラー互換の `SET LOCAL statement_timeout`（既定10s）・`SET LOCAL lock_timeout`（既定3s）を適用し、プール再利用時の残留を防止。
  4. **#94 テストDB誤接続・無実行成功防止（`tests/db_guard.py`, `tests/conftest.py`, `.github/workflows/ci.yml`）**: `pytest_configure` とDBフィクスチャで `*.supabase.co`/`*.supabase.com` を常時拒否しローカル専用ホスト以外を遮断、CIへ `REQUIRE_DB_TESTS=1` を追加。
  5. **#96 診断ログ（`app/main.py`）**: `X-Request-ID` の厳格サニタイズ/応答付与と、`karno.request` 構造化JSONログ（トークン/本文/DB URL非出力）を実装。
- 範囲保護 — `auth.py`, `auth_setup.py`, `.env*`, マイグレーションファイル、共有 `main` 作業コピー、および Codex の worktree には一切非接触。
- 反映状況 — 関連文書（`api.md`/`backend.md`/`deploy.md`/`tests.md`/`status.md`/`tasks.md`/`issues-summary.md`）を更新。ローカル単体テスト・誤接続ガード検証後、PR経由でCI検証とマージを実施。

### 049 外部AIなしの投稿関連度判定とコミュニティ集約APIをPR #105で実装、FEをIssue #106へ整理

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの依頼（外部AIを使わず似た投稿を集めてコミュニティを作る関連度・マッチング設計、BEは実装継続・FEはIssue化、Codex文書PR #103取り込み後に文書同期）。
- 内容 — `apps/api/app/matching.py` にローカル5シグナル（共通タグ・タグ×本文クロス一致・IDFキーワード/漢字複合語/2-gram・LoGeek関連語辞書・公開プロフィールタグ/鮮度）の0〜100点関連度判定とコミュニティ自動集約を実装。`GET /api/v1/posts/{id}/related` を後方互換拡張（`score`, `summary` 等）し、`GET /api/v1/posts/field` を新設。DBマイグレーション不要、認証/Supabase/Codex作業領域へ非接触。フロントエンドのコミュニティ泡島・関連度表示・投稿導線は Issue #106 に整理。
- 検証 — GitHub Actions CI の `api`（PostgreSQL 17 統合テスト含む268件・skipなし）および `verify` が PASS。
- 反映状況 — 隔離worktreeの `feat/post-relevance-clustering`（PR #105）へ `origin/main`（PR #103 `bbac255`）を取り込み、`status`/`backend`/`api`/`F11`/`issues-summary`/`tasks`/`tests`/`gijiroku` とサンプル（`related.json`/`field.json`）を同期。共有 `main` と Codex の worktree は未変更。

### 048 バックエンド監査と新規Issue14件の投稿案

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの問題点整理・Issue追加・文書更新指示とコード監査。
- 内容 — backend-audit.mdに14件の根拠・具体的作業・受入条件・未決事項を整理。DB障害注入で500/text/plainを再現。不正Unicodeの疑いは入力検証が拒否するため除外。運用改善提案を現行機能のバグと混同しない。
- 反映 — README/backend/tests/issues-summary/status/tasksを更新。製品コード・DB・既存Issueは変更していない。GitHubへの14件の新規投稿は要約承認後に#88〜#101へ登録済み。
- ブランチ — docs/backend-audit。別ブランチfix/db-validate-feed-limitsの5410a01と記録047はこのブランチに未収録。047を上書きせず048を使用。
- 制約 — DB削除禁止、秘密値非掲載、実データDBへのpytest禁止を維持。

### 046 文書全体・承認済みIssue10件を現状へ同期

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの各種文書/Issue更新指示と、10件更新・3件クローズの要約への明示承認。その後PRのマージまで明示指示。
- 文書 — status、tasks、tests、handover、API/DB/F12、画面/サンプル/デプロイ/デモ/開発手順を同期。F12/9ebd4f1はmain反映済み、クラウド0010適用済み、認証差分はPR #79として区別。古い「ローカルのみ」「画面未接続」を現在版から除き、実装済みと未確認の実OAuth/複数人/公開デプロイを分けた。
- Issue — #1/#2/#7/#19/#23/#27/#43/#45/#47/#57の本文を更新。#43/#45/#47はmain反映・DB適用・API検証済みとしてクローズ。#57の題名/受入条件は採用5方式へ変更し、Apple/Azure保留、X/Spotify削除を明記。対象の担当/ラベルと他Issueの状態は保持した。元の受入条件は採用範囲変更分を除き保持。
- 確認 — 更新後の全Issueを再取得し、承認した3件以外の状態変更なし、対象の担当/ラベル不変を確認。変更Markdownのファイルリンクとdiffを確認。コード変更なしのため直前のAPI262/Web38/型/Webビルド結果を引き継ぎ、重複実行しない。
- 反映方針 — 作業中にPR #79が別操作でマージ済み（dfba3d0、CI成功）になったため、今回の文書整理はdocs/current-state-syncで別PRにする。文書と対象Issueも#79反映済みへ同期。CI成功後にユーザー指示どおり文書PRをマージする。未追跡frontend-tasks.mdは保持し、DB操作/削除や秘密値コミットはしない。

### 045 認証・クラウド接続ブランチを最新mainへ追従してPR準備

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーのPR作成指示。push/PR作成まででmainマージは行わない。
- 統合 — feat/backend-authへorigin/mainをマージ。LoginPage.test.tsxはメールリンク追加テストとmainの認証失敗テストを両方維持し、frontend.mdはmainの追加画面構成を残して通常メール認証の説明を統合した。共有mainと未追跡frontend-tasks.mdは変更しない。
- 検証 — 統合後のAPI262件が0010対応の専用ローカルDBで成功・skipなし。Web38件・TypeScript型・Web本番ビルドも成功。pnpmは隔離worktreeの依存自動再配置をTTYなしで中止したため再インストールせず、同じ既存TypeScript/Vitest/Viteを直接実行した。Plasmic全体ビルドは先行記録で成功済み、今回統合後は変更したWebのビルドを確認。
- 収録範囲 — 以前依頼された通常メールリンク画面、クラウド用Compose上書き、管理用Auth設定CLI、API認証/設定テスト、仕様・実行記録。新しいOAuthログインボタンは作っていない。秘密ファイル・管理トークン・バックアップは含めない。
- 制約 — DB削除禁止を維持。クラウドへのpytest実行・DB変更・Issue変更は今回行わない。各OAuthの実ログインは未確認で、PRにも明記する。

### 044 クラウドDB接続を再確認しGitHub/Slackを有効化

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーが現段階の設定でDBへつないで作業を継続するよう依頼。先行の認証設定全般の実施許可と保存された各社資格情報を利用。
- DB — ルート.envのDATABASE_URLはクラウドSession pooler。読み取りで接続成功、0010_social_management、利用者/所属/投稿各1件を確認。DBの変更・削除は一切行っていない。
- 認証 — Discordは既に有効。資格情報がそろったGitHub/Slack OIDCだけを管理APIへ反映し、Email/Discord/GitHub/Slackの4方式が有効であることを再取得確認。Googleは資格情報未準備で無効。Apple/Azure/X/旧Twitter/Spotifyは無効を維持。
- 起動 — Web経由health200、未認証/me401を確認。実ユーザーでの新しいOAuthログイン完了や各社callbackの正しさは未確認。フロントコードは変更せず、ログインボタン接続はFE作業として残る。
- 反映 — auth-providersを更新。今回も認証ブランチworktreeへ記録し、共有main・Issue・push/PR/mainマージは変更しない。

### 043 ログイン方式を5方式に整理、Apple/Azure保留・X/Spotify削除

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーがApple/Azureを保留、X/Spotifyを削除と明示。
- 反映 — 現在の対象はGoogle・メールリンク・Discord・GitHub・Slack。設定CLIの既定/指定可能方式をこの5つに限定し、保留/削除の4方式は有効化できない。ローカル.env.supabase-authからX/Spotifyの空入力欄を除去し、管理トークン・他サービス・保留欄は維持した。
- 確認 — 管理API読み取りでApple/Azure/X/旧Twitter/Spotifyはすべて無効だったためクラウド変更なし。対象外方式の拒否を含むCLI19テスト成功。DBやテーブル/保存データの操作・削除は行っていない。API共通認証の過去のテスト/議事録は履歴として残す。
- 文書 — F01、backend、auth-providers、決定事項を同期。フロントコード・Issue状態は変更せず、push/PR/mainマージも行わない。

### 042 [重要] 認証管理APIの接続・戻り先設定、DB削除禁止

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーがSupabase各ログイン設定を可能な範囲で実施するよう依頼。管理用トークンをGit対象外ファイルへ保存し、「DB削除だけは絶対にしない」と明示した。今後もDB削除は行わない。
- 実施 — 管理APIでAuth設定を読み取り、Email有効・Googleを含む全OAuthのClient ID/Secret未登録を確認。Emailを維持し、実Webの127.0.0.1/localhost:47310/loginをRedirect URLsへ追加して再確認。Site URL・メール確認方針・未準備のOAuth方式を保持し、DB操作は一切しなかった。秘密値は出力/コミットしない。
- ツール — Browser UseとWindows Computer Useのhelperがパス不存在で起動不能。プラグインも調査したがAuth設定更新の専用ツールがなく管理APIを使用。ブラウザの認証情報を別手段で抽出することはしない。
- 実装 — feat/backend-authのworktreeでapp.auth_setupを追加。既定は公開設定の読み取り、--apply時のみ準備済みproviderを有効化。各社資格情報は.env.supabase-auth、AzureはテナントURLも明示。戻り先は既存リストを保持して追加。SQL/DB操作の機能はない。
- 検証 — 全API217件が専用ローカルDBで成功し、後続の戻り先追加3ケースを含むCLI19テストも成功。送信先固定・秘密値非表示・未準備provider保持・既定読み取り・URL検証を確認。フロントコードは変更しない。
- 残作業 — 各社OAuthアプリ作成とClient ID/Secret取得が必要。PATはこれらの代わりにならない。値がそろった方式からAPI設定反映→フロント接続→実ログインを確認する。現時点で全OAuthを使える状態にはしていない。記録と設定手順はauth-providers.md。

### 041 複数ログイン方式のバックエンド受入確認

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーがGoogleに加えメール・Discord・Twitter・Apple・Azure・GitHub・Slack・Spotifyを希望し、バックエンドだけ変更するよう指定。
- 対応 — feat/backend-authの専用worktreeでAPIテストと仕様/設定手順のみ追加。既存auth.pyは方式に依存せずSupabase /auth/v1/userのUUIDを使うため、独自OAuth APIやDB列は追加しない。同じUUIDは同じプロフィール/所属、別UUIDは別利用者。APIでメール/名前から勝手に統合しない。
- 検証範囲 — 9方式×2ケースで、外部IDや編集可能metadataを本人IDへ採用せず、metadataの団体ID/adminで招待を迂回できないことを確認。クラウドDBにpytestは実行せずローカル専用DBを使う。外部Auth応答はモックであり、各社の実ログイン完了を意味しない。
- 結果 — 認証ブランチのAPIは既存183＋追加18の計201件成功・skipなし。共有mainのフロントは別検証として型チェック・36テスト・Plasmicを含む全体ビルド成功。インストール済みSDKはx/slack_oidcの型を持つことを確認した。
- 設定状況 — 公開Auth設定の読み取りでEmail有効、Google/Discord/X/Apple/Azure/GitHub/Slack/Spotifyは無効。Client ID/Secret等は未取得・未設定。公式現行X providerはx、Slackはslack_oidc、Azureはemail scopeが必要と文書化。実際の各社設定とボタンは残る。
- 反映 — auth-providers.md、F01、backend、README、決定事項を更新。フロントコード・Supabase provider設定・秘密値・Issue状態は変更しない。push/PR/mainマージもしない。

### 040 クラウドDBへの実データ移行と最新main用0010を適用

- 日付 — 2026-12-18
- 区分・根拠 — ユーザー提供のSession pooler接続文字列、および「最新mainに合わせてクラウドDBも0010へ進める」の明示承認。
- 移行 — SSL接続とRLSを迂回できるAPI用ロールを確認。クラウドpublicスキーマは空だった。ローカル認証検証DBのカスタムdumpと.envをGit対象外.env.cloud-backupへ保存し、0009をクラウドへ適用。13アプリテーブル・計6行をコピーし全テーブルの内容ハッシュを照合。利用者・所属・団体・投稿・タグ・招待ハッシュ等のID/関係を保持し、Auth/storage管理スキーマは未変更。
- 切り替え — ルート.envのDATABASE_URLをクラウドへ変更。プロフィール取得と架空投稿の作成/独立DB読取/API再取得を確認し、検証用投稿のみ除去して既存データを維持。これは本人IDを指定した制御されたAPI呼び出しで、実ブラウザ認証の再実行ではない。
- 同時作業への対応 — 別の操作で共有フォルダがmainへ切り替わりF12がマージされていたため、上書きせずfeat/backend-authのworktreeを.env.cloud-backup/auth-worktreeへ作成。ユーザーへ確認し、クラウドpublicスキーマを追加dump後0010_social_management(head)へ更新。APIは共有フォルダの最新mainでクラウドへ接続して再起動。
- 0010確認 — プロフィール・本人いいね・プロフィール投稿・フォロー状態/双方一覧を取得し、架空投稿で作成/編集/いいね/会話保持削除を確認。検証行だけ除去して既存投稿1件を維持。全アプリテーブルのRLS有効、Web経由health200・未認証/me401・OpenAPI/F12ルートも確認した。実利用者のブラウザ再読み込み確認は残る。
- 保持/未実施 — ローカルDB/volumeとバックアップを保持。クラウドにpytestは実行しない。認証ブランチのpush/PR/mainマージ、GitHub Issue変更、Web/APIの公開デプロイはしていない。未追跡frontend-tasks.mdも保持。詳細はcloud-database.md。

### 039 アプリデータのクラウドDB集約を開始

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーが「クラウドDBに全情報を保存できるようにしたい」と指示。feat/backend-authで継続。
- 方針 — Authだけでなく既存アプリテーブルをSupabase PostgreSQLへ集約し、FastAPI/RLSを維持する。ローカルの利用者・所属・投稿等はIDと関係を保持して移行する。クラウドの既存データやSupabase管理スキーマを上書きしない。
- 実施 — 既存.envのDBパスワード有無を秘密値なしで確認。直接接続先はIPv6のみで、SSL接続はOperationalError。Session poolerのホストは推測せずユーザーへ確認中。クラウドDBに対するマイグレーション・データ移行・接続先変更はまだ行っていない。
- 設定 — compose.supabase.yamlでDATABASE_URLを反映しローカルDB起動依存を外す。ダミー値のCompose configで上書き反映・依存解除・標準ローカル設定不変を検証。接続/バックアップ/移行/再起動はcloud-database.mdに記録した。
- 残作業 — 実Session poolerホストの取得、読み取り接続、クラウドスキーマ確認、バックアップと0009適用、既存アプリデータ移行、API再起動後の照合。0010/F12は今回取り込まない。実データのあるクラウドにpytestを実行しない。

### 038 メール認証から招待参加・投稿保存までの実接続を確認

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーのログイン成功報告とSupabase接続確認依頼。
- 確認 — クラウドSupabaseの設定取得200、Email provider有効。APIログで認証済み/me200、招待参加200、プロフィール保存200、投稿作成201、一覧再取得200、いいね追加/解除200。ローカル専用検証DBの集計は利用者/有効所属/初期設定済み/投稿が各1件。個人情報・トークンは取得/表示していない。
- 範囲 — Supabase AuthからFastAPIのBearer検証とアプリDB保存まで動作。アプリDBはローカルPostgreSQLであり、SupabaseクラウドDB接続を確認した意味ではない。Google認証・複数利用者/別団体・デプロイ環境は残る。詳細はauth-verification.md。

### 037 通常ログイン画面にメールリンク認証を追加

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの「メール認証も追加して」という指示。既存メールリンク機構をクラウドでも使えるよう拡張。
- 実装 — feat/backend-authでGoogleとメール入力を併設。Supabase signInWithOtpのPKCEリンクを利用し、既存のBearer認証・招待参加・表示名設定へ接続する。送信中は入力/送信/Googleを無効化、空入力を防止、失敗時はアドレス保持。ローカルメール専用の案内も維持。パスワード方式や独自認証APIは追加しない。
- 検証 — 型チェック・Web12テスト・Plasmicを含む全体ビルド成功。通常環境での併設・送信内容・失敗時保持・二重送信防止を検証。実ブラウザでメール入力/Google/空入力防止と375px幅の横溢れなしを確認。実メールの送受信・ログイン後の参加/投稿は本人操作待ちで未実施。
- 文書 — F01、決定事項、frontend、auth-verificationを同期。Googleは現在のクラウド設定で無効、メールは有効。SMTP/送信制限と実際の/loginのRedirect URL許可は実送信時に確認が必要。
- 反映 — 未追跡frontend-tasks.mdは今回のコミットへ含めない。push・PR・mainマージ・Issue変更はしない。

### 036 実認証の検証準備と追加バックエンドの再レビュー

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーが実Supabaseでのログイン・招待参加・投稿の確認と追加BEレビューを依頼。コード変更先はfeat/backend-authを指定。
- ブランチ — 古いfeat/backend-authへmainを取り込んだ。議事録のadd/add競合は旧版の全非空行がmain版に含まれることを比較して解消。未追跡のfrontend-tasks.mdは保持し、今回の変更へ混ぜない。
- 環境 — クラウドSupabaseの設定取得200、Google無効・メール有効。認証方式の選択を質問中で、provider設定や秘密値は未変更。既存開発DBは0005だったため触らず、別コンテナ内の新規koko_auth_verificationへ0009を適用。架空団体と招待を用意し、値はGit対象外ファイルのみへ保存。
- 検証 — Web/APIを起動し、health200・未認証/無効トークン401。型チェックとWeb10件、main API183件、Plasmicを含む全体ビルドが成功。F12の9ebd4f1は隔離コピーと専用DBで223件再成功・skipなし。差分レビュー範囲で新たな修正必須の指摘なし。実認証の成功とは区別する。
- 残作業 — Google有効化またはメール方式の選択、本人のブラウザ認証、招待参加→表示名→投稿→再読み込み。クラウドDB適用、デプロイ、F12画面結合は未実施。
- 反映 — 詳細と再起動手順はdocs/auth-verification.md。F12はユーザーの前の指示でpush済み・未マージ。今回PR作成・mainマージ・Issue更新は行っていない。

### 035 文書全体と開発Issue29件を現在の状態へ整理

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの文書/Issue全体の整理と、以前の文書更新ブランチでマージまで行う指示。既存開発Issue29件の更新要約へ明示承認あり。
- 内容 — 現在地をdocs/status.mdへ集約し、main（PR #41までの画面/API、0009）・F12ローカル9ebd4f1（223テスト、0010）・未実装/未検証を区別。古い未マージ/未決/未実装の追記を現在版から除き、仕様・API/DB・画面・手順・デモ・シード・表示文言・検証・決定/未決を同期した。過去の経緯は本議事録とGit履歴を保持する。
- サンプル — main用のroot JSONは変更せず、F12用8例をdocs/samples/f12-pendingへ分離。文書だけをマージしてmainのモデル/DBと食い違うJSONを使わない。F12コードは文書PRに含めない。
- Issue — #1〜#11/#18/#19/#23〜#27/#29〜#32/#38/#43〜#48の29件を目的・最新状態・残作業・受入条件・依存へ整理。元の受入要求を保持し、古い進捗の重複は編集履歴/コメントへ。新規作成・担当/ラベル/状態変更なし。開発以外の相談・テストIssueは触らず、更新後に29件のメタデータ不変を確認した。
- 検証 — main用に別の専用DB（koko_docs_test）を作り0009を適用、API183件成功・skipなし。Web10件・型チェック・Plasmicを含む全体ビルド、Markdown全ファイル/見出しリンク、JSON構文、diff確認が成功。既存開発DB/Supabase/F12テストDBを変更しない。
- ブランチ/反映 — docs/pr41-next-stepsを再利用し最新mainを取り込んだ。文書以外の差分なし。CI確認後にこの文書PRのみマージし、ローカルmainを同期する。最終状態は文書PR履歴を参照。
- 今後 — F12実装PRで最新文書を取り込む際、旧追記型の文書に戻さず、ローカル/mainという状態だけを更新する。コード・rootサンプル・モデル検証は実装PRで同時に反映する。

### 034 [重要] F12バックエンド仕様を確定し、専用ブランチで実装

- 日付 — 2026-12-18
- 区分・根拠 — PR #41をユーザーがマージした後、返信/関連・アカウント・いいね/フォロー・編集/削除のBE開発を依頼。未決事項の確認質問に「この仕様で確定して進める」と回答。
- 確定仕様 — プロフィール投稿は元投稿を既定・返信別指定。いいね一覧は本人のみ、元投稿/返信をいいね日時順。フォローは同団体内一方向・承認不要、一覧は公開プロフィールのみ。本人の元投稿/返信の本文/タグ・元投稿のみタイトルを部分編集し更新日時を返す。削除済み表示で会話構造を保持し、本文/タイトル/タグ/当該いいねを除去。他人の返信は残す。通常一覧/関連/いいね一覧から除外し、会話には印を残す。画像/認証変更/退会、フォロー通知/フィード、編集履歴は対象外。
- 実装 — 最新main `1266b20` 基点の `feat/backend-social-management`。`app/social.py` にプロフィール別投稿・本人用いいね一覧・フォロー状態/追加/解除/双方一覧。`posts.py` に本人限定PATCH/DELETEとupdatedAt/isDeleted、削除後の返信・関連・件数整合。いいね/返信/編集/削除は投稿行ロックで競合制御。`0010_social_management` に日時列・会話保持の制約・索引・RLS付きフォローテーブルを追加。
- 検証 — 独立したDockerのPostgreSQL（コンテナ `koko-social-test-db`、127.0.0.1:47324）でマイグレーション適用/巻戻し/再適用と全API223件が成功、スキップなし。同時フォロー・編集/いいね/返信と削除の競合、権限・非公開・ページング・サンプルとOpenAPIも検証した。実Supabase/既存開発DBは未変更。
- 反映状況 — API/DB/F02/F11/F12・決定/未決・フロント接続説明・タスク・受入テスト・引継ぎ書・Issue要約とJSONサンプルを同期。FEコードは変更せず、画面結合は残る。GitHubのIssue状態は未変更、mainへのマージ・pushは本依頼では行わない。
- 作業制約 — ユーザーから約30分は承認要求を避け、低リスク作業は確認なし、範囲はkokoと必要アプリ/モジュール等に限定との指示。その後Python/Dockerは必要なら実行可と明示。拒否された通常権限での実行は無理に継続せず、許可されたローカル検証に限定した。
- フロントの回帰確認 — 型チェック・既存フロント10テスト・Plasmicを含む全体ビルドが成功。文書リンク・diff検査も成功。F12バックエンドのローカルコミットにまとめ、push/PR/マージは行わない。専用テストDBは再検証用に保持する。

### 033 追加希望をFE/BE別Issueと仕様草案に反映

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーがアカウント画面・返信・いいね一覧・フォロー・ログイン画面・投稿編集削除の追加計画をIssue/文書へ反映し、以前の文書更新ブランチでマージまで進めるよう指示。新規6件/既存7件の更新要約を提示し、承認を受けた。
- 内容 — `docs/features/F12-account-social-management.md` を作成し、FE/BE別の作業・依存・受入条件・未決仕様を記載。既存の関連表示も継続。優先順はAI提案で、全追加機能を締切内必須としたチーム合意ではない。いいね一覧の意味、フォロー方式/公開範囲、編集項目、返信付き投稿の削除方法は確定待ち。
- Issue — 新規 #43（BE一覧）/#44（FEアカウント・いいね）/#45（BEフォロー）/#46（FEフォロー）/#47（BE編集削除）/#48（FE編集削除）を作成済み。既存 #7/#18/#19/#30/#31/#32/#38 に追記済み。個人割当・クローズなし。
- 文書 — spec、README、frontend、backend、api、database、F01/F02/F11、画面01/08/10、tasks、tests、決定/未決、Issue要約、前回手順書と議事録を同期。追加予定の契約を実装済みと扱わない。
- ブランチ — 以前の `docs/pr41-next-steps` を再利用しmainの文書PR #42を取り込んだ。PR #41の実装は未マージのまま。検証ブランチのローカル記録032を保護して今回の文書へ移した。コード・依存・DBは変更しない。
- 検証・PR — 文書ブランチで型チェック・単体4件・Plasmicを含む全体ビルドが成功。APIは46成功・137スキップ（DB未接続）。リンク・diff・議事録IDの重複検査も成功。PR #41最新の単体10件/E2E3件は記録032の検証結果であり、このmain基点ブランチとは区別する。文書のみのPRを作成し、CI成功確認後に指示どおりマージする。最終状態は当該PR履歴を参照。

### 032 フロント更新版を検証ブランチへ取得しテスト

- 日付 — 2026-12-18
- 区分・根拠 — ユーザーの更新版取得・検証依頼。
- 対象 — `review/pr-41` をPR #41最新 `c25877d` へfast-forward。mainは `efb1d22` のままでマージなし。更新には認証更新時の状態保持/401復帰、新規投稿フォーム、サイドバー開閉、プレビュー導線の修正を含む。
- 検証 — 型チェック成功、単体テスト10件成功、Plasmicを含む全体ビルド成功。Playwright用Chromiumが未導入で初回のE2Eは起動できなかったが、導入後の再実行で3件成功。未認証ホーム保護、泡の検索/詳細開閉/モバイル幅、サイドバー開閉、プレビュー内投稿とホームへの戻り先を確認した。
- 起動 — Viteを `http://127.0.0.1:47310` で起動。架空データプレビューは `/preview/home`。プレビュー投稿は再読み込みで消える。実Supabase認証・DBを使う投稿と返信の結合確認は今回未実施。
- 反映状況 — GitHubへの書き込み・コード修正・mainへのマージなし。今回の結果は検証ブランチの議事録にローカル追記。記録025〜031はmainの議事録に存在し、このPRブランチには未取り込み。

### 031 PR #41の確認結果を残作業・Issue・文書へ反映

- 日付 — 2026-12-17
- 区分・根拠 — ユーザーの文書/Issue更新と文書PRマージ指示。既存7件のIssue更新要約を提示し、ユーザーが承認。
- 内容 — PR #41 `a197f4d` をGitHubへレビュー投稿せず調査。型チェック・既存テスト6件成功、トークン更新での検索リセットと401時の復帰不足を一時テスト2件で再現。ローカル `review/pr-41` を作り架空データプレビューを起動して確認した。
- 残作業 — #7の認証復帰/状態保持、#38のプレビュー導線、#29の新規投稿、#30の詳細/返信、#31の理由付き関連、#32の実認証と複数ユーザー結合、#18のB案採用確認。アバターは先頭文字、返信は件数のみ、新規投稿は準備中というPRの実装範囲を明記。
- 反映状況 — `docs/pr41-next-steps.md` を新設し、README・tasks・frontend・F01・F11・tests・issues-summary・open-questionsと本記録を更新。GitHubの既存Issue #7/#18/#29/#30/#31/#32/#38 に受入条件を追記済み。担当者変更・新規Issue・クローズなし。
- ブランチ方針 — main基点の `docs/pr41-next-steps` で文書のみ更新。PR #41はOPENで実装ブランチのマージは今回の対象外。文書PRを確認後にマージする権限はユーザーから明示済み。B案正式採用や未決仕様を確定扱いにしない。
- 検証・結果 — 型チェック・Web4テスト・Plasmicを含む全体ビルドが成功。APIは46成功・137スキップ（DB未接続）。Markdown相対リンクとdiff検査も成功。文書更新PRは https://github.com/CSFreshmenUnion/koko/pull/42 。CI確認後にユーザー指示どおりマージする。最終マージ状態はPR履歴を参照。既存のローカル議事録025〜030も合わせてコミット対象。

### 030 Windowsローカルの依存・ビルド環境を修復

- 日付 — 2026-12-17
- 区分・根拠 — ユーザーのローカルエラー修正指示。main `4026f69` で実施。
- 対応 — ワークスペース内13か所の既存node_modulesを、パスを確認してTEMPのバックアップへ退避し、`pnpm install --frozen-lockfile` で再構築。EACCESは解消した。削除・DB変更は行っていない。
- Windows対応 — pnpmのユーザー設定でscript-shellを既存Git Bash (`C:/Program Files/Git/bin/bash.exe`) に設定し、Unix向けの `update_version.sh`・mkdir/cp等を実行可能にした。ユーザー設定なので同ユーザーの他pnpmプロジェクトにも適用される。共有.npmrcには設定を残していない。Corepackのpnpm起動コマンドを既存PATH上の `C:/Users/kouta/.local/bin` に作成し、通常の `pnpm` が利用可能（11.10.0）。
- 検証 — Plasmic全対象・Web・Storybookを含む `pnpm build` が終了コード0。`pnpm typecheck` 成功、`pnpm test` 4件成功。`pnpm test:api` は46成功・137スキップ（TEST_DATABASE_URL未設定）。TypeScript/API Extractor差異・循環依存等の警告は残るがビルド失敗なし。
- 再確認 — ユーザーの追加テスト依頼を受け、Corepackのフルパスではなく通常の `pnpm` で上記4コマンドを再実行。全体ビルド・型チェック・Web4テストが再度成功、APIは再度46成功・137スキップ。依存不足・EACCES・Unixシェル実行エラーは再発しなかった。
- 範囲 — Dockerデーモンは停止状態で、起動・DB統合テスト・Studio本体の起動は実施していない。今回修復したのは依存インストールとワークスペースビルドのローカル障害。コード・共有設定・lockfileは変更せず、議事録のみ更新。コミット・pushなし。

### 029 追加修正後にPlasmic依存不足の解消を確認

- 日付 — 2026-12-17
- 区分・根拠 — メンバーの追加修正をpullしたとのユーザー報告を受けて実行確認。
- 対象 — main `4026f69`（PR #40マージ済み）。修正 `7b0aa68` でルートに `@microsoft/api-extractor` と `esbuild`、SWRのReact型に関するpackageExtensions、lockfile更新が追加された。
- 結果 — 最新の追跡対象ソース・依存定義をTEMPにコピーし、新規node_modulesへの `pnpm install --frozen-lockfile` が成功。`pnpm build` でWebとPlasmicのauth-api/data-sources-context/loader-fetcher/queryのビルドが成功し、従来のapi-extractor不足は解消した。
- 別の残課題 — Windows標準シェルで `@plasmicapp/host` の `./update_version.sh && rollup -c` が「'.' is not recognized」で失敗し、全体ビルドは未完走。元の依存不足とは別のUnixシェル依存。元の作業フォルダでのinstallは `plasmic/packages/query/node_modules/swr/package.json` のEACCESで失敗したため、既存node_modulesのアクセス問題も別途残る。Docker/Linuxまたは適切なシェルでの検証が必要。
- 反映状況 — コード・設定・lockfileの変更なし。検証用一時フォルダを保持。本記録を追記。記録028の共有依存不足は修正7b0aa68で解消。

### 028 Plasmic依存不足をクリーン環境で切り分け

- 日付 — 2026-12-17
- 区分・根拠 — ローカル固有かを調べるユーザー依頼。main `041c5c2` の依存定義・ロックファイル・共有ビルドスクリプトを一時フォルダにコピーし、既存node_modulesを使わず検証。
- 検証 — Corepack pnpm 11.10.0で `install --offline --frozen-lockfile --ignore-scripts` が成功（13 workspace projects、768 packages）。その後 `plasmic/packages/auth-api` から `node ../../build.mjs ./src/index.ts` を実行し、同じ `ERR_MODULE_NOT_FOUND: @microsoft/api-extractor` を再現。完全なアプリビルドではなく、共有ビルドスクリプトの依存解決を検証した。
- 原因 — `plasmic/build.mjs` がimportする `@microsoft/api-extractor` は `plasmic/package.json` に宣言されているが、外側の `pnpm-workspace.yaml` はPlasmic配下の10パッケージのみを含み、`plasmic` 本体は含めない。外側の `pnpm-lock.yaml` にも同依存と `plasmic` importerがない。そのためリポジトリルートの通常インストールでは同依存が供給されない。既存のnode_modulesの破損だけで起こる問題ではなく、外側ワークスペースからPlasmicをビルドする際の共有構成の不足。
- 修正履歴の整理 — マージ済み `583878a` はCIをWeb単体ビルドに切り替えた対応、`00a73f6` は開発環境起動の対応であり、この依存を追加した修正ではない。別途Plasmicの環境を構築済みのメンバーでは発生しない可能性があるが、その環境は未確認。
- 限界・次の対応 — 同じWindows/Node24上の隔離環境であり、別OS/Node22での完全ビルドは未検証。EACCESは別のローカル障害。Plasmic本体の依存を適切にセットアップするか、ルートで全体ビルドを提供するなら必要なビルド依存の配置を整理する。修正は未実施、追跡対象のコード・設定・lockfileは未変更。検証用フォルダはOSのTEMPに保持。

### 027 Plasmicの既知エラーを実環境で再現

- 日付 — 2026-12-17
- 区分・根拠 — ユーザーの解消確認依頼に対する実行結果。main `041c5c2`。
- 結果 — `plasmic/packages/auth-api` で既存ビルドコマンド `node ../../build.mjs ./src/index.ts` を実行し、`ERR_MODULE_NOT_FOUND: Cannot find package '@microsoft/api-extractor' imported from .../plasmic/build.mjs` を再現。現在のローカル環境では未解消。
- 別の障害 — Corepack経由の `pnpm build` は依存インストールが自動実行され、`apps/web/node_modules/react/package.json` のEACCESで終了したため全体ビルド本体には未到達。Dockerデーモンにも接続できなかった。Nodeはv24.18.0、pnpmは11.10.0。上記Plasmicエラーはビルドスクリプトの直接実行で独立に確認した。
- 反映状況 — 依存取得でローカルnode_modulesの更新が発生したが、追跡対象のコード・設定・ロックファイルに変更なし。修正やpushは行っていない。本記録のみ追記。

### 026 GitHubの前回更新以降の変更を確認

- 日付 — 2026-12-17
- 区分・根拠 — ユーザー依頼。GitHub CLIによるPR・コミット・Issueの読み取り確認。
- 比較基準 — ローカル最終コミット `7ce381c`（2026-12-16 16:34:52 JST）。記録025は未コミットのまま保持。
- mainの変更 — PR #37が12/16 16:44 JSTにマージ済み。PR #39が18:24 JSTにマージされ、画面設計 `docs/frontend/04〜10` のA案・B案を追加。確認時のmain先端は `041c5c2`。
- 未マージの変更 — kurimogoのPR #40（`feat/backend-mvp-kurimogo`）が新規作成されOPEN。投稿タイトル・いいね・返信数・検索、タグ照合の大小文字対応、プロフィール拡張・メンバー検索/推薦、活動/招待/参加/成果投稿、DB移行0006〜0009、デモデータ・API用Dockerfile・検証文書等を追加。CIのverify/apiは成功。PR本文ではPostgreSQLで183テスト成功・skipなしと報告されているが、この確認作業ではテストを再実行していない。
- 注意・残作業 — PR #40の本文1000字・タグ3件/各30字・返信数の定義は暫定。旧機能 #3/#5/#6 の採用も判断待ち。Supabase実環境、Google認証、デプロイ、画面との結合確認は残る。全体 `pnpm build` は同PRでも未実行と記載。
- Issue — #1/#2/#3/#5/#6/#11/#19/#23〜#27等にPR #40の進捗共有が追加されている。対象IssueはOPENのまま。
- 反映状況 — リモートは読み取りのみ。pull・ブランチ切替・マージ・Issue更新は行っていない。本議事録に確認結果を追記。

### 025 Plasmicビルドエラーの調査を中断・再開用メモ

- 日付 — 2026-12-16
- 区分・根拠 — ユーザーの調査依頼と、中断して記録のみ残す指示。以下はローカルファイルの確認結果。
- 依頼内容 — Plasmicの既知のビルドエラーについて原因・影響範囲・対処方法を詳しくまとめる。調査途中で中断し、修正は行っていない。
- 確認済み — ルートの `package.json` の `build` は `pnpm -r build`。`pnpm-workspace.yaml` に Plasmic の10パッケージが含まれるため、アプリ以外のビルドも対象になる。`plasmic/build.mjs` は冒頭で `@microsoft/api-extractor` を import し、同依存は `plasmic/package.json` の devDependencies に `7.38.2` として宣言されている。例として `plasmic/packages/auth-api/package.json` の `build:index` はこの共有スクリプトを呼ぶ。依存が実行時に解決できるかは未確認。
- 過去記録 — 記録019と `docs/backend-handover.md` に全体ビルドのPlasmic依存エラーが残っている。過去の引継ぎでは `@microsoft/api-extractor` 不足とされているが、今回そのエラーの再現・完全なログ取得はできていない。
- 今回の実行結果 — 現在のPowerShellで `pnpm build` を試したが、`pnpm` 自体が見つからず CommandNotFoundException となった。これは今回のシェルの実行環境の問題であり、Plasmicのエラーを再現した結果ではない。
- 影響範囲 — 現行CIは `.github/workflows/ci.yml` で `pnpm --filter @karno/web build` を実行し、全体の `pnpm build` は実行しない。そのためCI成功だけではPlasmicを含む全体ビルドの成功を示さない。Webのビルドは `tsc --noEmit && vite build`。今回Web単体の実行・成功確認はしていない。
- 次の作業 — 利用可能なNode/pnpmの場所、または既存Docker環境を確認して全体ビルドを再現し、最初に失敗するパッケージと完全なエラーログを取得する。外側のワークスペースと `plasmic/` 内の依存インストール範囲・モジュール解決を照合し、Web単体ビルドへの影響を分けて説明する。現時点で依存追加やワークスペース除外を確定した修正案として扱わない。
- 制約・反映状況 — AGENTS.mdにより `plasmic/` は明示指示なしに変更しない。コード・設定・依存の変更、Issue更新、コミット、pushは行っていない。今回は本記録のみ追加。


### 024 フロントエンドIssue整理・Issue要約書と関連docsを更新

- 日付 — 2026-12-16
- 区分・根拠 — ユーザーの依頼（バックエンド引継ぎに続くフロントエンドIssue整理と文書同期）
- 内容 — 現行実装（`/login`・`/onboarding` のみ、`/` はスターター画面）と PR #35 画面案（`docs/frontend/01〜10`）およびバックエンド実装（PR #33・PR #37）の差分を整理し、フロントエンド関連 Issue 9件（#7, #8, #9, #10, #18, #29, #30, #31, #32）を更新、共通UI・PR #35追加機能の整理/実装用として #38 を新設した。あわせて全Issueの横断要約書（`docs/issues-summary.md`）を作成し、`docs/README.md`・`docs/tasks.md`・`docs/frontend.md` を最新化した。
- 未決事項・次の作業 — PR #37 のレビュー・`main` マージ、ホーム表示方式（③-Aカード案 / ③-B泡案）と PR #35追加項目のMVP採否確定（#18・#19・#38）、各投稿間の関連度設定・マッチング方法の決定（#19・#26）、検証用Supabaseでの2ユーザー通し確認（#1・#2・#27・#32）。
- 反映状況 — GitHub Issue #7〜#10・#18・#29〜#32 更新・#38 新設済み。`docs/issues-summary.md`・`docs/README.md`・`docs/tasks.md`・`docs/frontend.md`・`docs/gijiroku.md` を `feat/backend-handover`（PR #37）へ追加反映済み。

### 023 バックエンド引継ぎ書を作成し関連Issueを更新

- 日付 — 2026-12-16
- 区分・根拠 — ユーザーの依頼（もう1人のバックエンド担当者への引継ぎ）
- 内容 — 実装済みAPI・DBマイグレーション（0001〜0005）・テスト状況・`app/invitations.py` 実装・検証手順・残作業・PR #35フロント設計との契約ギャップ・各投稿間の関連度設定とマッチング方法の検討・注意点を `docs/backend-handover.md` にまとめた。あわせてバックエンド関連Issue（#1, #2, #3, #4, #19, #23, #24, #25, #26, #27）の進捗・残作業を最新化した。
- 未決事項・次の作業 — 引継ぎPR #37（`feat/backend-handover`）のレビュー・`main` マージ、検証用Supabaseでの実環境疎通、PR #35設計とのAPI範囲すり合わせ、各投稿間の関連度設定・マッチング方法の決定。
- 反映状況 — `docs/backend-handover.md`・`docs/README.md`・`docs/decisions/open-questions.md`・`app/invitations.py` 等を `feat/backend-handover` でコミットし `main` 向け PR #37 を作成（レビュー・マージ待ち）。対象Issue更新済み。

### 022 [重要] 議事録を docs/gijiroku.md へ移動しコミット対象に変更

- 日付 — 2026-12-16
- 区分・根拠 — ユーザーの明示指示（チームからの要望）
- 内容 — 議事録を親フォルダのローカル専用ファイルから `koko/docs/gijiroku.md` へ移動し、Gitのコミット対象に含める方針へ変更。AIの判断で議論の方針変更・決定・重要な提案・作業結果・未決事項の区切りごとに継続的に更新する運用は維持する。
- 反映状況 — `docs/gijiroku.md` へ移動しステージング済み。
- 更新関係 — 記録013の保存先方針（リポジトリ外・ローカル専用）を本記録で置き換え、記録013の `[重要]` を解除。

### 021 ローカルSupabaseでメール認証を検証

- 日付 — 2026-12-16
- 内容 — 開発時のみメールログインリンクを利用できるようにした。ローカルSupabaseのメール受信箱でテストメールを確認し、PKCEのコード交換とFastAPIの /me による未所属状態の取得が成功した。
- 環境 — localhost:5173/login と localhost:54324。kokoのコンテナはローカルSupabase Authに接続し、データはComposeのPostgreSQLに保存する。既存 .env の値は変更していない。
- 反映状況 — 設定手順をF01に追記し、d198e68とe99ccc2にローカルコミット。GitHubへのpush前。
- 検証範囲 — APIテスト16件、Webテスト4件、型チェック、Web単体ビルドが成功。メール着信・PKCE交換・未所属確認はローカルサービスで検証済み。ブラウザーでリンクを開いて団体参加・初期プロフィール登録まで通す確認は残っている。
- 文書 — F01の起動手順、バックエンドの環境変数、受入テストに現状を反映。

### 020 ログイン後の初期プロフィール登録を実装

- 日付 — 2026-12-16
- 根拠 — ローカルコミット 22aaf4b とテスト結果。
- 内容 — Googleログイン後は所属とプロフィールの完了状態を確認する。未所属・初期設定前は /onboarding を表示。団体参加後に表示名を登録でき、PATCH /api/v1/me で完了状態を保存する。
- 検証 — PostgreSQLを使ったAPIテスト13件、Webテスト3件、型チェック、Web単体ビルドが成功。
- 残作業 — 実際のSupabase環境でのGoogleログインと招待コードの確認、共有フィールドへの遷移。
- 反映状況 — koko/docs のF01・F02・API・フロントエンド仕様を更新。ローカルコミット済み、push前。


### 019 [重要] 共有フィールドMVPの仕様と実装状況を更新

- 日付 — 2026-12-16
- 根拠 — チームの企画書、承認・登録済みのIssue、作業ブランチ feat/backend-auth の実装とテスト。
- 構成 — Viteの画面でSupabase AuthのGoogleログインを行い、FastAPIにBearerトークンを渡す。投稿と所属はPostgreSQLに保持する。
- 実装状況 — バックエンドの認証・団体参加・投稿・返信・関連候補はPR #33に登録済み。フロントのログイン・招待コード入力はローカルコミット208c267に実装済み。APIテスト13件、Webテスト3件、型チェック、Web単体ビルドは成功。全体ビルドには既存のPlasmic依存エラーがある。
- 残作業 — Supabase実環境のOAuthとDB疎通、招待コードの登録、共有フィールド・投稿・返信・関連表示の画面接続、2ユーザーでの通し確認。投稿上限やUI詳細、旧機能の提出範囲は未決。
- 反映先 — koko/docs/features/F11-shared-feed.md、frontend.md、spec.md、tasks.md、demo.md、tests.md、decisionsの関連文書。関連Issueは受入条件達成とmain反映後に閉じる。


### 018 [重要] 広域times型の基本方針を企画書に整理

- 日付 — 2026-12-15
- 根拠 — ユーザーが共有したKACKYとの会話で、全体フィールドへの自由投稿、投稿からの自動関連判定、可視化、返信による会話の方向に同意。ユーザーから概要完成として企画書作成を依頼された。
- 基本方針 — 個人のtimesを横断する共有フィールドを出発点に、投稿同士の関連を自動で見つけ、本人が相手を探す負担を減らす。返信も投稿として関連判定し、元投稿をたどれるようにする。プロフィール中心の人の推薦は補助候補で未決。
- 目的 — 既存メンバーの新しい交流、低浮上メンバーが関わりたくなる接点、対面や時間の都合で逃した交流の入口、過去の活動や経験の記録。趣味や日常も対象。
- 位置づけの修正 — 公開質問は自由投稿の一種類で、サービス全体をQ&A中心にしない。マッチングは中心機能。手動コミュニティ作成と②新規プロジェクト創出は追加段階。
- 未決 — 投稿項目、判定・タグ付与方法、通知、表示方式、参考関係と実線の操作条件、編集削除、既存F01〜F09との範囲調整。
- 成果物 — LoGeek_アプリ企画書.md。親フォルダのローカル文書として作成。開発用作業分解・受入条件は提案として記載。
- 更新関係 — 記録015のQ&A中心・マッチング補助という整理を更新。記録017の差別化案も本記録を優先する。両記録の重要マークを解除。
- 反映状況 — 企画書とローカル議事録を更新。共有仕様への移行は企画書末尾に手順を記載。

### 017 相手チームが想定する開発への入口と差別化の検討

- 日付 — 2026-12-15
- 根拠 — ユーザーが共有した相手チーム2名との会話。開発をLoGeekの第二の活動の軸とし、開発への関心が薄い人やAtCoderになじめなかった人にも参加の入口を作りたい意向。開発からLTへ進む流れは1名の希望。
- 補足 — 共有画像に作品一覧と技術ノードの表示あり。相手の対象を開発志望者中心とした以前の推測を訂正。
- AI提案 — こちらは普段接点の少ないメンバーが相談し、試した結果が助言した人にも届く体験を重視。LTの練習などを題材に検討する。
- 反映状況 — 差別化案はチームでの検討前。ローカル議事録に記録。

### 016 チームメンバー案 — 挑戦を始めやすくし、経験を次の人へ還元する

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーが共有したチームメンバーの意見と図2枚。機能の合意は未確認。
- 内容 — 何から始めるか分からず、難しさや失敗の不安でアイデアが埋もれるという本人の経験が出発点。プロフィール、アイデア投稿、マッチング、話し合い・チーム結成、共同開発、振り返り、経験還元を構想。初心者・経験者・アイデアがなくても参加したい人の利用例がある。
- 統合案（AI提案） — 共有フィールドの投稿に「やってみたい／最初の一歩が分からない」を含める。①公開質問と活動を添えた助言から小さく試せるようにし、成功・失敗を参照元とともに残す。②継続したい場合のチーム結成・共同開発は別段階。プロフィールによる人の推薦は補助候補。
- 未決事項 — ハッカソンのデモを「初めての挑戦の相談」に置くかと、チーム結成を今回の完成範囲に含めるか。
- 反映状況 — ローカル議事録のみ。正式仕様・Issueへの反映なし。

### 015 公開質問から個人活動をつなぎ、経緯を残す案

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの現時点の構想と対話で具体化した提案。機能のチーム合意は未確認。
- 目的 — LoGeekの勉強・試行・制作途中の活動を共有フィールドで発見し、質問や情報交換を始めるきっかけにする。
- 操作案 — 団体内に公開質問を置く。質問者は元の活動、回答者は参考になる活動を添えられる。試した結果を一文残し、双方の活動からやり取りと結果をたどれるようにする。
- 表示案 — 点線は接点の候補、実線は実際に参考にして試した関係。ニコニコの親作品に近い発想で、参照元と参照された先を両方向から見られる。
- 例 — 文化祭ゲームの敵の移動を質問し、AtCoderでBFSを試した記録を添えて回答する。試した結果が競プロと文化祭制作をつなぐ。うまくいかなかった試行も残せる案。
- 差別化の仮説 — 公開質問の返信に加え、どの活動が別の活動でどう使われたかをたどれる体験にする。もう1チームの初期仕様の中心は作品登録と公開ギャラリーで、技術ノードグラフは後段の計画。
- 範囲案 — ①個人活動のつながりを優先。②新しいプロジェクトの創出は別段階。自動マッチングは質問に気づくための補助候補。
- 反映状況 — ローカル議事録に記録。正式仕様未反映、Discord未投稿。

### 014 [重要] 開発の進め方と役割分担をチームで合意

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーが「それで進めます」と採用し、その後「チームで合意しています」と明示。記録014の開発方針と役割分担はチーム合意済み。各機能の具体的な仕様は今後確定する。
- チームで決めること — 完成範囲、活動投稿の単位と項目、共有空間の表示・操作、関連の判定と点線の意味、交流方法、実線の条件、公開範囲・権限、初回・例外時の動作、受入条件とデモ。①個人活動のつながりを優先し、②プロジェクト創出は分けて検討する。
- ユーザーの担当 — 既存実装と仕様の差を確認し、技術的な実現性を共有。合意した機能をDB・API契約へ具体化し、バックエンドIssueを整理。公開環境で早期疎通し、小さく実装・統合。受入条件・権限をテストし、デモデータと復旧手順を整える。
- PM分担 — ユーザーは技術的な依存関係・実現可能性・統合を調整。PMは全体進捗・会議・発表資料・提出管理を担当する方向で進める。
- 開発手順 — Discordで提案・合意 → 仕様と受入条件の更新・レビュー → API・DBを整合 → Issue分担 → テストと並行実装 → 小さく接続して統合確認。着手条件、PRレビュー、毎日の統合、詰まりの共有はチームで確認する。
- GitHub確認結果 — READ権限かつpush権限なしを再確認。PR作成・マージテストは未実施。直接pushする運用には権限追加が必要。
- 次の作業 — チームで主要操作と必須範囲を確定し、ユーザーがAPI・DB・Issueへ落とし込む。現行F01〜F09の変更はSDD手順に従う。
- 反映状況 — ローカル議事録に記録。正式仕様・Issue・共有AGENTS.mdへの変更なし。


### 013 AIの判断で継続的に議事録を更新する（記録022で保存先方針を失効・更新）

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの明示指示
- 内容 — 今後はAIが判断し、議論の方針変更、決定、重要な提案、作業結果、未決事項が増えた区切りで本議事録を更新する。毎回ユーザーに更新依頼を求めない。会話が進んだ際の更新を意味し、バックグラウンドの定時実行は設定していない。
- 保存先 — C:/Users/kouta/12月ハッカソン/gijiroku.md。ユーザーローカル専用で、kokoリポジトリ内には置かない。共有AGENTS.mdへの追記は撤回済み。
- 反映状況 — 本文書に記録。OS・ツールの書き込み承認が必要な場合はその仕組みに従う。

### 012 GitHub CLIによるIssue作成の動作確認

- 日付 — 2026-12-15
- 区分・根拠 — 実行結果
- 内容 — 公式GitHub CLIをユーザー領域にインストールし、認証完了。CSFreshmenUnion/kokoのIssue一覧取得と「テスト」Issue #13の作成に成功。削除はGitHubの権限不足で失敗したためクローズし、CLOSEDを確認した。完全削除は未完了。
- 注意 — 確認時のリポジトリ権限はREAD。Issue作成は可能だが、削除や直接pushの権限はない。トークンや認証コードを本議事録に記録しない。
- 参照 — https://github.com/CSFreshmenUnion/koko/issues/13
- 反映状況 — リポジトリのコード変更なし。

### 011 チーム共有用の開発フローを作成

- 日付 — 2026-12-15
- 区分・根拠 — ユーザー依頼に対するAIのDiscord投稿文案
- 内容 — 記録009の手順と008の日程をチーム向けに整理。稼働時間・必須範囲・フロント2人の担当境界を先に合わせる。既存Issueとの重複を確認し、仕様・受入条件・APIを合わせて作業を分担する。
- 注意 — Discordへの送信はしていない。チーム合意や正式仕様への反映も未確認。
- 次の作業 — チームの稼働時間と合意内容に応じて計画を更新する。


### 010 [重要] 引継ぎの読み方と更新方法

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの運用指示
- 内容 — 通常は最新10件を参照し、重要マーク付きの有効な記録は件数に関係なく毎回読む。意見案・変更案など次のAIが必要とする情報を残す。
- 反映状況 — 親フォルダの本ローカル文書に運用ルールを記載。共有リポジトリのAGENTS.mdには追加しない。

### 009 開発手順の提案

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの相談に対するAI提案。チーム合意は未確認。
- 内容 — Discordで提案 → 採用と優先順位を合意 → 仕様・受入条件・APIを確認 → 機能の親Issueからフロント・バックを分担 → モックとAPIを並行実装 → 統合確認。担当者以外のレビューなど既存SDD手順に従う。
- 次の作業 — チームで運用を合意する。
- 反映状況 — 正式仕様への変更なし。

### 008 開発日程の目安

- 日付 — 2026-12-15
- 区分・根拠 — AIの計画案。メンバーの稼働時間と合意は未確認。
- 内容 — 12/15に範囲・API・担当を整理し公開環境の土台を用意。12/16に投稿から表示まで接続。12/17夜に主要操作を本番で一周。12/18は検証・修正・発表初稿。12/19は会場確認と最終調整。
- 次の作業 — 各自の稼働時間を集めて調整。現行F01〜F09の範囲変更はチーム合意と仕様更新が必要。
- 反映状況 — docs/tasks.mdへの反映なし。

### 007 [重要] チーム構成と当日締切

- 日付 — 2026-12-15
- 区分・根拠 — ユーザー提供情報・運営スライド
- 内容 — 4人でPM1人、フロント2人、バック1人。ユーザーはバック担当でPMも一部兼務。12/19は13:30集合、14:20〜18:30開発、18:30コードフリーズ。12/20は10:20集合、発表準備のみ、12:25資料提出・接続確認。発表は約5分枠、午後にブース展示。
- 反映状況 — 本文書に記録。既存文書の曖昧なフリーズ時刻より、提供された日程が具体的。

### 006 独自性を集中させる部分

- 日付 — 2026-12-15
- 区分・根拠 — AI提案。採用未確定。
- 内容 — 活動間の関連提案、交流を始める操作、交流結果が空間に残る変化を重点にする。投稿に「話せること・困りごと・次に試したいこと」などの任意の入口を添える案。点線は可能性、実線は当事者が確認した参考・相談などの関係とする案。
- 注意 — 実線になることとプロジェクト化は別。生成条件・公開範囲は未確定。独自性や他チームとの非重複は保証できない。
- 反映状況 — 正式仕様への変更なし。

### 005 [重要] 二段階を分け、個人活動のつながりを優先

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの明示指示とAIの優先順位提案
- 内容 — 今後は①個人の活動同士のつながり、②そこからの新しいプロジェクト創出を分けて検討する。ユーザーの中心構想は断片的な個人活動をつないで可視化し、交流につなげること。
- 提案 — ①を優先する。知る・参考にする・質問や相談をするだけでも価値が成立する。②は希望する人が進む発展段階とする。この優先順位はAIの推薦で、チーム合意は未確認。
- 反映状況 — 正式仕様への変更なし。

### 004 [重要] 重複を避ける条件

- 日付 — 2026-12-15
- 区分・根拠 — ユーザーの希望・報告
- 内容 — 団体対抗ハッカソンでテーマや表現の独自性を強く求めている。同じ団体の別チームが「制作物を分解して知識・担当者へたどる」方向に近い案を扱っているため、この方向を候補から外した。別チームの詳細な範囲は不明。
- 注意 — 他チームや既存サービスとの類似調査は未実施。過去のAIによる独自性の星評価には比較根拠がなく、判断材料にしない。
- 反映状況 — 正式仕様への変更なし。

### 003 表示方法の検討履歴

- 日付 — 2026-12-15
- 区分・根拠 — ユーザー構想とAIの発想案
- 内容 — ユーザーの初期構想は全員が見られる広い仮想空間に活動バブルを置き、既存関係を実線、可能性を点線でツリー状に示すもの。表示方式は引き続き検討中。
- AIの案 — 宇宙、街、群島、森林、路線図、ハニカム、ホワイトボード、地形、レーダー、水槽。別案として未完成の共有、未来比較、活動の軌跡・織物・楽譜、折り紙、過去アイデアの再利用など。いずれも採用未確定。
- 反映状況 — 正式仕様への変更なし。案の数より中心体験を具体化する必要がある。

### 002 [重要] LoGeekの活動と課題

- 日付 — 2026-12-15
- 区分・根拠 — ユーザー提供情報
- 内容 — 情報系サークルLoGeek。週1回AtCoderを解き、解けた人が解説。参加3〜8人、常連約5人。LTは各学期1〜2回。文化祭制作やJPHACK、ローカルサークルステージ、ICPC横浜などの外部イベントに参加。開発経験者は約10人で、多くは3・4年生以上。総人数と団体名の由来は未共有。
- 課題 — 個人の活動や学びがサークル全体につながる機会が少ない。Discordのtimes、LT、勉強会前後の会話はあるが十分でないと感じる。具体的な一件のエピソードは未整理。
- 注意 — 同級生開発グループでは予定調整と学習への取り組み方の差が課題。LoGeek全体にも当てはまるかは未確認。
- 反映状況 — 本文書に背景として記録。

### 001 既存仕様と今回の検討の関係

- 日付 — 2026-12-15
- 区分・根拠 — これまでに読んだ仕様書・決定事項
- 内容 — F01認証、F02プロフィール、F03マップ、F04発見、F05活動募集・つながり、F06共同活動、F07AI提案、F08ゲーム、F09通知。確認時点ではすべて草案。決定事項はFastAPI採用、Googleログインと招待コード、12/18までにF01〜F09を対象とすること。
- 注意 — READMEには旧API構成の記載があり、決定事項を優先する。今回の構想は既存仕様へ未反映で、実装状況も検証していない。次のAIは関連仕様と決定事項の現状を確認する。
- 反映状況 — 本文書以外の仕様変更なし。

## 追加用テンプレート

```markdown
### NNN [重要の場合のみマーク] 件名

- 日付 — YYYY-MM-DD
- 区分・根拠 — ユーザー指示／チーム合意／AI提案／確認した事実など
- 内容 — 意見案・変更案・決定内容を具体的に記す
- 未決事項・次の作業 — 必要なもののみ
- 反映状況 — 関連仕様・Issue・PRへのリンク、または未反映
- 更新関係 — 置き換えた記録IDがあれば記す
```
