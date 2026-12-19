# フロントエンド仕様書

更新：2026-12-19（`main` `47b0095` / PR #137 反映済み）。F13の所属一覧・全体/団体プロフィール・2タブ分離に加え、F14の団体作成（`/organizations/new`：発行時のみ招待コード表示・コピー、localStorage/URL 非保存、二重送信防止）と団体管理画面（`/orgs/:id/admin`：作成者は招待コード再発行＋管理者指定/解除、指定管理者は招待コード再発行のみ）を実装済み（[F14](features/F14-organization-administration.md)）。

さらに PR #137 でコミュニティ取得失敗時の通常一覧フォールバック再試行（`CommunityField.tsx`）、団体管理画面の初回ロード失敗時再試行・作成フォームの `required` / `aria-describedby` 対応（`OrganizationAdmin.tsx`）、キーボード再試行テスト（79件）、および 375px モバイルプロフィール編集 E2E（`e2e/home.spec.ts`）を反映済み。

状態: `main` 稼働中（実 OAuth・複数ユーザー通しは未確認、#57/#106/#117〜#121/#127 はフォローアップ PR 待ち）。

## 現行MVPの画面と接続（2026-12-16時点）

| 画面 | 状況 | API・動作 | 対応Issue |
| --- | --- | --- | --- |
| ログイン | `/login` 実装済み。メールリンクでの実認証を確認済み | Supabase Auth のGoogleまたはメールリンクで開始し、復帰後に `GET /api/v1/me` で所属を確認する。ローカルメールモードは専用案内 | [#7](https://github.com/CSFreshmenUnion/koko/issues/7) |
| 団体参加・初期プロフィール | `/onboarding` 実装済み。検証環境での招待コード登録・ブラウザ通し確認待ち | 招待コード（`POST /api/v1/organizations/join`）と表示名（`PATCH /api/v1/me`）を順に登録する | [#7](https://github.com/CSFreshmenUnion/koko/issues/7) |
| アカウント | `/me`、`/members/:id`、`/settings` 実装済み・実環境確認待ち | [F02](features/F02-profile.md)。元の投稿と返信の一覧にはmainのF12 APIを使用（9ebd4f1は反映済み） | [#44](https://github.com/CSFreshmenUnion/koko/issues/44) |
| フォロー | プロフィールの操作と `/members/:id/following`、`/members/:id/followers` を実装済み・実環境確認待ち | [F02](features/F02-profile.md)。mainのF12 APIを使用（9ebd4f1は反映済み） | [#46](https://github.com/CSFreshmenUnion/koko/issues/46) |
| いいね一覧 | `/me` の本人専用タブに実装済み・実環境確認待ち | [F11](features/F11-shared-feed.md)。main F12 (`9ebd4f1`) の `GET /api/v1/me/likes` を使用 | [#44](https://github.com/CSFreshmenUnion/koko/issues/44) |
| 投稿・返信の編集と削除 | 詳細パネルとマイページに実装済み・実環境確認待ち | [F11](features/F11-shared-feed.md)。main F12 (`9ebd4f1`) の PATCH・DELETE を使用 | [#48](https://github.com/CSFreshmenUnion/koko/issues/48) |
| 共通レイアウト・ルート保護 | 実装済み・実環境確認待ち | 共通サイドバー・ルーティング、未ログイン→`/login`、未所属/未設定→`/onboarding`、設定済み→`/` 遷移、最小ログアウト導線 | [#7](https://github.com/CSFreshmenUnion/koko/issues/7), [#38](https://github.com/CSFreshmenUnion/koko/issues/38) |
| 共有フィールド・新規投稿 | 泡表示・検索・いいね・新規投稿を実装、実環境確認待ち | `GET /api/v1/posts`（`nextCursor` ページ分割）と `POST /api/v1/posts`。[03-home.md](frontend/03-home.md)（③-B 泡の投稿を採用）・[04-post-new.md](frontend/04-post-new.md) | [#18](https://github.com/CSFreshmenUnion/koko/issues/18), [#29](https://github.com/CSFreshmenUnion/koko/issues/29) |
| ホームおすすめ・メンバー発見 | `/` に理由付きおすすめ、`/members` に名前/公開タグ検索を実装。実環境確認待ち | `GET /api/v1/recommendations/members`、`GET /api/v1/members?q=&tag=`。カードから公開プロフィールへ移動 | [#8](https://github.com/CSFreshmenUnion/koko/issues/8) |
| 投稿詳細・返信 | 泡の詳細パネルに実装済み・実環境確認待ち | `GET /api/v1/posts/{id}`、`GET /api/v1/posts/{id}/replies`、`POST /api/v1/posts`（`replyToId` 指定）。[現行仕様](features/F11-shared-feed.md) | [#30](https://github.com/CSFreshmenUnion/koko/issues/30) |
| 関連候補 | 各投稿・返信の下に実装済み・実環境確認待ち | 「関連する投稿」を開くと `GET /api/v1/posts/{id}/related` の `reason.commonTags` を表示し、対象の投稿・返信へ移動できる | [#31](https://github.com/CSFreshmenUnion/koko/issues/31) |

ログアウトは Supabase SDK を使用する。フロントは同一オリジンの `/api` に Supabase の Bearer トークンを送る。設定値とOAuthの戻り先は [F01](features/F01-auth.md)、投稿の挙動は [F11](features/F11-shared-feed.md)、Issue 全体の整理は [issues-summary.md](issues-summary.md) を参照する。

また、PR #35 等で更新・作成された [docs/frontend/](frontend/) 配下の画面案（`01`〜`10`、特に `03-home.md` の投稿カード案・泡の投稿案）には現行 API 未実装の項目（おすすめタグ、画像/リンク添付、アバター/自己紹介、通知、詳細設定）が含まれるため、[#18](https://github.com/CSFreshmenUnion/koko/issues/18)・[#19](https://github.com/CSFreshmenUnion/koko/issues/19)・[#38](https://github.com/CSFreshmenUnion/koko/issues/38) で MVP 採用範囲を調整してから実装する。以下の画面・API連携は初期企画の参考案。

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
