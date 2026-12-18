# バックエンド監査とIssue投稿案（2026-12-18）

対象はmain `2fae520`。以下14件はユーザーの要約承認後にGitHubへ登録済み。登録は未決仕様の確定・実装完了を意味しない。P1は公開前優先、P2は運用整備・規模拡大への備え。実際の不具合と改善提案を区別する。担当は個人に割り当てず、バックエンドとして扱う。

## 登録先

| 監査ID | Issue | 内容 |
| --- | --- | --- |
| A01 | [#88](https://github.com/CSFreshmenUnion/koko/issues/88) | DB障害のJSON応答 |
| A02 | [#89](https://github.com/CSFreshmenUnion/koko/issues/89) | readiness |
| A03 | [#90](https://github.com/CSFreshmenUnion/koko/issues/90) | メンバー一覧 |
| A04 | [#91](https://github.com/CSFreshmenUnion/koko/issues/91) | 活動一覧 |
| A05 | [#92](https://github.com/CSFreshmenUnion/koko/issues/92) | 活動内投稿一覧 |
| A06 | [#93](https://github.com/CSFreshmenUnion/koko/issues/93) | SQL・ロック待ち期限 |
| A07 | [#94](https://github.com/CSFreshmenUnion/koko/issues/94) | テストDB保護 |
| A08 | [#95](https://github.com/CSFreshmenUnion/koko/issues/95) | TLS設定検証 |
| A09 | [#96](https://github.com/CSFreshmenUnion/koko/issues/96) | 診断ログ |
| A10 | [#97](https://github.com/CSFreshmenUnion/koko/issues/97) | SQL性能計測 |
| A11 | [#98](https://github.com/CSFreshmenUnion/koko/issues/98) | 認証遅延・障害計測 |
| A12 | [#99](https://github.com/CSFreshmenUnion/koko/issues/99) | OAuth実確認 |
| A13 | [#100](https://github.com/CSFreshmenUnion/koko/issues/100) | 複数ユーザー・別団体 |
| A14 | [#101](https://github.com/CSFreshmenUnion/koko/issues/101) | 公開環境検証 |

確認範囲：app/main.py、db.py、access.py、auth.py、me.py、posts.py、social.py、members.py、activities.py、activity_posts.py、auth_setup.py、tests/conftest.py、CIと関連仕様。既存OPEN IssueはFE中心で、同じBE課題は見つからなかった。CLOSEDの過去Issueを未実装として再登録しない。

## A01 [P1] DB接続障害を共通JSONエラーで返す

- 種別：障害注入で再現した応答形式の問題。
- 根拠：main.pyの例外ハンドラはApiError/AuthError/RequestValidationErrorのみ。get_connectionをOperationalErrorを送出する依存に差し替え、TestClient(raise_server_exceptions=False)からGET /api/v1/membersを実行すると500、text/plain、`Internal Server Error`。実DBには接続していない。
- 作業：接続失敗・プール枯渇と想定外のDBエラーを区別し、共通error形式へ変換。API仕様にも応答を追記する。例外内容やSQLパラメーターを利用者へ返さない。
- 受入条件：接続失敗・プールタイムアウト・処理中SQL例外それぞれのテストでJSON応答、適切なrollback、秘密値を含まない応答を確認。正常系を維持。
- 未決：503の適用範囲とerror.codeをAPI契約として確認してから実装。すべてのIntegrityErrorを503にしない。

## A02 [P1] DB疎通とスキーマ状態を確認するreadinessを用意する

- 種別：運用改善提案。現行healthは生存確認として正常。
- 根拠：main.pyの/api/healthはDB非依存で常に200。A01の障害注入時も200だった。db.pyのCLIはSELECT 1だけでrevisionを確認しない。
- 作業：livenessを維持し、DB到達性と必要revisionを確認するreadinessを設計。公開情報を最小限にし、期限を設ける。
- 受入条件：DB正常・切断・未移行で期待する状態を返すテスト、デプロイ設定からの利用手順。接続先や資格情報を応答しない。
- 未決：パス・HTTPコード・revision互換判定。A01と契約をそろえる。

## A03 [P2] メンバー一覧の取得件数に上限とページングを設ける

- 種別：容量面の改善提案。現行契約にないため契約変更が必要。
- 根拠：members.pyのlist_membersはlimit/cursorなしで一覧を返す。現時点の性能障害は未計測。
- 作業：検索・公開範囲を維持する安定した並び順とページングを設計し、API/FE契約を更新する。
- 受入条件：複数ページ、検索併用、同一並び順値、非公開・別団体除外、上限境界をテスト。全件を取得したいFEはページをたどれる。
- 未決：上限値、応答形式、既存FEとの移行方法。A10の計測で優先度を判断。

## A04 [P2] 活動一覧を上限付きで取得できるようにする

- 種別：容量面の改善提案。
- 根拠：activities.pyのlist_activitiesは全件取得。参加者等を含む活動が増える場合の検証なし。
- 作業：状態絞り込み・団体境界を保ったページングを設計し、既存呼び出しを調査する。
- 受入条件：複数ページで重複・欠落なし、状態条件と組み合わせ可能、他団体を含まない。API仕様とFEへの変更案内。
- 未決：現行提出範囲に旧活動機能を含めるか、上限と並び順。採用確認までは実装しない。

## A05 [P2] 活動内投稿の全件取得を見直す

- 種別：容量面の改善提案。
- 根拠：activity_posts.pyのlist_activity_postsは投稿数に関係なく全件を返す。
- 作業：会話を読む順序と追加取得方法を設計。参加者限定・終了活動の閲覧条件を維持する。
- 受入条件：多数投稿を複数ページで取得、同時刻でも欠落なし、権限の回帰テスト。非参加者や別団体への漏えいなし。
- 未決：旧活動機能の提出範囲、初期表示を古い順/新しい順どちらにするか。A04と同時に範囲を確認。

## A06 [P1] 実行中SQL・ロック待ちのタイムアウトを設計する

- 種別：運用上の未整備。長時間停止の実被害は未再現。
- 根拠：db.pyはconnect_timeout=5を指定するが、SQL/ロック待ち期限を設定していない。posts.py等にはFOR UPDATEがある。外部DB側の既定値は今回未検証。
- 作業：既存DB設定を確認し、pooler互換の方法でstatement_timeout/lock_timeoutとプール待機上限を設計する。セッション設定が別利用者へ残らないようにする。
- 受入条件：専用ローカルDBで意図的にロック競合を作り、期限内に失敗・rollback・後続成功を確認。A01のJSON契約で返す。
- 未決：各期限値と適用方法。移行処理の期限と通常APIの期限を分ける。

## A07 [P1] DBテストの誤接続と無実行成功を防止する

- 種別：テスト運用改善。
- 根拠：tests/conftest.pyはTEST_DATABASE_URL未設定でDBテストをskipし、指定URLに対するローカル専用判定はない。fixtureには架空データのINSERT/DELETEがある。現行CIは専用PostgreSQLを指定している。
- 作業：通常は専用テストDBだけを許可する起動前検査と、CI/正式確認時にDBテスト未実行なら失敗するモードを追加。接続先の秘密値をログに出さない。
- 受入条件：URL未設定・本番相当ホスト・許可した専用DBをテストし、拒否時は接続やDML前に停止。CIではDBテストの意図しないskipを検出。
- 制約：クラウドの実データDBでpytestを実行しない。DB削除は禁止。

## A08 [P2] リモートDB接続のTLS設定を検証する

- 種別：設定事故を防ぐ改善提案。現在のクラウド接続はTLS確認済み。
- 根拠：db.pyはURLのsslmodeをそのまま使い、リモート接続での安全な設定を要求しない。
- 作業：ローカル開発例外を含むTLS方針を決め、設定検証と接続確認手順を追加する。
- 受入条件：ローカルとクラウドの設定例を区別。禁止設定を秘密値なしで検出するテストと、実接続のTLS状態の確認方法。
- 未決：require/verify-full等の採用基準と証明書配布。現在のDB設定を無断変更しない。

## A09 [P2] リクエスト単位で障害を追跡できるようにする

- 種別：運用改善提案。
- 根拠：main.pyにリクエストID付与・処理時間の構造化記録はない。既存のサーバーログは存在する。
- 作業：リクエストID、ルート、結果、処理時間を記録し、DB/Auth障害と対応付ける。本文、トークン、招待コード、DB URLは記録しない。
- 受入条件：正常・認証失敗・DB障害を同じIDで追跡できる。制御文字や過大な入力IDの扱い、秘密値が出ないことをテスト。
- 未決：ログ形式・保持先・保持期間。A01と連携する。

## A10 [P2] フィード・関連候補の性能を架空データで計測する

- 種別：調査タスク。遅いと断定しない。
- 根拠：posts.pyには件数集計・共通タグのSQLがあり、non-functional.mdの100人/通常API1秒以内は提案段階。再現可能な負荷計測結果はない。
- 作業：専用DBに100人規模と投稿増加ケースの架空データを用意し、一覧・返信・関連・いいねを計測。EXPLAIN ANALYZEと取得件数を記録し、必要な場合だけ索引/SQL変更を提案。
- 受入条件：データ量・実行環境・繰り返し数・分位値・計画を保存。最適化するなら結果と団体境界の回帰テストを同じPRに含める。
- 制約：クラウド実データDBに負荷をかけない。性能目標の正式採用は別途合意。

## A11 [P2] Supabase認証確認の遅延と障害時挙動を計測する

- 種別：調査・運用タスク。
- 根拠：auth.pyは認証が必要な各リクエストでSupabase user APIへ問い合わせ、timeout=5。現状の遅延・同時接続性能は未計測。
- 作業：遅延・タイムアウト・429・5xxをモックで再現し、同時リクエストの待機と返却コードを確認。必要なら接続再利用等を設計する。
- 受入条件：失効トークンを受理しない、障害時に認証を迂回しない、既存401/503契約を維持。計測根拠なしにキャッシュ/JWT独自実装を追加しない。
- 未決：許容遅延と再試行方針。自動再試行による負荷増幅を避ける。

## A12 [P1] 採用OAuth方式の設定と実ログインを検証する

- 種別：既知の検証残作業。FE #57に関連し、ボタン実装は対象外。
- 根拠：メールの実ログインは確認済み。Discord/GitHub/Slackは設定有効化までで実ログイン未確認。Googleは資格情報未準備で無効。
- 作業：Googleの設定担当と値の受け渡し先を確認。採用方式ごとのcallback、許可URL、メール取得、既存アカウントとの関係を検証し、資格情報なしの結果表を残す。
- 受入条件：各方式を成功/設定待ち/失敗で明示し、アクセストークンで/meを取得できる。キャンセル・拒否の挙動も記録。未確認を完了扱いしない。
- 制約：Apple/Azureは保留、X/Spotifyは対象外。管理トークンやclient secretをIssueへ載せない。

## A13 [P1] 実認証を通した複数ユーザー・別団体の最終確認をする

- 種別：統合検証の残作業。既存の自動認可テストを未実装とは扱わない。
- 根拠：実ユーザー1人の主要操作は確認済み。同団体2人・別団体1人での実Supabase認証による最終結果は未記録。
- 作業：専用の検証環境・架空アカウントを用意し、返信・関連・いいね・フォロー・編集削除・非公開プロフィールを通す。
- 受入条件：別団体IDの直接指定や他人の編集削除が拒否され、自分のいいね一覧が他人へ漏れない。トークン失効/未所属も確認し、秘密値なしで結果を記録。
- 依存：検証用アカウント/環境の準備。実利用者のデータを使わず、共有クラウドDBへpytestを向けない。

## A14 [P1] 公開環境でのAPI・DB接続を検証する

- 種別：公開に向けた未実施作業。ローカルからクラウドDBへ接続できることとは別。
- 根拠：公開URLがなく、現時点で確認した画面/APIは127.0.0.1。旧デプロイIssueがCLOSEDでも公開検証済みとは判断しない。
- 作業：配置先・URLが決まった後、環境変数、TLS、接続数、revision、callback/許可URL、起動/停止、A02の監視を確認する。
- 受入条件：公開URLから認証・招待参加・投稿・返信を確認。秘密情報が配信物にない。障害時の切り戻し手順と実行結果を残す。
- 未決：ホスティング先・URL・費用・担当。費用発生や公開は別途承認の対象。今回勝手にデプロイしない。

## 除外・保留

- 不正Unicodeの疑い：孤立サロゲートをJoinOrganizationRequestとActivityPostInputへ渡すと両方ValidationError。hash関数単体のUnicodeEncodeErrorをHTTPのバグとして登録しない。
- 0011の制約検証は別ブランチfix/db-validate-feed-limitsの5410a01に実装済み。今回の監査ブランチには混ぜず、未実装Issueを重複作成しない。
- 通知・新コミュニティ・AIマッチング等の未採用プロダクト機能は追加しない。
- バックアップ復元訓練は有用だが今回の14件へ水増しせず、公開準備時に既存手順を確認して検討する。

## 投稿の扱い

14件ともGitHub登録済み。各見出しと本文をIssueの題名・本文に利用した。A01はbug、それ以外はenhancementで分類し、全件未割り当て。既存Issueの担当・ラベル・OPEN/CLOSEDは変更していない。A03〜A05など未決の契約は、Issueの作成承認と仕様の確定を区別する。
