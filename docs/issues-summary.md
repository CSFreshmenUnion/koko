# GitHub Issueの現在地

追加：[複数団体のBE5件/FE5件](multi-organization-issues.md)を要約承認後に#112〜#121へ登録済み。目的・対象・作業・受入条件・依存を記載。既存Issueの担当/ラベル/状態は変更していない。

## 新規バックエンドIssue（#88〜#101登録済み）

2026-12-18再取得：#88/#89/#93/#94/#96はPR #110でCLOSED。#90/#91/#92/#95/#97/#98/#99/#100/#101はOPEN。承認後に9件の本文を同期し、#108はGoogle設定有効化確認を記録してCLOSED。#106はPR #109がOPENで未完了。Googleの実ログイン確認は#99に残す。既存の担当・ラベルは変更していない。

[backend-audit.md](backend-audit.md)に14件の目的・根拠・作業・受入条件・未決事項を記載。A01は障害応答の再現、A02〜A11は運用改善/調査、A12〜A14は実環境検証の残作業。要約承認後、GitHub #88〜#101へ投稿済み。既存Issueの状態・担当は変更しない。

更新：2026-12-18。承認後のGitHub状態を反映。対象10件の本文を更新し、#43/#45/#47を完了としてクローズ済み。mainにF12反映済み、認証PR #79は現時点でmain反映済み。

| Issue | 状態 | 内容 | 現在地・次の作業 |
| --- | --- | --- | --- |
| [#1](https://github.com/CSFreshmenUnion/koko/issues/1) | CLOSED | [P0] 開発環境・CI・デプロイ | mainは0010まで実装済み。クラウドSupabase DBへ移行・接続済み。認証とクラウドComposeの追加はmain反映済みのPR #79。 PR #79レビューと公開デプロイ先・チーム起動再現を確認。DB削除禁止。 |
| [#2](https://github.com/CSFreshmenUnion/koko/issues/2) | CLOSED | [バックエンド] Supabase Auth連携と団体参加API | 実メールログイン→招待→表示名→投稿を確認済み。クラウドDBは0010。メール/Discord/GitHub/Slack有効、Googleは設定有効化済み・実ログイン未確認。PR #79はMERGED。 各OAuthの実ログイン、複数ブラウザ/別団体/期限切れを確認する。 |
| [#3](https://github.com/CSFreshmenUnion/koko/issues/3) | CLOSED | [P0] F02・F04 プロフィール・検索・推薦API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#4](https://github.com/CSFreshmenUnion/koko/issues/4) | OPEN | [P0] F03・F05 つながり申請・承認とグラフAPI | 既存Issueの残作業を確認。旧グラフ/活動等の範囲は別途判断。 |
| [#5](https://github.com/CSFreshmenUnion/koko/issues/5) | CLOSED | [P0] F05 活動募集・招待・参加API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#6](https://github.com/CSFreshmenUnion/koko/issues/6) | CLOSED | [P0] F06 共同活動・成果投稿API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#7](https://github.com/CSFreshmenUnion/koko/issues/7) | CLOSED | [フロントエンド] ログイン・団体参加と画面のアクセス制御 | mainに認証・所属保護あり。通常メールリンクと管理設定はmain反映済みのPR #79。メール/Discord/GitHub/Slack有効、Google設定有効化済み・実ログイン未確認。 採用5方式をフロントへ接続し実ログインを確認。Apple/Azure保留、X/Spotify削除。既存の401/403/利用者切替条件を維持。 |
| [#8](https://github.com/CSFreshmenUnion/koko/issues/8) | CLOSED | [P0] F04・F05 ホーム・メンバー発見画面 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#9](https://github.com/CSFreshmenUnion/koko/issues/9) | OPEN | [P0] F03 つながりマップ画面 | 既存Issueの残作業を確認。旧グラフ/活動等の範囲は別途判断。 |
| [#10](https://github.com/CSFreshmenUnion/koko/issues/10) | OPEN | [P0] F05・F06 活動募集・参加・成果投稿画面 | 既存Issueの残作業を確認。旧グラフ/活動等の範囲は別途判断。 |
| [#11](https://github.com/CSFreshmenUnion/koko/issues/11) | CLOSED | [P0] MVPの統合・デモ通し | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#18](https://github.com/CSFreshmenUnion/koko/issues/18) | CLOSED | [フロントエンド] 共有フィールド・関連投稿・返信の画面設計 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#19](https://github.com/CSFreshmenUnion/koko/issues/19) | CLOSED | [バックエンド] 投稿・返信・関連候補のAPIとDB設計 | 9ebd4f1のF12コードと0010はmain cc640b1へマージ済み。クラウドDBにも0010適用済み。 F12の追加PRは不要。PR #79の認証・環境設定をレビューし、OpenAPI/サンプル/型/接続先の版を一致させる。 |
| [#23](https://github.com/CSFreshmenUnion/koko/issues/23) | CLOSED | [バックエンド] 投稿・返信・タグのDB構成 | クラウドへ0001〜0010適用済み。全アプリテーブルRLS有効。移行前バックアップとローカル元データを保持。 別環境への適用は対象/バックアップ/コード版を確認。DB削除禁止。実データのクラウドにpytestを向けない。 |
| [#24](https://github.com/CSFreshmenUnion/koko/issues/24) | CLOSED | [バックエンド] 投稿の作成・一覧・詳細API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#25](https://github.com/CSFreshmenUnion/koko/issues/25) | CLOSED | [バックエンド] 返信の作成と会話の取得API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#26](https://github.com/CSFreshmenUnion/koko/issues/26) | CLOSED | [バックエンド] 理由付きの関連投稿API | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#27](https://github.com/CSFreshmenUnion/koko/issues/27) | CLOSED | [バックエンド] MVPのAPI統合テストとフロント接続確認 | F12はmain反映済み。PR #79統合版でAPI262件・skipなし、Web38件/型/Webビルド成功。実メール1人の通しとクラウド限定保存確認も成功。 実OAuthと実ブラウザ同団体2人＋別団体1人、公開デプロイの通しを別々に確認・記録する。 |
| [#29](https://github.com/CSFreshmenUnion/koko/issues/29) | CLOSED | [フロントエンド] 共有フィールドと新規投稿フォーム | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#30](https://github.com/CSFreshmenUnion/koko/issues/30) | CLOSED | [フロントエンド] 投稿詳細と返信の表示・送信 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#31](https://github.com/CSFreshmenUnion/koko/issues/31) | CLOSED | [フロントエンド] 理由付きの関連投稿を表示する | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#32](https://github.com/CSFreshmenUnion/koko/issues/32) | CLOSED | [フロントエンド] MVPの画面結合と2ユーザーでの確認 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#38](https://github.com/CSFreshmenUnion/koko/issues/38) | CLOSED | [フロントエンド] 共通レイアウトとPR #35追加機能（泡UI・検索・いいね・設定等）の整理・実装 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#43](https://github.com/CSFreshmenUnion/koko/issues/43) | CLOSED | [バックエンド] プロフィール別投稿・いいね一覧API | プロフィール別投稿/本人いいね一覧APIはmain cc640b1へ反映済み。クラウド0010で一覧取得を確認。専用DBで権限/ページングを検証済み。 追加実装PRは不要。全体の実OAuth・デプロイ確認は#7/#27/#57で追跡する。 |
| [#44](https://github.com/CSFreshmenUnion/koko/issues/44) | CLOSED | [フロントエンド] アカウント画面・いいね一覧 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#45](https://github.com/CSFreshmenUnion/koko/issues/45) | CLOSED | [バックエンド] フォローAPI・DB | 一方向フォローAPI/DBはmain cc640b1へ反映済み。クラウド0010/RLSと状態・双方一覧取得を確認。専用DBで追加/解除/競合/権限を検証済み。 追加実装PRは不要。通知/フィードは対象外。全体の実環境確認は#27で追跡する。 |
| [#46](https://github.com/CSFreshmenUnion/koko/issues/46) | CLOSED | [フロントエンド] フォロー操作・一覧 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#47](https://github.com/CSFreshmenUnion/koko/issues/47) | CLOSED | [バックエンド] 投稿編集・削除API | 本人編集/会話保持削除APIはmain cc640b1へ反映済み。クラウド0010で架空投稿の編集/いいね/削除済み表示を確認。専用DBで所有者/会話/競合を検証済み。 追加実装PRは不要。既存投稿を保持。DB削除禁止。全体確認は#27で追跡する。 |
| [#48](https://github.com/CSFreshmenUnion/koko/issues/48) | CLOSED | [フロントエンド] 投稿編集・削除画面 | GitHubでCLOSED。今回全受入条件を独立に再検証した意味ではない。 |
| [#56](https://github.com/CSFreshmenUnion/koko/issues/56) | OPEN | Issue：サイドバーの開閉UI・レスポンシブ対応の改善 | 既存UI改善Issueの受入条件に沿って対応。 |
| [#57](https://github.com/CSFreshmenUnion/koko/issues/57) | OPEN | [フロントエンド] 複数ログイン方式対応（Google・メール・Discord・GitHub・Slack） | 採用5方式が対象。メール/Discord/GitHub/Slack設定済み、Google設定有効化済み・実ログイン未確認。 |
| [#59](https://github.com/CSFreshmenUnion/koko/issues/59) | OPEN | [フロントエンド] 未ログイン時に「トップに戻る」でログイン画面に戻ってしまう | 既存UI改善Issueの受入条件に沿って対応。 |
| [#60](https://github.com/CSFreshmenUnion/koko/issues/60) | OPEN | [フロントエンド] スマホでメニューを開いても別の画面を選べない | 既存UI改善Issueの受入条件に沿って対応。 |
| [#61](https://github.com/CSFreshmenUnion/koko/issues/61) | OPEN | [フロントエンド] 投稿作成中にホームへ戻ると入力内容が確認なしで消える | 既存UI改善Issueの受入条件に沿って対応。 |
| [#62](https://github.com/CSFreshmenUnion/koko/issues/62) | OPEN | [フロントエンド] ホームに戻ったときに検索条件と閲覧位置を復元する | 既存UI改善Issueの受入条件に沿って対応。 |
| [#63](https://github.com/CSFreshmenUnion/koko/issues/63) | OPEN | [フロントエンド] 投稿の動きを止めても画面移動で再開する | 既存UI改善Issueの受入条件に沿って対応。 |
| [#64](https://github.com/CSFreshmenUnion/koko/issues/64) | OPEN | [フロントエンド] スマホで投稿バブルに指を置いたまま縦スクロールできるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#65](https://github.com/CSFreshmenUnion/koko/issues/65) | OPEN | [フロントエンド] 重なった投稿バブルを元の配置に戻せるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#66](https://github.com/CSFreshmenUnion/koko/issues/66) | OPEN | [フロントエンド] 自己紹介が501文字のときに表示名とタグのエラーが出る | 既存UI改善Issueの受入条件に沿って対応。 |
| [#67](https://github.com/CSFreshmenUnion/koko/issues/67) | OPEN | [フロントエンド] プロフィールのタグを追加して元に戻しても保存ボタンが有効になる | 既存UI改善Issueの受入条件に沿って対応。 |
| [#68](https://github.com/CSFreshmenUnion/koko/issues/68) | OPEN | [フロントエンド] プロフィール編集を離れる前に未保存の変更を確認する | 既存UI改善Issueの受入条件に沿って対応。 |
| [#69](https://github.com/CSFreshmenUnion/koko/issues/69) | OPEN | [フロントエンド] タグ検索で「#Python」と「Python」の結果が一致しない | 既存UI改善Issueの受入条件に沿って対応。 |
| [#70](https://github.com/CSFreshmenUnion/koko/issues/70) | OPEN | [フロントエンド] 投稿詳細を閉じると書きかけの返信が失われる | 既存UI改善Issueの受入条件に沿って対応。 |
| [#71](https://github.com/CSFreshmenUnion/koko/issues/71) | OPEN | [フロントエンド] 投稿・返信で送信できない理由を入力欄の近くに表示する | 既存UI改善Issueの受入条件に沿って対応。 |
| [#72](https://github.com/CSFreshmenUnion/koko/issues/72) | OPEN | [フロントエンド] メンバーの投稿一覧から会話の詳細を開けるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#73](https://github.com/CSFreshmenUnion/koko/issues/73) | OPEN | [フロントエンド] バブルと一覧表示を切り替えて投稿者・時刻を見比べられるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#74](https://github.com/CSFreshmenUnion/koko/issues/74) | OPEN | [フロントエンド] 検索中の条件と入力中の条件を区別できるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#75](https://github.com/CSFreshmenUnion/koko/issues/75) | OPEN | [フロントエンド] 投稿者プロフィールからブラウザで戻ると開いていた会話が消える | 既存UI改善Issueの受入条件に沿って対応。 |
| [#76](https://github.com/CSFreshmenUnion/koko/issues/76) | OPEN | [フロントエンド] ログイン画面のリンクが暗い背景に埋もれて読みにくい | 既存UI改善Issueの受入条件に沿って対応。 |
| [#77](https://github.com/CSFreshmenUnion/koko/issues/77) | OPEN | [フロントエンド] タブのタイトルでログイン・ホーム・投稿作成を区別できるようにする | 既存UI改善Issueの受入条件に沿って対応。 |
| [#78](https://github.com/CSFreshmenUnion/koko/issues/78) | OPEN | [フロントエンド] サイドバーのリンクで新しいタブを開く操作を維持する | 既存UI改善Issueの受入条件に沿って対応。 |
| [#106](https://github.com/CSFreshmenUnion/koko/issues/106) | OPEN | [フロントエンド] 投稿関連度表示とコミュニティ泡フィールド（/posts/field・/related拡張対応） | PR #105（main反映済み）の /posts/field と /related 拡張を泡ホーム・詳細パネルへ接続する。 |
| [#88](https://github.com/CSFreshmenUnion/koko/issues/88) | CLOSED | [バックエンド] [P1] DB接続障害を共通JSONエラーで返す | OperationalError/TimeoutError/設定不備を503 DATABASE_UNAVAILABLE、その他SQLAlchemyError/想定外例外を500 INTERNAL_ERRORのJSON応答へ統一・検証済み。 |
| [#89](https://github.com/CSFreshmenUnion/koko/issues/89) | CLOSED | [バックエンド] [P1] DB疎通とスキーマ状態を確認するreadinessを用意する | `GET /api/ready` と `python -m app.db --check-schema` を追加し、DB疎通とAlembic head一致（503 `SCHEMA_NOT_READY`/`DATABASE_UNAVAILABLE`）を検証済み。 |
| [#93](https://github.com/CSFreshmenUnion/koko/issues/93) | CLOSED | [バックエンド] [P1] 実行中SQL・ロック待ちのタイムアウトを設計する | トランザクションごとに `SET LOCAL statement_timeout` / `lock_timeout` と接続・プールタイムアウトを実装し、ロック競合タイムアウト→rollback→後続回復を検証済み。 |
| [#94](https://github.com/CSFreshmenUnion/koko/issues/94) | CLOSED | [バックエンド] [P1] DBテストの誤接続と無実行成功を防止する | `tests/db_guard.py`（Supabase常時拒否・ローカル専用検査）とCIの `REQUIRE_DB_TESTS=1` を導入・検証済み。 |
| [#96](https://github.com/CSFreshmenUnion/koko/issues/96) | CLOSED | [バックエンド] リクエスト単位で障害を追跡できるようにする | `X-Request-ID` サニタイズ付与と秘匿済みのJSON構造化リクエストログ（`karno.request`）を実装・検証済み。 |

各OAuthの有効化と実ログインは別。DB削除禁止。既存担当/ラベルを保持し、開発以外の相談・テストIssueは変更しない。
