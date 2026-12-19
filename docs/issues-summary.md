# GitHub Issueの現在地

更新：2026-12-19。全89件を確認し、開発/企画79件の本文先頭をmain `76c1ad4`と最新検証・残作業へ同期。既存の依頼/受入条件は履歴として保持し、古い進捗を現状と混同しない。相談・テスト等10件は変更しない。全件は[棚卸し](issues-inventory.md)。

## OPEN（9件）

| Issue | 内容 | 残作業/状態 |
| --- | --- | --- |
| [#57](https://github.com/CSFreshmenUnion/koko/issues/57) | [フロントエンド] 複数ログイン方式対応（Google・メール・Discord・GitHub・Slack） | FE実装/PKCE自動受入済み。実方式のログイン完了待ち。 |
| [#90](https://github.com/CSFreshmenUnion/koko/issues/90) | [バックエンド] [P2] メンバー一覧の取得件数に上限とページングを設ける | 上限/形式/FE移行契約が未決。 |
| [#91](https://github.com/CSFreshmenUnion/koko/issues/91) | [バックエンド] [P2] 活動一覧を上限付きで取得できるようにする | 旧活動の範囲・上限/順序が未決。 |
| [#92](https://github.com/CSFreshmenUnion/koko/issues/92) | [バックエンド] [P2] 活動内投稿の全件取得を見直す | 活動内投稿の範囲・順序が未決。 |
| [#99](https://github.com/CSFreshmenUnion/koko/issues/99) | [バックエンド] [P1] 採用OAuth方式の設定と実ログインを検証する | 設定有効。4OAuthの実ブラウザ完了未確認。 |
| [#100](https://github.com/CSFreshmenUnion/koko/issues/100) | [バックエンド] [P1] 実認証を通した複数ユーザー・別団体の最終確認をする | 代役Authの複数人E2E成功。実Supabase認証通しが残る。 |
| [#101](https://github.com/CSFreshmenUnion/koko/issues/101) | [バックエンド] [P1] 公開環境でのAPI・DB接続を検証する | ユーザー指示で外部公開保留。 |
| [#127](https://github.com/CSFreshmenUnion/koko/issues/127) | [フロントエンド] F14・OAuth・コミュニティ表示の最終受入確認 | 自動ブラウザ受入成功。実OAuth/実認証の横断確認待ち。 |
| [#139](https://github.com/CSFreshmenUnion/koko/issues/139) | [全体] 投稿にランダムな数字を割り当ててそれで宝くじをするギャンブル機能をつくりたい | 未承認の企画案。実装/必須範囲へ追加しない。 |

## 今回完了としたFE（6件）

| Issue | 統合PR | 完了根拠 |
| --- | --- | --- |
| #106 | #131、#140 | コミュニティ/関連理由/スコア・失敗/空状態の受入成功 |
| #117 | #132 | 全体プロフィール、自動設定案内、入力/再試行/375px |
| #118 | #133 | 一覧/追加参加、重複/試行制限、初期確認/ホーム導線 |
| #119 | #134 | 団体URL/API・遅延応答と新しいタブの導線 |
| #120 | #136 | 団体別編集・公開範囲・作者情報更新・共通Avatar |
| #121 | #140 | user+org状態分離、検索/会話復元、所属失効・全タブログアウト |

API350/Web90/E2E42件成功。実OAuthと実認証の残作業は#57/#99/#100/#127をOPEN維持。その他CLOSEDは再オープンしない。旧グラフ等のCLOSEDは当時の対応範囲の履歴であり、現行画面の全機能実装を意味しない。

## 更新方針

79件の本文整理と6件クローズは要約を提示しユーザー承認済み。題名・担当・ラベルを保持、新規Issueなし。#139は未承認案のまま。公開保留・未決のページングを勝手に確定しない。
