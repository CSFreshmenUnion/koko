# フロントエンド仕様書

## 外観設定

サイドバーの「外観設定」から現在の画面を保ったまま変更できる。団体と全体のプロフィール設定にも同じ選択欄を置く。テーマはブラウザ共通で、利用者や団体のデータには含めない。

- `localStorage` の `koko-theme` に `light`、`dark`、`dopagaki` のいずれかを保存する。起動時にHTMLの `data-theme` へ復元する。未設定・不正値の場合はライト、保存できない場合は表示中のページだけで反映する。
- 「テーマのアニメーション」は `koko-effects` の `on` / `off` で保存する。オフでもテーマの配色は維持する。OSの視差効果軽減が有効なときも演出を止める。ホームの浮遊停止は別に管理する。
- 切り替え時はAPI呼び出しやページ遷移を行わず、下書き・検索・泡の位置を維持する。端末間同期や音声再生は行わない。

## 上部操作のサイドバー統合

[F17](features/F17-sidebar-navigation.md) に従い、認証前後の画面で共通サイドバーを使う。ページタイトルと画面固有ツールは画面に応じてサイドバーへ表示し、ホーム検索/表示切替/泡操作/話題フィルターと、メンバー検索・ランキングの操作をメイン上部に重複させない。ログイン画面ではゲスト表示とログイン導線に限定し、認証済みのリンクや投稿操作は出さない。

デスクトップではサイドバー内を独立してスクロールでき、折りたたみ時はアイコンから投稿作成と検索・画面操作へアクセスする。モバイルはドロワーを使う。団体画面と全体プロフィールも同じ `Layout` を使い、組織切替やログアウトなどのナビゲーションを上部バーに置かない。画面固有の操作は `SidebarPortal` 経由でサイドバーのツール領域へ描画し、入力状態は各画面コンポーネントに保持する。

更新：2026-12-19（`main` `576c14f` / PR #518まで反映済み）。F13の所属一覧・全体/団体プロフィール・2タブ分離に加え、F14の団体作成（`/organizations/new`：発行時のみ招待コード表示・コピー、localStorage/URL 非保存、二重送信防止）と団体管理画面（`/orgs/:id/admin`：作成者は招待コード再発行＋管理者指定/解除、指定管理者は招待コード再発行とF15の団体プロフィール/アイコン編集）を実装済み（[F14](features/F14-organization-administration.md)）。

さらに PR #137 でコミュニティ取得失敗時の通常一覧フォールバック再試行（`CommunityField.tsx`）、団体管理画面の初回ロード失敗時再試行・作成フォームの `required` / `aria-describedby` 対応（`OrganizationAdmin.tsx`）、キーボード再試行テスト（79件）、および 375px モバイルプロフィール編集 E2E（`e2e/home.spec.ts`）を反映済み。

F15（`feat/organization-settings`）では、作成者・指定管理者向けの団体プロフィール・アイコン編集画面（`OrganizationProfileEditor.tsx`：`htmlFor`/`id` ラベル明示、形式/2MB検証、プレビュー、二重送信防止、未保存離脱確認）、および認証付き `fetch` から Blob URL を生成・破棄する非公開アイコン表示（`OrganizationIcon.tsx`：所属一覧・団体ヘッダー・管理画面共通、未設定/失敗時は頭文字代替）を実装。あわせて管理画面表示中にサイドバーの「ホーム」リンクが機能するよう `Sidebar.tsx` / `HomePage.tsx` の `managing` 状態を修正済み。

状態: PR #128/#130〜#134/#136/#140をmainへ統合済み。全体/団体プロフィール・招待参加・団体URL・作者情報更新・タブ分離の画面接続と自動受入は完了。PR #140時点ではWeb90件・E2E42件成功。最新main全体の再実行結果とは区別する。実OAuthと実Supabase認証での複数人通しは#57/#99/#100/#127へ残す。

## 最新の画面追加

- 話題別バブルから演出付きで話題別カルーセルを開く。中央カードから詳細/返信へ移動し、同じ話題へ戻れる。タグ入り投稿は [F11](features/F11-shared-feed.md) 参照。
- 団体メニューの活動量ランキングは今日/今月/今年を切替。上位5人から全員表示へ展開する。[F16](features/F16-activity-ranking.md) 参照。
- DEV用パスワード入口は `VITE_DEV_PASSWORD_LOGIN=false` で無効化。本番ビルドでは表示しない。共有接続設定は `.env.team-test/web.env` を自動読込み、明示した環境変数/ローカル設定を優先する。

## 現行MVPの画面と接続（2026-12-19）

| 画面 | URL・動作 | 状態 |
| --- | --- | --- |
| ログイン | /login、メール/Google/Discord/GitHub/Slack、PKCE | 実装・代役Auth検証済み、実OAuth確認は残る |
| 全体プロフィール | /account、/account/settings、参加時のひな形 | 自動設定・編集・入力保持・再試行・375px検証済み |
| 所属一覧・参加・作成 | /organizations、/organizations/join、/organizations/new | 一覧・招待参加・初期コピー・団体作成を接続済み |
| 団体ホーム | /orgs/:id/home、コミュニティ/一覧・検索・投稿 | API接続・関連理由/スコア・失敗/空状態検証済み |
| 投稿詳細・返信 | ホームの詳細パネル、返信/起点/関連会話 | 保存・再読込・返信・編集/会話保持削除を検証済み |
| 団体プロフィール | /orgs/:id/me、/settings、/members/:memberId | 団体別編集・作者表示更新・公開範囲・画像失敗時表示を接続済み |
| いいね・フォロー | 本人いいねタブ、団体内一方向フォローと一覧 | 接続済み、実認証の最終確認は#100へ残る |
| 団体管理 | /orgs/:id/admin | 固定作成者・指定管理者・コード更新・権限境界を検証済み |
| タブ分離・ログアウト | 団体URL、user+org保存キー、消去可能なsessionStorage履歴 | 遅延応答・別タブ・下書き・検索/会話復元・全タブログアウト検証済み |

旧URLは互換用。複数所属時に団体を勝手に選ばない。全体プロフィールと所属一覧は本人専用、団体内APIはURLの団体を明示する。

以下の画面詳細（提案）は初期企画の参考資料。通知/グラフ/AI/ゲームや画像アップロードの実装済み一覧ではない。現行契約は[API](api.md)、[F13](features/F13-multi-organization.md)、[F14](features/F14-organization-administration.md)を優先する。

## 技術構成

| 項目 | 内容 |
| --- | --- |
| 基盤 | React 19 + TypeScript + Vite（`apps/web`、導入済み） |
| カタログ | Storybook（`apps/storybook`、導入済み） |
| テスト | Vitest + Testing Library、Playwright（導入済み） |
| 候補（未導入） | shadcn/ui, Tailwind CSS, react-force-graph-2d, React Router, TanStack Query, MSW, a11y addon, Plasmic による画面編集 |
| 対応端末 | PC・スマートフォンの最新ブラウザ |

## 画面詳細（提案）

| ID / パス | 表示項目 | 操作 | 空状態 | 使うAPI |
| --- | --- | --- | --- | --- |
| S01 `/login` | アプリ説明、Googleボタン | ログイン | ― | `POST /auth/google` |
| S02 `/onboarding` | 招待コード欄 → プロフィール入力 | 参加、保存 | ― | `/organizations/join`, `PATCH /me` |
| S03 `/` | 受けた申請、おすすめ5件（理由つき）、募集中の活動、ゲーム入口 | 承認・拒否、ゲーム作成 | 「タグを登録するとおすすめが出ます」 | `/connections`, `/recommendations/members`, `/activities`, `/games` |
| S04 `/graph` | グラフ、自分中心/全体、タグ絞り込み、詳細パネル | 拡大・移動、ノード選択 | 「まだ線はありません。活動に参加してみましょう」 | `/graph` |
| S05 `/members` | 検索欄、タグ、カード | 検索、詳細へ | 「該当するメンバーがいません」 | `/members` |
| S06 `/members/:id` | アイコン、名前、自己紹介、種類別タグ | 申請・解除、活動へ招待 | タグなしは非表示 | `/members/:id`, `/connections` |
| S07 `/activities` | 状態タブ、活動カード、作成フォーム | 作成、AI提案へ | 「募集中の活動はありません」 | `/activities` |
| S08 `/activities/:id` | 説明、参加者、状態、タイマー、投稿 | 参加・辞退、招待、開始・完了・中止、投稿 | 「最初の投稿をしましょう」 | `/activities/:id` 系 |
| S09 `/recommendations` | メンバー選択、提案カード、AI/ルールの表示 | 提案取得、活動作成へ引き継ぎ | 「メンバーを選んでください」 | `/recommendations/activities` |
| S10 `/games/:id` | お題、参加者、手番、投稿、結果 | 参加、開始、投稿、終了 | 「参加者を待っています」 | `/games/:id` 系 |
| S11 `/settings` | プロフィール編集、タグの公開範囲 | 保存、ログアウト | ― | `/me`, `/auth/logout` |
| S12 `/notifications` | 通知一覧、未読表示 | 既読、該当画面へ | 「通知はありません」 | `/notifications` |

ヘッダーに未読数つきの通知アイコンを置く。

## 状態ごとの表示

- 読み込み中: スケルトン
- 取得失敗: 「読み込めませんでした」と再試行ボタン
- 送信中: ボタンを無効化。失敗しても入力を残す
- 401: `/login` へ移動。未所属・プロフィール未登録: `/onboarding` へ移動

## API連携

- 同一オリジンの `/api`（開発時は Vite の proxy）へ Supabase の Bearer トークンを送る
- 型は OpenAPI から生成する。API 完成前は [api.md](api.md) の型で MSW を作る
- 環境変数 `VITE_GOOGLE_CLIENT_ID`
