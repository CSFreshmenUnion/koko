# フロントエンド仕様書

状態: 草案。

## F12バックエンドへの接続（2026-12-18）

PR #41はmainへマージ済み。本BEブランチで [F12](features/F12-account-social-management.md) の一覧・フォロー・本人限定編集/削除を追加。FE側は [API仕様書](api.md) と `docs/samples/` を参照して接続する。いいね一覧は本人専用、フォローは団体内の一方向、削除は会話を残す印を返す。表示名で所有者判定せずMe.idとauthor.idを使う。削除/編集後は関連・件数・一覧を再取得し、`isDeleted` の投稿を通常本文として表示しない。

この作業ではFEのコードは変更していない。実認証との結合、返信・関連・アカウント画面・フォロー・編集削除の画面接続は引き続き必要。以下の未マージ/未決という記録は各時点の履歴であり、同じ項目は本追記とF12確定仕様を優先する。

## 追加する画面と最新の検証（2026-12-18）

[F12](features/F12-account-social-management.md) のアカウント閲覧/編集・いいね一覧・フォロー・投稿編集/削除を追加計画に含める。返信・理由付き関連表示は既存#30/#31で継続。表示項目と公開範囲、フォロー方式、削除時の会話保持は未決で、下記の初期モックにある全項目を採用済みと扱わない。

PR #41 `c25877d` は未マージ。新規投稿フォームと認証状態保持/401復帰、サイドバー開閉、プレビュー内投稿/戻り先は実装・単体10件/E2E3件確認済み。実認証・DB結合、返信一覧/送信、関連候補は残る。以下の12/17追記は当時の `a197f4d` の履歴。

## PR #41確認後の追記（2026-12-17）

PR #41 `a197f4d` は未マージ。共通レイアウト・泡の一覧・検索・いいね・ページ追加と一覧データによる詳細パネルはPR内にある。新規投稿は導線と準備中表示、返信は件数のみで、返信一覧・入力と関連候補は未実装。mainとPRの状態を分けて扱う。

詳細左上の丸印は表示名の先頭文字を使う仮アバター。開発限定の架空データプレビューは実認証・投稿・DBの通し確認の代わりにはならない。プレビューと通常画面の導線、トークン更新での画面状態保持、401/403の復帰を先に整える。

実装の着手順・受入条件は [pr41-next-steps.md](pr41-next-steps.md)。B案の正式採用はチーム確認待ち。以下の表は12/16のmainの記録。

## 現行MVPの画面と接続（2026-12-16時点）

| 画面 | 状況 | API・動作 | 対応Issue |
| --- | --- | --- | --- |
| ログイン | `/login` 実装済み。実アカウントでの疎通確認待ち | Supabase Auth の Google ログイン（開発時はメールリンク）を開始し、復帰後に `GET /api/v1/me` で所属を確認する | [#7](https://github.com/CSFreshmenUnion/koko/issues/7) |
| 団体参加・初期プロフィール | `/onboarding` 実装済み。検証環境での招待コード登録・ブラウザ通し確認待ち | 招待コード（`POST /api/v1/organizations/join`）と表示名（`PATCH /api/v1/me`）を順に登録する | [#7](https://github.com/CSFreshmenUnion/koko/issues/7) |
| 共通レイアウト・ルート保護 | 実装済み・実環境確認待ち | 共通サイドバー・ルーティング、未ログイン→`/login`、未所属/未設定→`/onboarding`、設定済み→`/` 遷移、最小ログアウト導線 | [#7](https://github.com/CSFreshmenUnion/koko/issues/7), [#38](https://github.com/CSFreshmenUnion/koko/issues/38) |
| 共有フィールド・新規投稿 | 泡表示・検索・いいね・新規投稿を実装、実環境確認待ち | `GET /api/v1/posts`（`nextCursor` ページ分割）と `POST /api/v1/posts`。[03-home.md](frontend/03-home.md)（③-B 泡の投稿を採用）・[04-post-new.md](frontend/04-post-new.md) | [#18](https://github.com/CSFreshmenUnion/koko/issues/18), [#29](https://github.com/CSFreshmenUnion/koko/issues/29) |
| 投稿詳細・返信 | 未実装・実API接続待ち | `GET /api/v1/posts/{id}`、`GET /api/v1/posts/{id}/replies`、`POST /api/v1/posts`（`replyToId` 指定）。[05-post-detail.md](frontend/05-post-detail.md) | [#30](https://github.com/CSFreshmenUnion/koko/issues/30) |
| 関連候補 | 未実装・実API接続待ち | `GET /api/v1/posts/{id}/related` の `reason.commonTags` を表示し、対象の投稿・返信へ移動する（#26 関連度拡張があれば追従） | [#31](https://github.com/CSFreshmenUnion/koko/issues/31) |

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

- 同一オリジンの `/api`（開発時は Vite の proxy）、Cookie を使う
- 型は OpenAPI から生成する。API 完成前は [api.md](api.md) の型で MSW を作る
- 環境変数 `VITE_GOOGLE_CLIENT_ID`
