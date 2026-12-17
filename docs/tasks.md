# タスクと日程

## F12バックエンド実装後の作業（2026-12-18）

PR #41はマージ済み。バックエンド専用ブランチでプロフィール別投稿/本人いいね一覧、フォロー、編集/削除済み表示を追加。次はBE差分と `0010` をレビューし、検証環境への移行、FEの返信/関連/アカウント/いいね一覧/フォロー/編集削除をAPIへ接続する。実Supabase・同団体2人＋別団体1人の通し確認は未完了。契約は [F12](features/F12-account-social-management.md) と [API](api.md)。以下は計画の履歴。

## 追加したい機能（2026-12-18）

ユーザー希望を [F12](features/F12-account-social-management.md) に整理。アカウント画面、返信、いいね一覧、フォロー、ログイン画面整備、投稿後の編集・削除を追加計画に含め、既存の関連表示も継続する。個別の仕様と提出必須範囲は確認待ち。

推奨着手順は返信・関連表示→アカウント/ログイン→投稿編集/削除→いいね一覧→フォロー。意味・公開範囲、削除時の返信の扱いは決定してから該当部分を実装する。フロント/バック別6件を追加し、既存7件の受入条件を拡張する。Issue番号は [要約書](issues-summary.md) に記載する。

PR #41最新 `c25877d` は未マージ。認証更新/401復帰、新規投稿、サイドバー・プレビュー導線は単体/E2Eで確認済みで、修正前の残作業と二重計上しない。実Supabase/DBの通しは未確認。

## 現在の着手順（2026-12-17）

1. PR #41の認証状態リセットと401復帰、プレビュー導線を修正する（#7・#38）。
2. 新規投稿（#29）、詳細・返信（#30）、理由付き関連候補（#31）を実APIへ接続する。
3. B案統一・詳細の表示方式はチーム確認（#18）。実認証で同団体2人＋別団体1人の通し確認を行う（#32・#27・#11）。

具体的な受入条件は [pr41-next-steps.md](pr41-next-steps.md)。PR #37・#39・#40はマージ済み、PR #41は未マージ。以降の12/16表と初期日程は履歴として参照する。現行の最終期限は12/19 18:30コードフリーズ。

## 現行MVPの残作業（2026-12-16）

| 作業 | 完了条件 | 対応Issue |
| --- | --- | --- |
| 引継ぎPRマージとSupabase実環境・招待コード準備 | PR #37 を取り込み、Googleログイン・DB接続（RLS対応ロール）・招待コード参加を検証環境で確認する | [#1](https://github.com/CSFreshmenUnion/koko/issues/1)・[#2](https://github.com/CSFreshmenUnion/koko/issues/2)・[#23](https://github.com/CSFreshmenUnion/koko/issues/23)・[#7](https://github.com/CSFreshmenUnion/koko/issues/7) |
| 共通レイアウト・共有フィールドと新規投稿 | `/` のスターター画面を共有フィールドへ切り替え、投稿作成・一覧・再取得でき、PR #35 追加機能の採否を確定する | [#18](https://github.com/CSFreshmenUnion/koko/issues/18)・[#29](https://github.com/CSFreshmenUnion/koko/issues/29)・[#38](https://github.com/CSFreshmenUnion/koko/issues/38) |
| 詳細・返信 | 別ユーザーが返信し、直接の返信先と元の会話をたどれる | [#25](https://github.com/CSFreshmenUnion/koko/issues/25)・[#30](https://github.com/CSFreshmenUnion/koko/issues/30) |
| 関連候補の表示と関連度・マッチング方針確定 | 各投稿間の関連度設定とマッチング方法を決め、理由付き関連候補と共通タグから投稿・返信詳細へ移動できる | [#19](https://github.com/CSFreshmenUnion/koko/issues/19)・[#26](https://github.com/CSFreshmenUnion/koko/issues/26)・[#31](https://github.com/CSFreshmenUnion/koko/issues/31) |
| 統合・デモ | 2人で参加、投稿、関連表示、返信、再取得および他団体アクセス分離を通す | [#11](https://github.com/CSFreshmenUnion/koko/issues/11)・[#27](https://github.com/CSFreshmenUnion/koko/issues/27)・[#32](https://github.com/CSFreshmenUnion/koko/issues/32) |

投稿・返信・関連候補のAPIはローカルDBで検証済み。全Issueの横断状況は [GitHub Issue 要約書](issues-summary.md)、バックエンドの詳細は [バックエンド引継ぎ書](backend-handover.md)、初期日程案は以下に保存し、現行MVPの操作と受入条件は [F11](features/F11-shared-feed.md) に記載する。

主要機能完成: 12/18（金）。コード凍結: 12/19（土）18時台。対象は F01〜F09。

担当はすべて案。略称: 仕=kurimogo、BE=kocha、FE1=kacky_、FE2=e_k_5426002。

人数に対して量が多いので、バックエンドは kurimogo も F08・F09 を分担する。削る順は [decisions/decided.md](decisions/decided.md)。

## 12/14（月）決定と土台

| ID | タスク | 担当 | 前提 | 完了条件 |
| --- | --- | --- | --- | --- |
| T01 | 未決 Q1〜Q6 を決め、仕様をレビュー | 全員 | ― | decided.md に記録 |
| T02 | （土台は作成済み・起動は未確認）`apps/api` を FastAPI に置き換え、Compose に PostgreSQL を追加 | 仕 | ― | `/api/health` が応答し、Web から見える |
| T03 | pnpm バージョン統一（API の CI は追加済み） | 仕 | T02 | CI が成功 |
| T04 | Google OAuth クライアント作成、`.env.example` | 仕 | Q3 | ローカルで利用できる |
| T05 | 全テーブルのマイグレーションとシード | BE | T02 | 空のDBから構築できる |

## 12/15（火）認証と画面の骨格

| ID | タスク | 担当 | 前提 | 完了条件 |
| --- | --- | --- | --- | --- |
| T06 | 認証・団体参加 API、所属確認の共通処理 | BE | T04, T05 | T01-1〜4 |
| T07 | ルーティング、共通レイアウト、状態表示の部品 | FE1 | ― | 全画面の枠に移動できる |
| T08 | MSW のモックと型 | FE2 | ― | API なしで画面開発できる |
| T09 | S01・S02 | FE1 | T07 | ログインから登録まで通る |
| T10 | プロフィール・メンバー API | BE | T06 | T02-1〜3 |

## 12/16（水）主要機能

| ID | タスク | 担当 | 前提 | 完了条件 |
| --- | --- | --- | --- | --- |
| T11 | 推薦・つながり・グラフ API | BE | T10 | T03-1〜2, T04, T05-3 |
| T12 | 活動・投稿 API | BE | T06 | T05-1〜2, T06 |
| T13 | S05・S06・S11・S03 | FE1 | T08 | 受入条件 F02, F04 |
| T14 | S04 つながりマップ | FE2 | T08 | 受入条件 F03 |
| T15 | S07・S08 | FE2 | T08 | 受入条件 F05, F06 |
| T16 | 通知 API | 仕 | T12 | T09 |

## 12/17（木）統合と追加機能

朝に進み具合を見て、削るかを決める。

| ID | タスク | 担当 | 前提 | 完了条件 |
| --- | --- | --- | --- | --- |
| T17 | モックを外して P0 を結合 | 全員 | T09〜T15 | T10-1 がローカルで通る |
| T18 | AI 提案 API | BE | Q2, T10 | T07 |
| T19 | S09 | FE1 | T08 | 提案から活動を作れる |
| T20 | ゲーム API（meeting → telephone → relay） | 仕 | T12 | T08 |
| T21 | S10 | FE2 | T08 | 3種類が最後まで進む |
| T22 | S12 と未読数 | FE1 | T16 | 受入条件 F09 |
| T23 | デプロイ | 仕 | Q1, T17 | 公開URLでログインできる |

## 12/18（金）完成確認

| ID | タスク | 担当 | 完了条件 |
| --- | --- | --- | --- |
| T24 | [tests.md](tests.md) を全件確認 | 全員 | 失敗が記録され、担当がいる |
| T25 | 架空データでデモを通す | 全員 | T10-1, T10-2 |
| T26 | 未完成の機能を画面から外す | FE1, FE2 | 壊れたリンクがない |

## 12/19（土）

バグ修正のみ。18時台にコード凍結。
