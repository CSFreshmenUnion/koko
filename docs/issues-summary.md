# GitHub Issue 要約書（2026-12-18更新）

## バックエンド開発の進捗

PR #41マージ後のmainから `feat/backend-social-management` を作成。ユーザーが未決だったバックエンド仕様を明示承認したため、#43（プロフィール別投稿・本人用いいね一覧）、#45（団体内一方向フォロー）、#47（本人編集・会話保持の削除済み表示）を本ブランチに実装した。`0010_social_management` は専用テストDBでのみ適用・巻戻し・再適用を検証。既存返信・関連・いいねは削除後も整合を保つよう変更した。

#44/#46/#48 と既存 #30/#31/#32 はFE接続・実環境確認が残る。GitHubのIssue状態は本作業では変更しておらず、main反映と受入確認前にクローズしない。契約と最新の確認結果は [F12](features/F12-account-social-management.md)、[API](api.md)、[tests](tests.md) を参照。以降の未決記述は追加計画時点の履歴。

## アカウント・交流・投稿管理の追加計画

ユーザー承認済みの新規6件と既存7件への追記を反映した。詳細な作業・受入条件・仕様確定待ちは [F12](features/F12-account-social-management.md)。個人への割当・Issueのクローズはしていない。

| 領域 | Issue | 対象 |
| --- | --- | --- |
| BE | [#43](https://github.com/CSFreshmenUnion/koko/issues/43) | プロフィール別投稿・いいね一覧API |
| FE | [#44](https://github.com/CSFreshmenUnion/koko/issues/44) | アカウント画面・いいね一覧 |
| BE | [#45](https://github.com/CSFreshmenUnion/koko/issues/45) | フォローAPI・DB |
| FE | [#46](https://github.com/CSFreshmenUnion/koko/issues/46) | フォロー操作・一覧 |
| BE | [#47](https://github.com/CSFreshmenUnion/koko/issues/47) | 投稿編集・削除API |
| FE | [#48](https://github.com/CSFreshmenUnion/koko/issues/48) | 投稿編集・削除画面 |

既存 #7はログイン画面/実認証、#18は画面構成、#19はAPI/DB契約、#30は返信、#31は関連表示、#32は統合確認、#38は共通導線を拡張した。いいね一覧の意味/公開範囲、フォロー方式、返信付き投稿の削除方式は仕様確定待ち。追加機能全ての締切内必須化は未決。

PR #41最新 `c25877d` は未マージ。認証状態保持/401復帰、新規投稿フォーム、サイドバー開閉、プレビュー導線は単体10件/E2E3件/型チェック/全体ビルドで確認済み。実Supabase/DB確認、返信一覧/送信と関連表示は残る。以下は12/17時点の履歴で、`a197f4d` への指摘を修正後も未対応と扱わない。

## 現在の優先作業

PR #37・#39・#40はmainマージ済み。APIは投稿タイトル・いいね・検索・返信数、プロフィール/活動の追加とDB `0006〜0009` を含む。PR #41（`a197f4d`）は未マージで、泡の一覧・検索・詳細パネル・いいねを実装している。mainの画面完成と混同しない。

| Issue | 次に行うこと |
| --- | --- |
| #7 | 同一ユーザーのトークン更新で検索・ページ・詳細・停止状態を維持。401で認証復帰、403で所属再確認。ユーザー変更時は旧データ破棄 |
| #38 | プレビューと実認証の導線を区別し、準備中画面から戻れないように見える体験を改善 |
| #29 | 実APIの新規投稿フォーム、入力上限、二重送信防止、失敗時保持、投稿後再取得 |
| #30 | 詳細・返信一覧・送信、返信への返信、直接の返信先と元投稿、ページ追加・エラー処理 |
| #31 | 共通タグの理由付き関連候補と、候補返信から元投稿への導線 |
| #32 | 実認証・同団体2人＋別団体1人で投稿→関連→返信→再取得とアクセス分離を確認 |
| #18 | B案統一と詳細表示方式をチーム確認。PRの実装を正式合意と扱わない |

実装者向けの詳細・受入条件とチーム共有文は [PR #41確認後の開発手順](pr41-next-steps.md) を参照。上記7件の更新要約はユーザー承認済み。担当者の変更・新規Issue・クローズは行わない。

BE #1/#2/#23/#27は実Supabase・デプロイ・DB移行・画面結合の確認が残る。#24〜#26はAPI実装済みでFE接続と実環境検証が残る。旧 #3/#5/#6 はAPI追加済みだが今回の採用範囲は別途確認。関連Issueを実装済みだけで閉じない。

## 以下は2026-12-16の履歴

以下の進捗表は当時の記録として保持する。PRのマージ状態・テスト件数・残作業は上記と参照先を優先する。

- **最優先方針**: 広域 times 型の「共有フィールド MVP」（[F11](features/F11-shared-feed.md)）＋ 認証/団体参加（[F01](features/F01-auth.md)）を先行完成させる。①個人活動のつながりを優先し、②プロジェクト創出・活動募集は後段に分離する。
- **主要日程**: 12/18（金）主要機能完成目標 / **12/19（土）18:30 コードフリーズ** / 12/20（日）発表・ブース展示。
- **直近の PR 状況**:
  - PR #33（`main` マージ済み）: BE の認証・団体参加・投稿・返信・関連候補 API と DB 構成（`0001`〜`0005`）、FE の `/login`・`/onboarding` 実装。
  - PR #35（`main` マージ済み）: FE 設計書更新（`docs/frontend/01-login.md`・`02-onboarding.md`・`03-home.md` の投稿カード案・泡の投稿案）。
  - PR #37（`feat/backend-handover`、レビュー・マージ待ち）: 招待コード発行 CLI（`apps/api/app/invitations.py`）・バックエンド引継ぎ書（[backend-handover.md](backend-handover.md)）・本要約書・議事録記録 023〜024。

---

## 1. 現行 MVP コア（バックエンド・インフラ）

| Issue | タイトル | 担当 | 現状 | 残作業 |
| --- | --- | --- | --- | --- |
| [#1](https://github.com/CSFreshmenUnion/koko/issues/1) | `[P0] 開発環境・CI・デプロイ` | kurimogo | Compose（Web `47310` / API `47311` / Storybook `47312` / DB `47314`）・ローカル DB 移行確認済み（PR #33） | 検証用 Supabase PostgreSQL 接続（`python -m app.db`）・`alembic upgrade head`（RLS 有効のためテーブル所有ロールで接続）・デプロイ URL 共有 |
| [#2](https://github.com/CSFreshmenUnion/koko/issues/2) | `[バックエンド] Supabase Auth連携と団体参加API` | kocha0811（引継） | Bearer 検証・`/me`・`PATCH /me`・`/organizations/join` は PR #33 済み。招待コード発行 CLI（`app/invitations.py`）は PR #37 反映済み | PR #37 マージ、検証用 Supabase での Google OAuth〜`/me`〜招待コード参加疎通、ローカルメール認証ブラウザ通し確認 |
| [#19](https://github.com/CSFreshmenUnion/koko/issues/19) | `[バックエンド] 投稿・返信・関連候補のAPIとDB設計` | 未定 | 初期 DB（`0004`・`0005`）と基本 API/OpenAPI は PR #33 済み | 本文・タグ上限と編集/削除の確定、各投稿間の関連度・マッチング方法確定、PR #35 画面案（`title`・いいね・検索等）の MVP 採否すり合わせ |
| [#23](https://github.com/CSFreshmenUnion/koko/issues/23) | `[バックエンド] 投稿・返信・タグのDB構成` | 未定 | `feed_posts`・`feed_post_tags`（複合 FK）・全 6 テーブル RLS 有効化（PR #33 済み） | 検証用 Supabase PostgreSQL への `alembic upgrade head` 適用とテーブル所有ロールでの疎通確認 |
| [#24](https://github.com/CSFreshmenUnion/koko/issues/24) | `[バックエンド] 投稿の作成・一覧・詳細API` | 未定 | `POST /posts`・`GET /posts`（カーソル分割）・`GET /posts/{id}` は PR #33 済み | #29 と画面接続、本文・タグ上限および PR #35 追加項目（`title`・検索・タグ絞り込み・いいね・返信数等）の採否反映 |
| [#25](https://github.com/CSFreshmenUnion/koko/issues/25) | `[バックエンド] 返信の作成と会話の取得API` | 未定 | `replyToId` 指定返信・`rootPostId` 解決・`GET /posts/{id}/replies` は PR #33 済み | #30 と接続し、返信・返信への返信から直接の返信先と元投稿をたどれることを検証環境で確認 |
| [#26](https://github.com/CSFreshmenUnion/koko/issues/26) | `[バックエンド] 理由付きの関連投稿API` | 未定 | `GET /posts/{id}/related`（共通タグ完全一致、最大 3 件）は PR #33 済み | **各投稿間の関連度設定とマッチング方法の決定・反映**、#31 と接続して理由表示と他団体除外を確認 |
| [#27](https://github.com/CSFreshmenUnion/koko/issues/27) | `[バックエンド] MVPのAPI統合テストとフロント接続確認` | 未定 | ローカル API テスト 16 件・ローカルメール認証 PKCE 確認済み、引継ぎ書作成済み（PR #37） | PR #37 マージ後、検証環境で 2 ユーザー＋別団体ユーザーによる認証・投稿・関連候補・返信・アクセス分離を通し #32 へ共有 |

詳細手順・注意点は [バックエンド引継ぎ書](backend-handover.md) を参照。

---

## 2. 現行 MVP コア（フロントエンド）

現在 `apps/web/src/App.tsx` では `/login` と `/onboarding` のみ実装されており、`/` は開発用スターター画面のままとなっている。

| Issue | タイトル | 担当 | 現状 | これから追加する機能・残作業 |
| --- | --- | --- | --- | --- |
| [#7](https://github.com/CSFreshmenUnion/koko/issues/7) | `[フロントエンド] ログイン・団体参加と画面のアクセス制御` | kakikou2008228-del | `/login`・`/onboarding` は PR #33 で実装済み | ルート保護と `/` 遷移（未ログイン→`/login`、未所属/未設定→`/onboarding`）、ログアウト導線、PR #35（`01`・`02`）差分確認 |
| [#18](https://github.com/CSFreshmenUnion/koko/issues/18) | `[フロントエンド] 共有フィールド・関連投稿・返信の画面設計` | 未定 | PR #35 で `01〜03` 更新済み、`04〜10` 草案あり | `/` 表示方式（③-A 投稿カード案 / ③-B 泡の投稿案）確定、12/19 フリーズまでの画面範囲確定、#19・#24・#26 との API 差分調整 |
| [#29](https://github.com/CSFreshmenUnion/koko/issues/29) | `[フロントエンド] 共有フィールドと新規投稿フォーム` | 未定 | `/` は開発スターター画面のまま（依存 API #24 は実装済み） | 共通レイアウト＋共有フィールド `/`（スケルトン・空・再試行・`nextCursor`）、新規投稿 `/posts/new`（本文・カウンタ・タグ・失敗時入力保持） |
| [#30](https://github.com/CSFreshmenUnion/koko/issues/30) | `[フロントエンド] 投稿詳細と返信の表示・送信` | 未定 | 未接続（依存 API #24・#25 は実装済み） | 投稿詳細 `/posts/:id`（または泡詳細パネル）、返信一覧・送信フォーム、返信への返信と `rootPostId` 導線、`404` 表示 |
| [#31](https://github.com/CSFreshmenUnion/koko/issues/31) | `[フロントエンド] 理由付きの関連投稿を表示する` | 未定 | 未接続（依存 API #26 は実装済み） | 関連候補リスト＋理由表示、候補返信から元投稿への導線、0 件・失敗時フォールバック、#26 関連度拡張への追従 |
| [#32](https://github.com/CSFreshmenUnion/koko/issues/32) | `[フロントエンド] MVPの画面結合と2ユーザーでの確認` | 未定 | 結合前 | #7・#29〜#31 結合、2 ユーザー＋別団体分離確認、ローカルメール認証ブラウザ確認、`typecheck` / `test` / web `build` 記録 |
| [#38](https://github.com/CSFreshmenUnion/koko/issues/38) | `[フロントエンド] 共通レイアウトとPR #35追加機能（泡UI・検索・いいね・設定等）の整理・実装` | 未定 | 新設（横断機能・PR #35 差分集約） | **先行**: 共通サイドバー・ルーティング・最小ログアウト / **要協議**: 泡 UI（③-B）・`title`・いいね・返信数・検索・タグ推薦・添付・プロフィール/通知/設定拡張 |

---

## 3. 全体統合・デモ

| Issue | タイトル | 担当 | 連携 | 残作業 |
| --- | --- | --- | --- | --- |
| [#11](https://github.com/CSFreshmenUnion/koko/issues/11) | `[P0] MVPの統合・デモ通し` | kurimogo | #1, #27, #32 | 検証環境 URL で架空 2 ユーザー＋別団体ユーザーのデモ通し確認と結果記録 |

---

## 4. 旧 P0 設計（F02〜F06・提出範囲の確認待ち）

共有フィールド MVP（F11）を優先しているため、以下の旧設計 Issue は「今回の提出範囲に残すか見送るか」をチームで確定する（[未決事項](decisions/open-questions.md)）。

| Issue | 領域 | タイトル | 担当 | 現状・方針 |
| --- | --- | --- | --- | --- |
| [#3](https://github.com/CSFreshmenUnion/koko/issues/3) | BE | `[P0] F02・F04 プロフィール・検索・推薦API` | kocha0811 | `PATCH /me` のみ実装済み。タグ保存・メンバー検索・推薦は未着手（範囲要確認） |
| [#4](https://github.com/CSFreshmenUnion/koko/issues/4) | BE | `[P0] F03・F05 つながり申請・承認とグラフAPI` | kocha0811 | 未着手（範囲要確認） |
| [#5](https://github.com/CSFreshmenUnion/koko/issues/5) | BE | `[P0] F05 活動募集・招待・参加API` | kurimogo | 未着手（②プロジェクト創出・活動募集は後段方針） |
| [#6](https://github.com/CSFreshmenUnion/koko/issues/6) | BE | `[P0] F06 共同活動・成果投稿API` | kurimogo | 未着手（同上） |
| [#8](https://github.com/CSFreshmenUnion/koko/issues/8) | FE | `[P0] F04・F05 ホーム・メンバー発見画面` | kakikou2008228-del | `/` は共有フィールド（#29）として進める方針。`/members`・`08-user-profile.md` の採否確認待ち |
| [#9](https://github.com/CSFreshmenUnion/koko/issues/9) | FE | `[P0] F03 つながりマップ画面` | etouuuu3205 | 泡表示案（`03-home.md` ③-B）や関連表示（#31）との役割整理・採否確認待ち |
| [#10](https://github.com/CSFreshmenUnion/koko/issues/10) | FE | `[P0] F05・F06 活動募集・参加・成果投稿画面` | etouuuu3205 | 未着手（②プロジェクト創出は後段方針のため採否確認待ち） |

---

## 5. 次に決めるべき 3 大ポイント

1. **ホーム表示方式（③-A 投稿カード案 / ③-B 泡の投稿案）と PR #35 追加機能の MVP 採否**（#18, #19, #24, #38）
2. **各投稿間の関連度設定とマッチング方法の確定**（#19, #26, #31）
3. **検証用 Supabase 環境での DB 移行・Google OAuth・招待コード投入と 2 ユーザー通し確認**（#1, #2, #23, #27, #32）
