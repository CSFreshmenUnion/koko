# F01 認証・団体参加

統合基準（2026-12-19）：main 76c1ad4、クラウド0013。FE/BE接続と自動受入（API350/Web90/E2E42件）は完了。実OAuth・実認証複数人の手動通しと公開保留は別。[現在地](../status.md)を参照。



F13の新フローはmain反映・自動受入済み。ログイン→全体プロフィール自動作成→所属一覧→団体ホーム。未所属者だけが自分で招待参加へ進む。以下の旧単一所属フローは互換APIの説明で、画面の現在地はF13を優先する。

状態: 基本APIと画面はmain実装済み。実Supabase/検証環境の通し確認は未完了。対応 #2/#7。

## 処理

現在の対象はGoogle・メールリンク・Discord・GitHub・Slack。最新指示でApple/Azureは保留、X/Twitter/Spotifyは対象から削除。APIはSupabaseが検証したUUIDを共通利用し、プロバイダー別の認証APIやDB列を追加しない。外部metadataを所属/権限に利用しない。詳細・設定手順・未完了範囲は[auth-providers.md](../auth-providers.md)。フロントの採用5方式接続とPKCE/復帰の自動受入はPR #130/#140で完了。

/loginでSupabase Googleログインし、BearerトークンをFastAPIへ渡す。GET /meで所属を確認、未所属は/onboardingで招待参加、初期表示名1〜30字をPATCH /meへ保存。完了後はホームへ進む。1人1団体、二重参加409、無効コード404、毎分10試行を超えると429。

ユーザー指示でメールリンク認証も追加。通常の/loginではGoogleとメールの両方を表示し、SupabaseのsignInWithOtpでログインリンクを送る。パスワードは設けない。送信中の二重操作を防ぎ、失敗時はアドレスを保持、成功時は同じブラウザでリンクを開く案内を出す。リンクから復帰した後はGoogleと同じBearer認証・団体参加・初期設定へ進む。

クラウドでメールを使う場合はSupabaseのEmail provider、送信設定、送信制限、実際の/loginのRedirect URL許可を確認する。ローカルHTTP許可フラグをクラウドメールのために有効にしない。PKCEのため送信時と同じブラウザでリンクを開く。

同じ利用者のトークン更新でホーム/検索/停止状態を保持する。401は更新を1回試し復帰不可ならログイン、NOT_MEMBERの403は所属再確認。ログアウト/利用者切替で旧データを残さない。

## 設定

Google OAuthクライアントへSupabaseのcallback URLを登録し、Supabase Redirect URLsへ `http://localhost:47310/login` と検証Webの/loginを登録する。ComposeはrootのSUPABASE_URL/PUBLISHABLE_KEYをAPIとWebへ渡す。個別Web起動ではVITE_SUPABASE_URL/PUBLISHABLE_KEYを設定する。秘密値は記載/コミットしない。

### ローカルのメール認証

開発だけでSUPABASE_LOCAL_EMAIL_AUTH=true、Web側VITE_SUPABASE_LOCAL_EMAIL_AUTH=true。ローカルSupabaseのSite URLはhttp://localhost:47310、追加の戻り先は/login、メール確認を有効にする。受信箱は通常http://localhost:54324。リンクは送信に使った同じブラウザで開く。

Docker内API用URLはhttp://host.docker.internal:54321、ブラウザ用はhttp://127.0.0.1:54321。ComposeのSUPABASE_BROWSER_URLで分ける。検証/本番はローカルメール用フラグをtrueにせずHTTPSを使う。

## 受入確認

### チームテスト用のメール・パスワード（2026-12-19追加）

ユーザーの追加依頼により、チーム共有Supabase上の専用テストアカウント2件へメール・パスワードでログインできる開発用入口を設ける。`import.meta.env.DEV`かつ`VITE_DEV_PASSWORD_LOGIN=true`のときだけ表示し、本番ビルドや未設定時は表示しない。一般向けのパスワード新規登録・変更機能は追加しない。

SupabaseのsignInWithPasswordを使い、既存の本人確認/Bearer/団体認可へ接続する。送信中の重複操作を防ぎ、成功・失敗ともパスワードを入力状態から消去する。独自にパスワードやトークンをURL・ログ・アプリ用ストレージへ保存しない。失敗理由はアカウントの存在を区別しない。

管理者役は団体を作成してその団体の固定作成者になり、一般ユーザー役は招待コードで後から参加する。Authのroleやmetadataへadminを付けて団体認可を迂回しない。既存団体や既存ユーザーは変更しない。

接続/共有/操作手順はルートREADME、パスワードと接続秘密値はGit対象外の`.env.team-test/README.md`等へ保存する。受入条件：開発フラグ制御、本番非表示、二重送信防止・失敗時のメール保持/パスワード消去、実Supabaseで2アカウントのログイン、作成者と招待参加者の権限差。

未認証/未所属が非公開データへ入れない、有効/無効/再発行/二重参加、初期設定、トークン更新/401復帰、ログアウト/利用者切替、実ブラウザでの認証を確認する。自動テストの成功と実Supabaseの確認を分ける。

メール/パスワードの新規登録・変更、画像アップロード、退会は今回対象外。招待の管理画面/期限などを追加する場合は別途仕様化する。
