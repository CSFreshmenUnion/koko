# 複数ログイン方式のバックエンド対応

## 2026-12-18 Google認証の設定反映

ユーザーがGoogle Cloudで発行しローカルの秘密ファイルへ保存したClient ID/Secretを、管理APIでGoogle providerだけに反映した。管理設定の有効状態・Client ID一致と、公開Auth設定のGoogle有効状態を再取得して確認。他providerの公開有効状態に変更なし。直後の公開設定には反映遅延があったが、再確認では有効。実ブラウザでのGoogleログイン完了は未確認。以下の「Google資格情報未準備・無効」は今回より前の状態を示す。DB・フロントコードは変更していない。

## 対象と完了範囲

ユーザーの最新指示：Apple・Azureは保留、X/Twitter・Spotifyは採用対象から削除。設定CLIではこの4方式を指定して有効化することもできない。Apple/Azureのローカル入力欄は将来用に保持し、X/Spotifyの入力欄は削除する。過去の受入テストや議事録は履歴として保持する。

現在の対象はGoogle、メールリンク、Discord、GitHub、Slack。BE固有のOAuthコールバックは追加せず、FEの5方式ログイン画面はPR #130/#140までに接続・PKCE/復帰の自動受入済み。実OAuth完了は未確認。

最新の設定状況：メール・Discord・GitHub・Slack OIDCはSupabase管理APIで有効状態を確認済み。GitHub/Slackは保存された資格情報を反映した。Googleも資格情報を反映し有効化済み。Apple/Azureは保留、X/Spotifyは削除として無効を維持。各社側のcallback設定と実ブラウザでのOAuth完了は別途確認が必要。

FastAPIは既存の`GET {SUPABASE_URL}/auth/v1/user`でBearerトークンを検証し、応答の`id`（Supabase UUID）を利用者IDとする。プロバイダーごとのAPI・コールバック・DB列は追加不要。各社のアクセストークン、IDトークン、Discord ID等を直接FastAPIへ渡さず、Supabaseのaccess_tokenを使う。

同じSupabase UUIDなら既存のプロフィール・所属を使う。別UUIDなら別利用者であり、APIがメールアドレスや表示名を見て勝手に統合することはない。Supabase側のidentity linkingとアプリでのアカウント統合は別。手動リンク/統合画面は今回作らない。

ログイン成功後は本人用の所属一覧と全体プロフィールへ進む。団体参加は招待コードまたは団体作成を使い、全体プロフィールから初期コピーする。団体内操作は有効所属が必要で、未所属403・別団体404・本人限定操作のルールを維持する。外部サービスのメールやプロフィール情報はAPIの権限判定に使わない。

## 管理者が準備する設定

管理用CLI `python -m app.auth_setup` を追加する。既定は公開設定の状態確認と資格情報の準備状況表示だけで、変更は`--apply`指定時のみ。資格情報がそろった方式だけを有効化し、未指定の方式・既存設定は無効化しない。管理用トークンとOAuth秘密値は環境変数から読み、出力しない。

| 方式 | Supabase側の設定・必要情報 | 公式手順 |
| --- | --- | --- |
| メールリンク | Email provider、Site URL/Redirect URLs、送信設定・送信制限。パスワードなし | [メールリンク](https://supabase.com/docs/guides/auth/auth-email-passwordless) |
| Google | Google OAuthアプリのClient ID/Secret | [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) |
| Discord | Discord ApplicationのClient ID/Secretとcallback | [Discord](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord) |
| Apple（保留） | 今回は設定・有効化しない | [Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple) |
| Azure/Microsoft（保留） | 今回は設定・有効化しない | [Azure](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure) |
| GitHub | GitHub OAuth AppのClient ID/Secretとcallback | [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) |
| Slack | Slack OIDCアプリのClient ID/Secret。公式の現行providerは`slack_oidc` | [Slack](https://supabase.com/docs/guides/auth/social-sign-in/auth-slack) |

各社側のcallbackは`https://<project-ref>.supabase.co/auth/v1/callback`。Webへ戻るURLとは別。SupabaseのAuthentication → Sign In / Providersで各方式の資格情報を設定し、実際のWebの`/login`をRedirect URLsへ登録する。`127.0.0.1`と`localhost`は別の戻り先として扱う。

Client SecretやApple署名鍵はSupabaseの秘密設定へ登録し、VITE_変数・文書・Issueへ置かない。FastAPI側は同じSUPABASE_URL/PUBLISHABLE_KEYだけを使うため、各社のsecretをAPIの.envに増やす必要もない。

## フロント担当へ渡す接続条件

ログイン開始・PKCE復帰はSupabase SDKで扱い、その後は従来と同じ`Authorization: Bearer <Supabase access_token>`で`GET /api/v1/me`へ進む。メールはsignInWithOtp、OAuthは選んだproviderでsignInWithOAuthを使う。ログイン画面のボタンは #57 で接続した（次節）。

Twitterの現行公式例は`x`、Slackは`slack_oidc`。現在インストール済みのSupabase Auth SDK 2.120.0は両方のProvider型を持つことを確認した。別環境や旧SDKでは対応を確認し、型キャストだけで対応済みと扱わない。Slackは新規設定ではOIDCを使い、古い`slack`設定と混同しない。

## 受入確認

- Supabase応答を代役にした各方式のテストで、外部IDやuser_metadataではなくSupabase UUIDを採用することを確認する。
- 同じUUIDへの繰返しアクセスで、プロフィール・団体参加状態が保持されることを確認する。
- 外部metadataに団体ID/adminがあっても、招待なしでは投稿を閲覧できないことを確認する。
- 実設定後は各方式でログイン→/me→招待→初期設定→投稿を通す。匿名/無効/期限切れ拒否は既存テストも実行する。
- API単体テスト成功と、各社OAuth設定・実ブラウザ成功を区別する。

現在はクラウドSupabaseの採用5方式の設定が有効。各OAuth方式の実ログインは未確認。APIの対応確認だけで「全方式ログイン可能」と表示しない。

認証ブランチのAPIテストは既存183件＋追加18件の計201件が専用ローカルDBで成功、skipなし。外部Auth応答を代役にするテストであり、各社の実OAuth接続確認ではない。

## 管理用トークン受領後に実施したこと

Supabase Management APIの認証設定を読み取り、Email有効・全OAuthの資格情報未登録を確認した。Emailを維持し、`http://127.0.0.1:47310/login`と`http://localhost:47310/login`を許可済み戻り先へ追加して再取得で検証した。既存のSite URL・メール確認方針・未準備のOAuth方式を変更していない。DB操作・削除は行っていない。

管理用トークンと各社OAuth資格情報は別物。管理用トークン受領直後は各方式の資格情報が未登録だったが、その後採用OAuth4方式の資格情報を反映した。補助ツール起動エラーでブラウザ操作も使えず、各社アプリの作成は本人操作待ち。Supabaseプラグインも調べたが認証設定更新の専用ツールがなく、管理APIを使用した。

### 資格情報を入れる場所

ルートのGit対象外`.env.supabase-auth`に空の入力欄を作成済み。SUPABASE_ACCESS_TOKENは管理操作用。各方式には以下のClient IDとsecretを保存する。

| 方式 | 変数の接頭辞 |
| --- | --- |
| Google | SUPABASE_AUTH_GOOGLE |
| Discord | SUPABASE_AUTH_DISCORD |
| Apple（保留・入力不要） | SUPABASE_AUTH_APPLE |
| Azure（保留・入力不要） | SUPABASE_AUTH_AZURE |
| GitHub | SUPABASE_AUTH_GITHUB |
| Slack OIDC | SUPABASE_AUTH_SLACK_OIDC |

各接頭辞に`_CLIENT_ID`と`_SECRET`を付ける。Appleのsecretは署名鍵そのものではなく生成したクライアントsecret。Azureは対象テナントURLを`SUPABASE_AUTH_AZURE_URL`へ明示する。チャットには貼らない。

CLIは設定ファイルを自動探索しないため、実行時にルート.envと.env.supabase-authを環境へ読み込む。`python -m app.auth_setup`の既定は読み取りのみ。`--apply`で資格情報がそろった方式だけを有効化する。`--providers discord github`のように対象を絞れる。`--allow-redirect <正確なURL>`は既存リストを残して追加する。メール確認を無効化したり、DBの作成/削除/SQLを実行する機能は持たない。

設定CLI19テスト成功。全API217件は戻り先追加前の版で成功し、その後の追加3ケースは戻り先保持/拒否の単体テストとして確認済み。フロントコードは今回変更していない。

## ログイン画面のボタン（#57）

ログイン画面は `VITE_AUTH_PROVIDERS` に並べた方式だけボタンを出す。値は `google`・`discord`・`github`・`slack_oidc` のカンマ区切り。未指定ならGoogleだけ（従来どおり）、空文字なら外部ログインのボタンを出さずメールリンクだけにする。未知の値は無視する。方式名は公開して問題ない値で、Client Secretは引き続きSupabaseの管理画面にだけ置く。

- 例: 現在はGoogleも有効化済みのため、5方式を表示するには `VITE_AUTH_PROVIDERS=google,discord,github,slack_oidc` を使う（メールは別表示）。環境変数の変更後はWebを再起動する。
- 戻り先は従来どおり実際のWebの `/login`。PKCEを維持する。開始中は全ボタンを無効にし「〇〇に移動しています…」と表示する。開始失敗は「〇〇ログインを開始できませんでした。」、キャンセル・失敗の戻り（`?error=`）は既存の表示を使う。ブラウザの戻るで復帰した場合はボタンを再び押せる。
- 管理画面側で必要な設定: 各社アプリのcallbackに `https://<project-ref>.supabase.co/auth/v1/callback`、SupabaseのRedirect URLsに実際のWebの `/login` を登録し、方式を有効化する。

Googleを並べていないときは「Googleログインは準備中です。ほかの方法でログインしてください。」と理由を表示する。

確認状況: 4方式それぞれのSDK呼び出し（provider名・戻り先）、開始失敗時の表示、移動中の二重操作防止、Google未設定時の説明、設定値の解釈は単体テスト済み。メールリンクの送信はPR #79のテストを維持。Discord・GitHub・Slackの実ブラウザでのログイン成功は未確認（各社のcallback設定と実アカウントが必要）。Googleは設定有効化済み・実ログイン未確認で未確認。
