# GitHub Issueの現在地

F13・F14（PR #125）および監査P2の `#95/#97/#98`（PR #129）は `main` 反映・クラウド `0013` 適用・通常Web/API起動まで完了。`#112〜#121` および `#95/#97/#98` はユーザー要約承認まで OPEN を維持する。公開デプロイ（#101）はユーザー指示により一旦保留。現在地の詳細は [status.md](status.md)。

更新：2026-12-19。GitHubの状態とローカル検証記録を整理。CLOSEDは今回すべての受入条件を独立再検証した意味ではない。

## 現行アプリの残作業

| Issue | 状態 | 内容 | 次の作業 |
| --- | --- | --- | --- |
| [#57](https://github.com/CSFreshmenUnion/koko/issues/57) | OPEN | [フロントエンド] 複数ログイン方式対応（Google・メール・Discord・GitHub・Slack） | 採用5方式の設定有効。実OAuthは未確認。F13の入口変更は#118/#119。 |
| [#90](https://github.com/CSFreshmenUnion/koko/issues/90) | OPEN | [バックエンド] [P2] メンバー一覧の取得件数に上限とページングを設ける | メンバー一覧ページングの契約検討。 |
| [#91](https://github.com/CSFreshmenUnion/koko/issues/91) | OPEN | [バックエンド] [P2] 活動一覧を上限付きで取得できるようにする | 活動一覧の範囲・ページング検討。 |
| [#92](https://github.com/CSFreshmenUnion/koko/issues/92) | OPEN | [バックエンド] [P2] 活動内投稿の全件取得を見直す | 活動内投稿ページング検討。 |
| [#95](https://github.com/CSFreshmenUnion/koko/issues/95) | OPEN | [バックエンド] [P2] リモートDB接続のTLS設定を検証する | PR #129でTLS強制設定・`--check-tls`・クラウドDB確認完了。承認後クローズ候補。 |
| [#97](https://github.com/CSFreshmenUnion/koko/issues/97) | OPEN | [バックエンド] [P2] フィード・関連候補の性能を架空データで計測する | PR #129で100人規模ローカル計測完了（全p99＜125ms・[benchmarks.md](benchmarks.md)）。承認後クローズ候補。 |
| [#98](https://github.com/CSFreshmenUnion/koko/issues/98) | OPEN | [バックエンド] [P2] Supabase認証確認の遅延と障害時挙動を計測する | PR #129で16並列遅延・429/5xx/タイムアウト503失敗テスト追加完了。承認後クローズ候補。 |
| [#99](https://github.com/CSFreshmenUnion/koko/issues/99) | OPEN | [バックエンド] [P1] 採用OAuth方式の設定と実ログインを検証する | OAuth実ログイン→/meを各方式で確認。設定有効化だけで完了としない。 |
| [#100](https://github.com/CSFreshmenUnion/koko/issues/100) | OPEN | [バックエンド] [P1] 実認証を通した複数ユーザー・別団体の最終確認をする | 現行実認証・複数利用者/別団体の通し。F13の自動検証は#116/#121。 |
| [#101](https://github.com/CSFreshmenUnion/koko/issues/101) | OPEN | [バックエンド] [P1] 公開環境でのAPI・DB接続を検証する | ユーザー指示により本番サーバー公開は一旦保留中。再開決定後に検証。 |
| [#106](https://github.com/CSFreshmenUnion/koko/issues/106) | OPEN | [フロントエンド] 投稿関連度表示とコミュニティ泡フィールド（/posts/field・/related拡張対応） | PR #109はmain反映済み。全受入確認と未通過E2Eを残す。 |
| [#127](https://github.com/CSFreshmenUnion/koko/issues/127) | OPEN | [フロントエンド] F14・OAuth・コミュニティ表示の最終受入確認 | F14導線・採用OAuth実画面・関連/コミュニティ表示の最終受入確認。 |

## F13 複数団体・ひな形プロフィール（main反映・クラウド0012以降稼働済み）

体験とAPI/DB契約はユーザー承認済み。BE/FE実装・main反映・クラウド移行・通常画面起動確認が完了。承認後にクローズ整理予定。[F13](features/F13-multi-organization.md)と[詳細な作業・受入条件](multi-organization-issues.md)。

| Issue | 状態 | 内容 | 依存・着手条件 |
| --- | --- | --- | --- |
| [#112](https://github.com/CSFreshmenUnion/koko/issues/112) | OPEN | [バックエンド] 複数所属・団体プロフィールのDB移行 | DB移行。#114と同時公開、単独本番適用禁止。 |
| [#113](https://github.com/CSFreshmenUnion/koko/issues/113) | OPEN | [バックエンド] 全体プロフィール自動作成・所属一覧・複数団体参加API | 全体自動設定・一覧・参加。依存#112。 |
| [#114](https://github.com/CSFreshmenUnion/koko/issues/114) | OPEN | [バックエンド] 全団体APIの団体明示と認可・旧API互換 | 団体指定認可と旧API互換。依存#112/#113。 |
| [#115](https://github.com/CSFreshmenUnion/koko/issues/115) | OPEN | [バックエンド] 団体プロフィールの編集・作者表示・公開範囲の分離 | 団体プロフィール・作者表示。依存#112/#114。 |
| [#116](https://github.com/CSFreshmenUnion/koko/issues/116) | OPEN | [バックエンド] 複数団体の移行・認可・同時操作の統合検証 | BE統合検証。依存#112〜#115。 |
| [#117](https://github.com/CSFreshmenUnion/koko/issues/117) | OPEN | [フロントエンド] 本人用の全体プロフィール画面・自動設定案内 | 全体プロフィール管理。依存#113。 |
| [#118](https://github.com/CSFreshmenUnion/koko/issues/118) | OPEN | [フロントエンド] 所属団体一覧・招待参加・初期プロフィール確認 | 一覧・参加・初期コピー確認。依存#113/#115/#117/#119。 |
| [#119](https://github.com/CSFreshmenUnion/koko/issues/119) | OPEN | [フロントエンド] 団体URLとAPIクライアントをタブごとに分離 | 団体URL・API接続。依存#114。 |
| [#120](https://github.com/CSFreshmenUnion/koko/issues/120) | OPEN | [フロントエンド] 団体プロフィールの編集・閲覧と作者表示 | 団体プロフィール画面。依存#115/#119。 |
| [#121](https://github.com/CSFreshmenUnion/koko/issues/121) | OPEN | [フロントエンド] 団体別キャッシュ・下書き・全タブログアウトと2タブE2E | 状態分離・全タブログアウト・2タブE2E。依存BE群と#117〜#120。 |

## 既存の完了項目

- #1〜#11、#18/#19、#23〜#27、#29〜#32、#38、#43〜#48：GitHubでCLOSED。認証・MVP・F12の経緯は議事録と既存PR参照。公開デプロイ未確認は#101に残す。
- #56/#59〜#78：GitHubでCLOSED。UI改善がmainへ反映されている。E2E定義の構文/重複問題は別途解消が必要。
- #88/#89/#93/#94/#96：PR #110でmain反映済み・CLOSED。障害JSON/readiness/期限/テストDB保護/ログ。
- #108：Googleの設定追加としてCLOSED。実ログインは#99。
- PR #105/#109：BE関連度APIとFEコミュニティ画面がmainへ反映済み。#106はOPENのため自動クローズしない。

## 整理方針

Issueの本文整理13件（#112〜#121、#100/#106/#57）はユーザーの要約承認後に反映済み。既存の受入条件・担当・ラベル・状態を保持し、新規作成/クローズなし。個人への割り当てはしていない。開発以外の相談・テストIssueは触っていない。
