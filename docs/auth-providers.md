# 複数ログイン方式のバックエンド対応

## 対象と完了範囲

Google、メールリンク、Discord、X/Twitter、Apple、Azure/Microsoft、GitHub、Slack、Spotifyを対象とする。今回の変更はバックエンドの回帰テストと仕様・設定手順のみ。フロントエンドのコードやログイン画面は変更しない。

FastAPIは既存の`GET {SUPABASE_URL}/auth/v1/user`でBearerトークンを検証し、応答の`id`（Supabase UUID）を利用者IDとする。プロバイダーごとのAPI・コールバック・DB列は追加不要。各社のアクセストークン、IDトークン、Discord ID等を直接FastAPIへ渡さず、Supabaseのaccess_tokenを使う。

同じSupabase UUIDなら既存のプロフィール・所属を使う。別UUIDなら別利用者であり、APIがメールアドレスや表示名を見て勝手に統合することはない。Supabase側のidentity linkingとアプリでのアカウント統合は別。手動リンク/統合画面は今回作らない。

ログイン成功だけでは団体へ参加できない。全方式で招待参加・初期表示名設定が必要で、未所属403・別団体404・本人限定操作のルールを維持する。外部サービスのメールやプロフィール情報はAPIの権限判定に使わない。

## 管理者が準備する設定

| 方式 | Supabase側の設定・必要情報 | 公式手順 |
| --- | --- | --- |
| メールリンク | Email provider、Site URL/Redirect URLs、送信設定・送信制限。パスワードなし | [メールリンク](https://supabase.com/docs/guides/auth/auth-email-passwordless) |
| Google | Google OAuthアプリのClient ID/Secret | [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) |
| Discord | Discord ApplicationのClient ID/Secretとcallback | [Discord](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord) |
| X/Twitter | X OAuth 2.0アプリのClient ID/Secret。公式の現行providerは`x`。SDK対応版を確認 | [X/Twitter](https://supabase.com/docs/guides/auth/social-sign-in/auth-twitter) |
| Apple | Apple DeveloperのServices ID・署名鍵等から作成するクライアントsecret。Web用secretは期限管理が必要 | [Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple) |
| Azure/Microsoft | Entraアプリ登録のClient ID/Secret、対象テナント設定。開始時にemail scopeが必要 | [Azure](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure) |
| GitHub | GitHub OAuth AppのClient ID/Secretとcallback | [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) |
| Slack | Slack OIDCアプリのClient ID/Secret。公式の現行providerは`slack_oidc` | [Slack](https://supabase.com/docs/guides/auth/social-sign-in/auth-slack) |
| Spotify | SpotifyアプリのClient ID/Secretとcallback。アプリの公開/利用者制限も確認 | [Spotify](https://supabase.com/docs/guides/auth/social-sign-in/auth-spotify) |

各社側のcallbackは`https://<project-ref>.supabase.co/auth/v1/callback`。Webへ戻るURLとは別。SupabaseのAuthentication → Sign In / Providersで各方式の資格情報を設定し、実際のWebの`/login`をRedirect URLsへ登録する。`127.0.0.1`と`localhost`は別の戻り先として扱う。

Client SecretやApple署名鍵はSupabaseの秘密設定へ登録し、VITE_変数・文書・Issueへ置かない。FastAPI側は同じSUPABASE_URL/PUBLISHABLE_KEYだけを使うため、各社のsecretをAPIの.envに増やす必要もない。

## フロント担当へ渡す接続条件

ログイン開始・PKCE復帰はSupabase SDKで扱い、その後は従来と同じ`Authorization: Bearer <Supabase access_token>`で`GET /api/v1/me`へ進む。メールはsignInWithOtp、OAuthは選んだproviderでsignInWithOAuthを使う。ボタン実装は今回の対象外。

Twitterの現行公式例は`x`、Slackは`slack_oidc`。現在インストール済みのSupabase Auth SDK 2.120.0は両方のProvider型を持つことを確認した。別環境や旧SDKでは対応を確認し、型キャストだけで対応済みと扱わない。Slackは新規設定ではOIDCを使い、古い`slack`設定と混同しない。

## 受入確認

- Supabase応答を代役にした各方式のテストで、外部IDやuser_metadataではなくSupabase UUIDを採用することを確認する。
- 同じUUIDへの繰返しアクセスで、プロフィール・団体参加状態が保持されることを確認する。
- 外部metadataに団体ID/adminがあっても、招待なしでは投稿を閲覧できないことを確認する。
- 実設定後は各方式でログイン→/me→招待→初期設定→投稿を通す。匿名/無効/期限切れ拒否は既存テストも実行する。
- API単体テスト成功と、各社OAuth設定・実ブラウザ成功を区別する。

調査時点でクラウドSupabaseのEmailは有効。Googleと追加OAuth方式の有効化・資格情報登録、各方式の実ログインは未完了。APIの対応確認だけで「全方式ログイン可能」と表示しない。

認証ブランチのAPIテストは既存183件＋追加18件の計201件が専用ローカルDBで成功、skipなし。外部Auth応答を代役にするテストであり、各社の実OAuth接続確認ではない。
