# #57 ログイン方式別の受入記録

2026-12-19、main の ae196bf を基準に Windows の Edge で確認。実サービスの認可完了は未確認のため、Issue は継続する。

| 方式 | SDK が生成した要求 | 実ログインからホームまで |
| --- | --- | --- |
| Google | google、S256、/login、模擬拒否後に再試行可能 | 未確認 |
| Discord | discord、S256、/login、模擬拒否後に再試行可能 | 未確認 |
| GitHub | github、S256、/login、模擬拒否後に再試行可能 | 未確認 |
| Slack | slack_oidc、S256、/login、模擬拒否後に再試行可能 | 未確認 |
| メール | OTP、S256、/login、送信後の案内を確認 | [既存の実認証記録](frontend.md)あり。今回の実配送と現在のホーム到達は未確認 |

## 再現条件

1. ローカル専用の Vite で VITE_AUTH_PROVIDERS を google,discord,github,slack_oidc に設定。VITE_SUPABASE_URL は http://127.0.0.1:47519、公開キー欄はテスト用のダミー値、VITE_SUPABASE_LOCAL_EMAIL_AUTH は false とする。
2. LOGIN_PKCE_E2E=1 で e2e/login-pkce.spec.ts と e2e/auth-navigation.spec.ts を実行。今回は Playwright の msedge、1ワーカー、Web は http://127.0.0.1:47523。新規5件と既存8件が成功した。
3. 幅375pxで横幅、OAuthのTab移動とEnter、メールのEnter送信を確認。認可・メール送信はブラウザ内で遮断し、実SDKが作った要求の方式、同一オリジンの戻り先、PKCEチャレンジの有無と方式だけを判定。実メールの配送や外部認可は行わない。

型チェック、単体テスト76件、Webビルドは成功。既存テストでは二重操作防止、pageshow復帰、401時の更新、ログアウト、アカウント切替を確認。LoginPage のAPI認証は Supabase セッションの access_token を使用する。

全体ビルドは Windows で既存の @plasmicapp/host の ./update_version.sh が実行できず失敗した。

## 残る実環境確認

専用の検証環境で方式ごとに独立したセッションを使い、本人が認可する。メールは送信時と同じブラウザで開く。検証団体を選択し、団体別の /me が200を返してホームが開くことまでを確認する。未所属時は検証団体への招待参加と表示名保存を確認する。キャンセル・拒否・失敗からの復帰は実サービスでも別途確認する。記録には方式、成否、遷移先の種類、HTTPステータスだけを残す。
