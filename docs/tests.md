# テストと受入確認

## 2026-12-19 全PR統合後

Web133件・API396件（専用ローカルDB、skipなし）成功。ブラウザ20件成功・設定依存32件skip。型チェック・Web本番ビルド・Docker内の全体ビルド（Storybook/Plasmic含む）成功。追加の#533未保存遷移と#647ドロワーのリサイズ回帰、#642アバター3件も成功。DOMテストの並列数は2・上限30秒とし、Reactの反映待ちを明示。Cloudflare中継は `node test/cloudflare-worker.test.mjs` の4件成功。公開Webは200、公開APIと実ログインは接続設定・Tunnel認証待ち。

最新参照コードはmain `576c14f`。以下は実行時点ごとの履歴であり、最新mainの全テスト成功を意味しない。F16のAPI/Webテスト、話題別UIのE2E、共有設定のteamEnvテストはコードに追加済み。

## F11 移動直後のクリック

- 現行仕様の「ドラッグ後のクリックでは開かない」と話題カルーセルのドラッグ/スワイプに含まれるため、仕様変更は不要。
- 環境: ローカル Chromium / Playwright、`/preview/home` の架空データ。カルーセル遷移は `prefers-reduced-motion: reduce` で演出を省略して確認。
- `pnpm exec playwright test e2e/home.spec.ts -g "dragging a bubble|swiping a topic card"`: **2 passed**。
- バブルをドラッグして離した直後に話題が開かないこと、その後の通常クリックでは開くことを確認。2件ある `#Python` の投稿カルーセルを1件目から2件目へスワイプした直後も、2件目の投稿詳細が誤って開かず、選択中の投稿だけが切り替わることを確認。

## F17 上部操作のサイドバー統合

- ホームの見出し・検索・表示形式・浮遊停止・話題の絞り込み/件数/全画面/配置リセットがサイドバーにあり、メイン上部に重複表示されないことを確認する。
- 投稿作成の主要アクション「＋ 投稿する」を残し、重複する「投稿作成」ナビ項目がないことを確認する。
- 折りたたみ時は検索・画面操作アイコンからサイドバーを開き、検索欄へフォーカスできることを確認する。
- 375px幅でドロワー内の操作が使え、メイン画面との横はみ出しやスクロール干渉がないことを確認する。
- 話題カルーセルを開くと、サイドバーを含むビューポート全体がダイアログで覆われることを確認する。
- 所属団体、全体プロフィール、団体管理、ログイン画面で、認証・団体コンテキストに応じたリンクとページタイトルを確認する。未認証では認証済みリンクを表示しない。
- 自動検証: `ux.test.tsx`, `Discovery.test.tsx`, `ActivityRanking.test.tsx`, `e2e/home.spec.ts`。
- 2026-12-19追加確認（`test/kacy-local-integration`）: `pnpm exec playwright test e2e/home.spec.ts -g "swiping a topic card"` **1 passed**。ダイアログの左上が `(0, 0)` で、幅・高さがビューポートと一致することを確認。`pnpm typecheck` 成功。
- ローカル結果（main `576c14f` 取り込み後）: `pnpm typecheck` 成功、`pnpm test` **118 passed**、`pnpm --filter @karno/web build` 成功、`pnpm test:e2e` **20 passed / 32 skipped**。実API/認証環境が必要なE2Eはskipであり、実認証の完了を示さない。
- `pnpm build` は `plasmic/packages/host` の `./update_version.sh` を Windows のコマンドシェルで実行できず失敗。Web単体の本番ビルドは成功。外部取り込みコードの `plasmic/` は変更していない。

## F16 活動量ランキングAPI

- `pnpm test:api` は実行を試みたが、`uv` が `apps/api/.venv/Scripts/python.exe` の起動を Windows Application Control に拒否され終了コード2。`TEST_DATABASE_URL` も未設定のため、APIテストは未実行（クラウドDBへ接続していない）。

## F15 団体プロフィール・アイコン設定の確認（2026-12-19, `feat/organization-settings`）

- **API 全件**: `REQUIRE_DB_TESTS=1`・専用ローカル `koko_latest_test`（`0014_organization_settings` 適用）上で **372 passed / skip なし**（`test_organization_settings.py` の権限境界・形式/2MiB/画素数検証・EXIF反映・256px PNG化・メタデータ除去・処理後権限再確認・非公開配信・`test_openapi.py` バイナリ `requestBody` 確認を含む）。
- **Web / 型 / ビルド**: `NODE_OPTIONS=--no-experimental-webstorage pnpm test` で **14ファイル・98 passed**、`pnpm --filter @karno/web build`（`tsc --noEmit && vite build`）成功。
- **Playwright E2E**: 隔離 API（47522）・Web（47520）・代役 Auth（47521）・`koko_latest_test` で `e2e/organization-admin.spec.ts` **1 passed (7.2s)**（団体名/紹介更新、PNGアップロード→ヘッダー `blob:` 反映→リロード永続化、375px横はみ出しなし、標準アイコン復帰、管理画面からのサイドバー「ホーム」遷移、指定管理者の紹介更新・コード再発行・権限剥奪）。
- **E2E で発見・修正した UI バグ 2件**:
  1. `OrganizationProfileEditor.tsx`: `<label>` が入力済み `<textarea>` を内包しアクセシブル名が崩れていた問題を `htmlFor`/`id` 明示紐付けへ修正。
  2. `Sidebar.tsx` / `HomePage.tsx`: `/orgs/:id/admin` 表示中に「ホーム」リンクが `active` 扱いとなりクリック遷移しなかった問題を `managing` 状態追加で修正。
- その後PR #155をマージし、記録069でバックアップ・照合付きクラウド0014適用と当時のreadiness成功を確認。クラウドDBへのpytestは実行していない。

## チーム共有の開発用ログイン（2026-12-19）

型チェック、Web94件、本番Webビルド成功。DEV/フラグの非表示、本番ビルドでフラグtrueでも入口を除外、二重送信・失敗時メール保持/秘密入力消去を確認。開発フラグ有効時のAuth導線12件と、PKCE/375pxパスワード失敗・再試行6件を確認。共有ComposeのクラウドDB上書きと共通URL/公開キー/開発フラグも検証。

専用2アカウントで実Supabaseのパスワード認証、ブラウザ所属一覧、作成者の専用団体作成/管理権限、参加者の未所属を確認。後からの招待参加を試せるよう一般ユーザーは未参加のまま。これは4OAuthの実完了・複数人会話全工程の完了とは区別する。手順はルートREADME、資格情報はGit対象外の私的README。

## 通常環境の読み取り確認（2026-12-19）

main 42720aeで通常Web/APIを起動。クラウドスキーマ/TLS、Web経由ready200、匿名3APIの401、5認証方式の有効設定、4OAuth開始の302と認証先、PC/375px表示・横はみ出しなし・pageerrorなしを確認。実OAuth完了とは区別する。[手順と結果](runtime-verification.md)。製品コード変更や全スイートの重複実行はしていない。

## OPEN PR統合確認（2026-12-19、PR #140）

- 対象8件：#128/#130/#131/#132/#133/#134/#136/#140。競合時も双方の受入条件を保持。
- 統合候補の型チェック・Web90件・Web本番ビルド成功。API350件成功（ローカル専用DB、skipなし）。共有mainではPlasmic/Storybookを含む全体ビルドも成功。
- ブラウザ42項目は修正後の再実行を含む分割検証で全項目成功。その後、固定コミットで42件を一括再実行し42 passed / skipなし：認証/ホーム/PKCE等28件、複数団体4件、団体管理1件、複数ユーザー9件。ローカルAPI/DBと代役Authを使用し、実OAuth完了の代替とはしない。
- 実行設定は既存の隔離検証に加え、`E2E_STORAGE_KEY=sb-127-auth-token`、`E2E_SUPABASE_URL=http://127.0.0.1:47521`、`LOGIN_PKCE_E2E=1` を指定。各スイート有効化フラグと1ワーカーを使用する。

## BE契約・決定性強化（PR #135）と UX 仕上げ・デモ台本統合（PR #137）（2026-12-19）

- **PR #135（BE 契約・決定性）**: `REQUIRE_DB_TESTS=1`・専用ローカル `koko_latest_test` 上で API **350 passed / skip なし**（`test_openapi.py` 全74操作 `422` ゼロ/全リクエスト `additionalProperties=false`、`test_validation.py` 未知キー/NUL/孤立サロゲート、`test_reliability.py` `GET /me` タイムアウト、`test_matching.py` 100件決定性を含む）。Markdown 相対リンク切れ0件。
- **PR #137（UX 仕上げ・デモ台本・Copilot 統合）**: `NODE_OPTIONS=--no-experimental-webstorage pnpm test` で Web **13ファイル・79 passed**、`pnpm --filter @karno/web build`（`tsc --noEmit && vite build`）成功。`e2e/home.spec.ts` モバイル375pxプロフィール編集 E2E 追加。

## バックエンド監査 P2 検証・ベンチマーク（2026-12-19, #95・#97・#98）

- **API 全件**: `REQUIRE_DB_TESTS=1`・専用ローカル `koko_latest_test` 上で **321 passed / skip なし**（`test_db.py` リモート TLS 検証 15件、`test_auth_resilience.py` 16並列遅延・失効・障害 fail-closed 4件を含む）。
- **Web / Storybook / E2E 再検証**: `pnpm typecheck`、`vitest run` **76 passed**、`@karno/web` 本番ビルド、`pnpm storybook:build`、および隔離環境 Playwright E2E **27 passed / skip なし**を確認。
- **100人規模ローカル性能計測（#97）・Supabase 読み取り確認**: [benchmarks.md](benchmarks.md) を参照。クラウド DB に対し読み取り専用の `python -m app.db --check-schema --check-tls` を実行し、`PostgreSQL readiness OK (remote TLS active).` を確認（クラウドへの pytest・負荷投入は未実施）。

## F14実装・クラウド反映の確認（2026-12-19）

- PR #125（`4c58e76`）および GitHub Actions CI：専用ローカル PostgreSQL `koko_latest_test` 上で `0013_organization_admin` の `upgrade head` / `downgrade -1` / `upgrade head`、`REQUIRE_DB_TESTS=1` での API 統合テスト **305件・skip なし**（`test_organization_admin.py` 6件を含む）、Web 型チェック、`vitest run` **76件**、`@karno/web` 本番ビルド成功。
- 隔離 API（47522）・隔離 Web（47520）・代役 Auth（47521）・`koko_latest_test` で Playwright E2E **全 27件（1ワーカー・skip なし）**成功。
- クラウド DB 反映（Stage 2）：事前バックアップ `cloud-before-f14-20261218T153940Z.dump`（`pg_restore --list` 検証済み）後に `0013` を適用し、全 15 テーブルの元データ件数/SHA-256 一致、承認済み 1 組の作成者・`admin` 割当後の他行/非 role 列一致、RLS/TLS 維持を確認。最新 `main` で起動した Web（47310）・API（47311）経由で `GET /api/ready` 200（`database=ok`, `schema=ok`）、未認証 `/api/v1/account` 401、OpenAPI の F14 エンドポイント掲載、`/organizations` 200 を確認。クラウド DB へ pytest は実行していない。

F13利用開始確認：PR #123/main e89c0faとクラウド0012を反映。既存14テーブルの元列の件数/ハッシュ・profileコピー・RLS/TLSを確認。Web経由ready200、未認証account401、ログイン画面のpageerrorなし。実データへのpytestや実ユーザーOAuth試行はしていない。


## F13機能ブランチの実装確認

- `pnpm typecheck`、`pnpm test`（Web73件）、`pnpm build`（Plasmic/Storybook含む）、`pnpm test:api`（専用ローカルDB299件・skipなし）成功。Node/pnpmのローカル一時設定は[開発環境](dev-environment.md)を参照。
- 実API＋専用DB＋代役AuthのChromiumで、同一アカウントの2団体/2タブ、団体別名前・投稿・下書き、全タブログアウト、画面からの招待参加・初期コピー・団体別編集を確認。既存2ユーザー通し6件を含め、全E2E26件が1ワーカー・全有効・skipなしで成功。
- 既知のE2E構文エラー/重複テスト名を修正し、認証導線を所属一覧/団体URLへ移行。検索は現在の一覧表示へ合わせて検証し、配置リセットは同一コミュニティ内の移動として検証する。
- 0010の架空データから0012へ移行し非公開プロフィール/投稿を保持。単一所属のdowngrade/re-upgrade成功、複数所属のdowngradeはデータを消さず拒否。
- 当時はクラウド0010・本番移行未実施だった。その後0013まで適用済み。実OAuthと公開環境は引き続き未検証。以下のmain fdee73bに関する未通過の記述は当時の履歴で、F13ブランチの結果とは区別する。

## 2026-12-18 main fdee73bのローカル再検証

- 型チェック成功、Web68件成功（Node 24ではNODE_OPTIONS=--no-experimental-webstorageが必要）、API290件成功・skipなし。DBは専用ローカルkoko_latest_test、Alembic head適用。全体ビルド成功（Plasmicの既存警告あり）。
- Chromiumのprofile-leave 1件成功。独立したプレビュー確認で表示・投稿成功、375pxで横はみ出しなし・pageerrorなし。
- 未通過：home.spec.tsの構文エラー、auth-navigation.spec.tsの同名テスト重複により該当E2Eは実行前停止。製品の実行時エラーと混同しない。実OAuth・実認証複数ユーザーの確認は今回行っていない。
- 最新APIを再起動し/api/readyでdatabase/schemaともok（200）。クラウド実データへpytestやDMLは行っていない。


F13の追加受入条件（機能ブランチで検証済み）：既存単一所属からの保持移行、A/B両所属ユーザーでのID/カーソル混在拒否、全体→団体の初期コピーと独立編集、2タブのURL/下書き/遅延応答分離、全タブログアウト。[F13](features/F13-multi-organization.md)と[BE5/FE5](multi-organization-issues.md)。実装と同時にAPI/Web/E2Eへ受入条件を追加し、上記の結果を確認した。

## 最新取り込みの確認

PR #110はmain 1990205へマージ済み。GitHubでapi/verifyの全チェックSUCCESSを再取得確認した。PR #105もマージ済み。今回の文書同期では既存CI結果を参照し、DB・製品コードを変更せず全スイートの重複実行はしない。Google設定の有効確認と実OAuth成功は区別する。

## 監査の追加検証（2026-12-18）

- 対象main 2fae520。DB接続依存へOperationalErrorを注入し、GET /api/v1/membersが500/text/plainとなることをTestClientで確認。同時にhealthは200。実DBには接続していない。
- 孤立サロゲートは招待入力・活動投稿のPydanticモデル双方でValidationError。HTTP 500の不具合として登録しない。
- 追加の受入条件は[監査案A01〜A14](backend-audit.md)。今回の変更は文書のみで、製品コードの修正や既存スイートの再実行はしていない。

更新：2026-12-19。対象コードと検証環境を分ける。

| 対象 | 環境 | 結果 |
| --- | --- | --- |
| F12 9ebd4f1 | 専用ローカルPostgreSQL | API223件、0010巻戻し/再適用・権限/競合成功。現在はmain反映済み |
| PR #79のmain統合版 | 0010対応の専用ローカルDB | API262件成功・skipなし |
| 同じPRのWeb | 隔離worktree | 型、38テスト、Web本番ビルド成功。pnpmの自動再配置を避け既存ツールを直接実行 |
| PR #105（feat/post-relevance-clustering） | GitHub Actions CI（PostgreSQL 17 / Web） | API268件成功・skipなし、verify（型・Webテスト・Webビルド）成功（mainマージ済み） |
| P1信頼性・readiness・タイムアウト・DB保護（#88/#89/#93/#94/#96） | ローカル単体＋GitHub Actions CI（PostgreSQL 17） | DB障害JSON応答（503/500・rollback・非漏えい）、`/api/ready`、ロック競合タイムアウト＋復旧、`X-Request-ID`、`TEST_DATABASE_URL`誤接続拒否・`REQUIRE_DB_TESTS=1`ガードを追加・検証 |
| 統合前の全体ビルド | ローカル | Plasmicを含むpnpm build成功。main統合後の再確認はWebビルド |
| 実メール認証1人 | クラウドAuth＋アプリDB | 招待参加/表示名/投稿/再取得/いいねを確認 |
| クラウドDB移行/0010 | Supabase PostgreSQL | 内容照合/RLS、限定API保存・編集削除確認。本人ID指定の制御呼び出しを含む |

## 必須チェック

pnpm typecheck、pnpm test、pnpm build、API変更時はpnpm test:api。DBテストは専用ローカルDBへ接続し、CIでは `REQUIRE_DB_TESTS=1` により `TEST_DATABASE_URL` なしの無言skipを禁止する。`db_guard.py` により Supabase 接続先および明示許可のないリモートDBへの pytest 接続は起動前に遮断される。クラウド実データへpytestを実行しない。DB削除禁止。

## 未確認

- Discord/GitHub/Slackの実OAuth。Googleは設定有効化済み・実ログイン未確認。
- 実認証・別ブラウザでの同団体A/Bと別団体C、投稿/関連/返信/F12の通し。
- 公開デプロイ環境での動作と発表用デモ。
- UI改善Issueの各受入条件。GitHubでCLOSEDでも、今回独立に全項目を再検証した意味ではない。

再現手順と結果は[mvp-verification.md](mvp-verification.md)、各OAuthは[auth-providers.md](auth-providers.md)。秘密値を記録しない。
