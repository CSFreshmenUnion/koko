# GitHub Issueの現在地

開発ひと段落に伴い、実装・クラウド `0013` 適用・CI 検証が完了した BE Issue 8件（`#95/#97/#98/#112〜#116`）をクローズし、残る OPEN Issue 14件へ最新状況コメントを反映済み。公開デプロイ（`#101`）はユーザー指示により保留中。現在地の詳細は [status.md](status.md)。

更新：2026-12-19。GitHub の最新状態と整合した構成。

## OPEN Issue 一覧（14件）

| Issue | 状態 | 内容 | 次の作業・関連PR |
| --- | --- | --- | --- |
| [#57](https://github.com/CSFreshmenUnion/koko/issues/57) | OPEN | [フロントエンド] 複数ログイン方式対応（Google・メール・Discord・GitHub・Slack） | 採用5方式設定・UX導線反映済み。受入 PR #130 OPEN・実OAuth未確認。 |
| [#90](https://github.com/CSFreshmenUnion/koko/issues/90) | OPEN | [バックエンド] [P2] メンバー一覧の取得件数に上限とページングを設ける | メンバー一覧ページングの契約検討（範囲合意待ち）。 |
| [#91](https://github.com/CSFreshmenUnion/koko/issues/91) | OPEN | [バックエンド] [P2] 活動一覧を上限付きで取得できるようにする | 活動一覧の範囲・ページング検討（範囲合意待ち）。 |
| [#92](https://github.com/CSFreshmenUnion/koko/issues/92) | OPEN | [バックエンド] [P2] 活動内投稿の全件取得を見直す | 活動内投稿ページング検討（範囲合意待ち）。 |
| [#99](https://github.com/CSFreshmenUnion/koko/issues/99) | OPEN | [バックエンド] [P1] 採用OAuth方式の設定と実ログインを検証する | 設定有効・Auth16並列検証済み。各OAuth実ブラウザログイン→/me確認を残す。 |
| [#100](https://github.com/CSFreshmenUnion/koko/issues/100) | OPEN | [バックエンド] [P1] 実認証を通した複数ユーザー・別団体の最終確認をする | API 350件自動検証済み。実認証・複数利用者/別団体の手動通し確認を残す。 |
| [#101](https://github.com/CSFreshmenUnion/koko/issues/101) | OPEN | [バックエンド] [P1] 公開環境でのAPI・DB接続を検証する | ユーザー指示により本番サーバー公開は一旦保留中。再開決定後に検証。 |
| [#106](https://github.com/CSFreshmenUnion/koko/issues/106) | OPEN | [フロントエンド] 投稿関連度表示とコミュニティ泡フィールド（/posts/field・/related拡張対応） | PR #109/#135/#137反映済み。受入 PR #131 OPEN のためマージ/確認待ち。 |
| [#117](https://github.com/CSFreshmenUnion/koko/issues/117) | OPEN | [フロントエンド] 本人用の全体プロフィール画面・自動設定案内 | F13基本実装（PR #123）反映済み。フォローアップ PR #132 確認待ち。 |
| [#118](https://github.com/CSFreshmenUnion/koko/issues/118) | OPEN | [フロントエンド] 所属団体一覧・招待参加・初期プロフィール確認 | F13基本実装（PR #123）反映済み。フォローアップ PR #133 確認待ち。 |
| [#119](https://github.com/CSFreshmenUnion/koko/issues/119) | OPEN | [フロントエンド] 団体URLとAPIクライアントをタブごとに分離 | F13基本実装（PR #123）反映済み。フォローアップ PR #134 確認待ち。 |
| [#120](https://github.com/CSFreshmenUnion/koko/issues/120) | OPEN | [フロントエンド] 団体プロフィールの編集・閲覧と作者表示 | F13基本実装（PR #123）反映済み。フォローアップ PR #136 確認待ち。 |
| [#121](https://github.com/CSFreshmenUnion/koko/issues/121) | OPEN | [フロントエンド] 団体別キャッシュ・下書き・全タブログアウトと2タブE2E | PR #123/#137反映済み。#117〜#120完了に合わせてクローズ判断。 |
| [#127](https://github.com/CSFreshmenUnion/koko/issues/127) | OPEN | [フロントエンド] F14・OAuth・コミュニティ表示の最終受入確認 | PR #125/#135/#137反映済み。受入 PR #128 OPEN・最終確認待ち。 |

F13の詳細対応表は [multi-organization-issues.md](multi-organization-issues.md) を参照。

## 既存の完了項目（CLOSED）

- `#1〜#11`, `#18/#19`, `#23〜#27`, `#29〜#32`, `#38`, `#43〜#48`: 初期認証・MVP・F12対応として CLOSED。
- `#56`, `#59〜#78`: UI改善として CLOSED。
- `#88`, `#89`, `#93`, `#94`, `#96`: PR #110（P1信頼性・readiness・SQLタイムアウト・テストDB保護・リクエスト追跡ログ）で CLOSED。
- `#95`, `#97`, `#98`: PR #129（リモートDB TLS検証、100人規模ローカル性能計測、Auth 16並列耐性検証）で CLOSED。
- `#108`: Google OAuth 設定追加として CLOSED（実ログイン検証は `#99`）。
- `#112〜#116`: F13 BE5件（`0011`/`0012`・全体/複数団体 API・団体認可・分離・統合検証350件通過、PR #123/#125/#135・クラウド `0013` 稼働済み）で CLOSED。

## 整理方針

- BE完了済み Issue（`#95/#97/#98/#112〜#116`）をクローズし、別メンバーの OPEN PR が紐づく FE Issue（`#57/#106/#117〜#121/#127`）や実認証/保留/P2未決 Issue（`#99〜#101/#90〜#92`）は状態コメントを追記して OPEN を維持した。個人への割り当ては行っていない。
