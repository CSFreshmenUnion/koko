# F01 認証・団体参加

- 担当：kocha（API）/ 画面担当は未定
- 優先度：P0
- 状態：草案

> 数値の制限値など、`../spec.md` にない詳細は提案。レビューで確定する。

## 目的

2026-12-18追記: ログイン画面の整備と実Supabaseでの認証確認を追加計画に含める。認証処理自体とデザインの完成を区別し、既存Google認証を利用する。メール/パスワード登録・変更や退会の採用は未決。[F12](F12-account-social-management.md) と #7 を参照。
所属メンバーだけが団体の情報を使えるようにする。

## ユーザーストーリー
- メンバーとして、ログインして自分の団体に参加したい。

## 画面・操作フロー
- `/login` で Google ログインする。
- 未所属なら `/onboarding` で招待コードを入力する。
- 参加後はプロフィールを登録し、`/` へ移動する。

## 入力・バリデーション
- 招待コード: 必須。

## 処理・状態遷移
- 未認証は `/login`、未所属は `/onboarding` へ誘導する。
- membership を作成する。同じ団体への二重参加は作らない。

## API・データモデル
- ログインとログアウトは Supabase Auth。FastAPI は `GET /api/v1/me`、`POST /api/v1/organizations/join` で Supabase の Bearer トークンを検証する。
- `users`, `organizations`, `memberships`

## エラー・例外処理
- 未認証 401、他団体 403、無効なコード 404、参加済み 409。

## 受入条件

PR #41確認後の追加検証（2026-12-17、#7）:

- [ ] 同一利用者のトークン自動更新で検索条件・取得済みページ・開いた詳細・停止状態が失われない。
- [ ] 一覧・投稿・返信・いいね等の401は認証再確認で復旧し、復旧不可ならログインへ進む。同じ無効トークンの再試行を続けない。
- [ ] 403は所属を再確認し、別利用者への切替・ログアウト時は以前の非公開データを消す。
- [ ] 未認証者は非公開データを取得できない
- [ ] 他団体のユーザーは非公開データを取得できない
- [ ] 正しい招待コードで参加できる
- [ ] 二重に参加できない

## 依存関係
なし（他の全機能の前提）

## 未決事項
- 検証環境での招待コードと団体の投入担当。ローカル開発では [発行コマンド](../seed-data.md) を使用できる。
- 招待コードの発行者・期限
- 管理者権限の有無

## Googleログインの接続手順

1. Google Cloud で Web アプリ用OAuthクライアントを作成し、Supabase の Google プロバイダーに表示されるコールバックURLを Google の承認済みリダイレクトURIに登録する。
2. Supabase Auth の Google プロバイダーを有効にし、Google のクライアントIDとシークレットを設定する。Supabase Auth の Redirect URLs にローカル用の `http://localhost:47310/login` と利用するデプロイ先の `/login` を登録する。
3. Docker Compose で起動する場合はリポジトリ直下の `.env` に `SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` を設定する。ローカルで個別起動する場合は、Vite側に同じ値を `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` として設定する。FastAPI側にも元の2変数を渡す。
4. APIのDBにマイグレーションを適用し、`/login` でGoogleログインを試す。未所属の場合は同じ画面に招待コード入力を表示する。参加テストにはDBに登録済みの招待コードが必要。

GoogleクライアントシークレットとDB接続情報はサーバー側の設定に保管する。フロントへ渡すキーには公開キーを使う。[SupabaseのGoogle設定手順](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## 実装状況

### ローカルのメール認証

開発時に `SUPABASE_LOCAL_EMAIL_AUTH=true` を渡すと、ログイン画面からテスト用メールアドレスにログインリンクを送れる。ローカルSupabaseの設定では、サイトURLを `http://localhost:47310`、追加の戻り先を `http://localhost:47310/login` にし、`auth.email.enable_confirmations` を有効にする。メール受信箱は通常 `http://localhost:54324`。ログインリンクは送信に使った同じブラウザーで開く。

Docker Composeでは、`SUPABASE_URL=http://host.docker.internal:54321` をAPI用に、`SUPABASE_BROWSER_URL=http://127.0.0.1:54321` をブラウザー用に設定する。`SUPABASE_PUBLISHABLE_KEY` にはローカルSupabase起動時の公開キーを使う。既存のCompose PostgreSQLは引き続きアプリのデータを保存する。[Supabaseのローカル認証テスト](https://supabase.com/docs/guides/auth/testing-auth-flows)

フロントは Supabase Auth の PKCE フローで `/login` に戻り、`/me` で所属を確認する。未所属と初期プロフィール未完了の場合は `/onboarding` を表示する。参加後に表示名を保存すると初期設定が完了する。共有フィールドへの遷移は後続の画面実装で接続する。

## 従来のCookie方式の提案（参考）

```mermaid
sequenceDiagram
  participant U as 利用者
  participant W as Web
  participant G as Google
  participant A as API
  U->>W: ログインを押す
  W->>G: 認証
  G-->>W: ID トークン
  W->>A: POST /auth/google
  A-->>W: Me + セッション Cookie
  W-->>U: 未所属なら /onboarding、所属済みなら /
```

- 初回ログイン時は Google の名前（30文字まで）と画像を初期値にする。メールアドレスは保存しない。
- 招待コードは前後の空白を除き、大文字小文字を区別しない。DB にはハッシュを保存する。
- ログアウトはサーバーのセッションを削除する。期限切れは 401。
- Google の画面を閉じた場合は、ログイン画面に留まりエラーを出さない。
