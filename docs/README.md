# 仕様書の入口（SDD運用）

現在の基準版：`main` `430d673`（PR #463まで）・クラウド DBは記録069で `0014_organization_settings` 適用済み・公開サーバーの外部ホスティング（#101）はユーザー指示により保留中。実装場所・検証結果・残作業の入口は [status.md](status.md) を参照。

F13は [仕様](features/F13-multi-organization.md) と [Issue対応](multi-organization-issues.md)、F14は [仕様](features/F14-organization-administration.md)、F15（団体プロフィール・非公開アイコン設定、PR #155 マージ・クラウド `0014` 稼働済み）は [仕様](features/F15-organization-settings.md) を参照。不要となった一時引継ぎ書（`antigravity-handover.md` / `backend-handover.md` / `copilot-ux-polish-handover.md` / `pr41-next-steps.md`）は整理・削除済み。

バックエンドの監査結果・新規Issue14件の投稿案は [backend-audit.md](backend-audit.md)。承認後にIssue #88〜#101登録済みであり、改善案を決定済み仕様と扱わない。

現在の実装場所・検証結果は最初に [status.md](status.md) で確認する。main、未マージのローカル実装、画面接続待ちを混同しない。過去の進捗は議事録とGit履歴へ残し、現在版の文書に古い状態を重ねない。

## 文書一覧

| 文書 | 内容 |
| --- | --- |
| [status.md](status.md) | 最新mainの実装・クラウド0014適用記録・検証と残作業 |
| [runtime-verification.md](runtime-verification.md) | 通常Web/APIの起動・クラウド疎通・OAuth開始・PC/スマホ確認と再起動方法 |
| [spec.md](spec.md) | 全体仕様（原本） |
| [api.md](api.md) | API契約 |
| [database.md](database.md) | DB定義 |
| [benchmarks.md](benchmarks.md) | 100人規模SQL性能・Auth遅延耐性ベンチマーク結果（#97/#98） |
| [cloud-database.md](cloud-database.md) | SupabaseクラウドDBへの接続・データ移行・切り替え |
| [backend.md](backend.md) | バックエンド設計 |
| [auth-providers.md](auth-providers.md) | 複数ログイン方式のAPI契約・Supabase設定・受入条件 |
| [mvp-verification.md](mvp-verification.md) | MVPの統合確認の範囲・手順・結果 |
| [samples/](samples/) | フロント向けの応答サンプルJSON |
| [samples/README.md](samples/README.md) | 現在のmain用JSONと過去のF12サンプル |
| [deploy.md](deploy.md) | デプロイ手順（未実施） |
| [frontend.md](frontend.md) | 画面・フロントエンド設計 |
| [features/](features/) | 機能ごとの仕様と受入条件 |
| [F11 共有フィールド](features/F11-shared-feed.md) | 現行MVPの投稿・返信・関連候補 |
| [F12 アカウント・交流・投稿管理](features/F12-account-social-management.md) | main実装済みの契約・クラウド適用・残る実環境確認 |
| [F14 団体作成・管理](features/F14-organization-administration.md) | 団体作成・招待コード再発行・作成者/指定管理者権限の仕様と受入条件 |
| [F15 団体プロフィール・アイコン設定](features/F15-organization-settings.md) | 作成者/指定管理者による団体名・紹介・非公開アイコン（PNG/JPEG/WebP 2MB→256px PNG）管理の仕様と受入条件 |
| [F16 活動量ランキング](features/F16-activity-ranking.md) | 団体内の投稿・返信・受け取りいいねの日/月/年集計 |
| [F17 上部操作のサイドバー統合](features/F17-sidebar-navigation.md) | 全画面共通サイドバー、画面固有ツール、折りたたみ/モバイル挙動の仕様 |
| [tests.md](tests.md) | 受入テスト |
| [non-functional.md](non-functional.md) | 非機能要件と表現のルール |
| [demo.md](demo.md) | デモシナリオ |
| [wireframes.md](wireframes.md) | 画面の配置図 |
| [ui-messages.md](ui-messages.md) | 表示文言 |
| [seed-data.md](seed-data.md) | シードデータ |
| [workflow.md](workflow.md) | Git・PR・共有の進め方 |
| [plasmic-guide/](plasmic-guide/README.md) | はじめての Plasmic Studio（画面編集の使い方） |
| [dev-environment.md](dev-environment.md) | 開発環境のURLと開発ツール |
| [decisions/decided.md](decisions/decided.md) | 決定事項 |
| [decisions/open-questions.md](decisions/open-questions.md) | 未決事項と推奨案 |
| [tasks.md](tasks.md) | タスクと日程 |
| [issues-inventory.md](issues-inventory.md) | FE/BEを含む全開発・企画79件の棚卸し |
| [issues-summary.md](issues-summary.md) | GitHub Issue 要約書（OPEN/CLOSED・残作業・優先度一覧） |

## 文書の優先順位

優先順は `decisions/decided.md` → `spec.md` → 各文書。食い違いを見つけたら実装を止め、PRで両方をそろえる。

## 1機能の進め方

1. **仕様**: `features/Fxx-*.md` を読み、未決事項を解消する。
2. **レビュー**: 担当者以外が1人以上確認し、状態を「確定」にする。
3. **契約**: `api.md` と `database.md` を更新する。画面と API はここから並行して作れる。
4. **テスト**: 受入条件をテスト項目にする。
5. **実装**: フロントはモックで、API は契約どおりに作る。
6. **統合・確認**: 受入条件を全部確認し、状態を「完了」にする。

機能の状態: `草案` → `確定` → `実装中` → `完了`

## PR完了条件

- [ ] 受入条件を満たす
- [ ] `pnpm typecheck`、`pnpm test`、`pnpm test:api`が成功する
- [ ] 仕様と実装に差がない
- [ ] 秘密情報を含まない
- [ ] レビュー済み

## 新しい機能を足すとき

[features/_template.md](features/_template.md) をコピーして使う。

## AIへの依頼例

> AGENTS.md を読んで、docs/features/F02-profile.md の受入条件を満たす実装をして。未決事項があれば実装前に質問して。
