# GitHub Issueの現在地

更新: 2026-12-18。開発用29件の本文を目的/最新状態/残作業/受入/依存先に統一。既存の担当・ラベル・OPEN/CLOSEDは変更せず、新規Issueは作らない。開発以外の相談/テストIssueは対象外。

PR #41等はmainマージ済み。F12コード9ebd4f1はローカルのみ。仕様が確定していても、未push/未マージ/未結合を完了と扱わない。詳細は [status.md](status.md)、[F12](features/F12-account-social-management.md)。

| Issue | 目的 | 最新状態 | 次の作業 |
| --- | --- | --- | --- |
| [#1](https://github.com/CSFreshmenUnion/koko/issues/1) | 開発環境・CI・検証環境を再現できるようにする | mainにCompose、API用Dockerfile、CI、0001〜0009と手順がある。デプロイ先/検証URL・実Supabase通しは未完了。 | READMEで起動/停止を確認。検証用Supabase接続と所有ロール、移行担当、Webの/api転送とSPA設定、公開URLを確定する。F12/0010は別実装PR後に適用。 |
| [#2](https://github.com/CSFreshmenUnion/koko/issues/2) | Supabase認証・本人情報・招待による団体参加 | mainにBearer検証、GET/PATCH /me、招待参加/レート制限、発行/再発行CLI。PR #41の認証画面もマージ済み。 | 実Google/Supabaseで認証→/me→招待→初期表示名を通す。無効/再発行/二重参加/制限、別団体・セッション切れを検証。 |
| [#3](https://github.com/CSFreshmenUnion/koko/issues/3) | プロフィール・検索・理由付きメンバー推薦API | mainにGET/PATCH /me、/members、/members/{id}、/tags、ルール推薦。プロフィール別投稿/本人いいね一覧はローカルF12の#43。 | 実環境と#44への接続を確認。本人編集はGET /meの非公開タグを保持し、公開メンバー応答で上書きしない。 |
| [#4](https://github.com/CSFreshmenUnion/koko/issues/4) | 相互承認のつながり申請とグラフAPI | F03の相互承認/グラフAPIは未実装。今回の一方向フォロー#45と別機能。 | 提出範囲を確認してから申請/承認/拒否/公開可能エッジの契約をレビューする。採否をこの整理だけで変更しない。 |
| [#5](https://github.com/CSFreshmenUnion/koko/issues/5) | 活動作成・招待・参加・状態変更API | mainに活動APIを実装済み。作成者権限、定員/同時参加、招待/辞退をテスト済み。専用画面は#10で未接続。 | 今回の提出範囲と画面接続を確認。実環境で作成/招待/参加/辞退/状態変更と団体分離を通す。 |
| [#6](https://github.com/CSFreshmenUnion/koko/issues/6) | 活動の成果・質問・感想API | mainに活動時間と参加者投稿/終了後閲覧を実装済み。共有フィールド投稿とは別モデル。 | #10の採用範囲と結合を確認。作成者/参加者/招待のみ/辞退/別団体、完了/中止での閲覧と投稿を確認する。 |
| [#7](https://github.com/CSFreshmenUnion/koko/issues/7) | ログイン・団体参加・初期設定・アクセス制御 | PR #41はmainマージ済み。認証誘導、トークン更新時の状態保持、401復帰、NOT_MEMBER再確認、ログアウトを実装。 | デザインと実Supabase/Google結合、アカウント切替・再読込・通信切断・招待エラーを確認する。メール/パスワード新設や退会は対象外。 |
| [#8](https://github.com/CSFreshmenUnion/koko/issues/8) | メンバー発見・詳細への導線 | main APIを使うホームおすすめ欄と `/members` 検索画面をローカル実装中。認証/所属済み画面のみに接続。実Supabase確認は未完了。 | 検索・理由・公開範囲・プロフィール遷移を検証し、変更をmainへ反映する。F05活動募集・相互申請は未決範囲として別途確認する。 |
| [#9](https://github.com/CSFreshmenUnion/koko/issues/9) | 相互承認つながりマップ画面 | F03マップは未実装。泡ホームやF12のフォロー一覧をマップ完了と扱わない。 | #4の採用/API契約と範囲を確認。採用時はノード/公開エッジ/選択詳細/表示方式/モバイルを実装する。 |
| [#10](https://github.com/CSFreshmenUnion/koko/issues/10) | 活動募集・参加・成果画面 | #5/#6のAPIはmainにあるが専用画面は未接続。プロジェクト創出は交流の一往復と別段階。 | 採用範囲を確認して作成/一覧/招待/参加/状態/成果を接続。単なる投稿作成と活動モデルを混同しない。 |
| [#11](https://github.com/CSFreshmenUnion/koko/issues/11) | MVP統合・約5分デモ | API/プレビューの自動テストは成功。実Google/Supabase・検証環境での投稿→関連→返信の一往復は未完了。 | A/B同団体、C別団体で認証・投稿・関連・返信・再取得・アクセス分離を通す。旧マップ/活動を提出対象とするか確認し、採用分のデモ結果を記録。 |
| [#18](https://github.com/CSFreshmenUnion/koko/issues/18) | 画面構成と機能範囲の整理 | 現行mainはPR #41の泡UIと作成画面。F12のバックエンド仕様は確定。 | 返信/関連/アカウント/いいね一覧/フォロー/編集削除の配置と最終URLを統一。初期モック全項目を採用済みと扱わない。 |
| [#19](https://github.com/CSFreshmenUnion/koko/issues/19) | 投稿・返信・関連とF12のAPI/DB契約 | mainに基本契約/0001〜0009。F12仕様はユーザー確定、コード9ebd4f1と0010はローカルのみ。 | F12差分のレビュー・別実装PRとmain反映。API/DB/FE型・サンプルを同じ版にそろえ、旧活動/推薦と役割を分ける。 |
| [#23](https://github.com/CSFreshmenUnion/koko/issues/23) | 投稿・返信・タグのスキーマ | mainに0004/0005/0006等。団体をまたぐ返信FK、重複タグ、RLSあり。F12の0010は専用DBのみで検証。 | 検証用Supabaseの所有ロール接続とmainに対応する移行を確認。0010は実装コード反映後に適用。 |
| [#24](https://github.com/CSFreshmenUnion/koko/issues/24) | 投稿作成・一覧・詳細API | mainに作成/一覧/詳細・タイトル/検索/タグ/いいね/返信数。編集/削除済み応答の追加はF12ローカル#47。 | #29との実API/再取得確認、F12 main反映後にupdatedAt/isDeleted・削除後の一覧/カーソルを確認する。 |
| [#25](https://github.com/CSFreshmenUnion/koko/issues/25) | 返信作成・会話取得API | mainにreplyToId/rootPostIdと会話一覧。F12ローカルで削除済みの会話保持と競合を検証。 | #30と画面結合。削除済み起点でも会話取得可、削除済みへの直接の新規返信は404というF12契約を接続する。 |
| [#26](https://github.com/CSFreshmenUnion/koko/issues/26) | 理由付き関連投稿API | mainは大小文字を区別しない共通タグ数→日時/ID降順、最大3件。判定元/自分/他団体除外。F12で削除候補を除外。 | #31と結合。候補返信から元投稿へ移動し、タグ編集/削除後は再取得。本文AIへ変える場合のみ別途仕様変更する。 |
| [#27](https://github.com/CSFreshmenUnion/koko/issues/27) | API統合とフロント接続確認 | main API183件の既存CI、F12ローカル9ebd4f1は専用PostgreSQL223件成功・skipなし。実Supabase/画面結合は未完了。 | 実認証で同団体2人＋別団体1人の通しを行い、対象コード/DB/OpenAPI/サンプルの版をそろえて#32へ結果を共有。 |
| [#29](https://github.com/CSFreshmenUnion/koko/issues/29) | 共有フィールド・新規投稿フォーム | PR #41でmainへ実装済み。泡、検索、いいね、ページ追加、作成/入力保持、プレビュー内投稿/戻り先を確認済み。 | 実Supabase/DBで投稿→再読込を確認。返信/関連/管理画面は別Issueへ接続し、未実装と二重計上しない。 |
| [#30](https://github.com/CSFreshmenUnion/koko/issues/30) | 投稿詳細・返信の表示と送信 | mainの詳細ダイアログは一覧データと返信件数のみ。返信一覧/入力/起点移動は未接続。APIはmainにある。 | GET詳細/会話とPOST replyToIdを接続。返信への返信、commonTags候補から会話起点、F12の削除済み表示に対応。 |
| [#31](https://github.com/CSFreshmenUnion/koko/issues/31) | 関連投稿と理由の画面表示 | APIはmainにある。理由付き候補の画面は未接続。 | commonTagsと短い内容を表示し投稿/返信へ移動。取得位置/配置は#18で統一し、F12でタグ変更/削除後に再取得。 |
| [#32](https://github.com/CSFreshmenUnion/koko/issues/32) | 画面結合・複数ユーザー確認 | Web10/E2E3成功。ただし架空プレビューとモック中心で、実認証・DB・全画面の結合は未完了。 | 実SupabaseでA/B同団体とC別団体を用意し投稿→関連→返信→再取得。F12コード反映/画面接続後は追加機能も確認。 |
| [#38](https://github.com/CSFreshmenUnion/koko/issues/38) | 共通レイアウトと追加画面への導線 | PR #41でサイドバー開閉・泡・検索・いいね・作成・ログアウト・プレビュー導線をmain実装。 | アカウント/返信/関連/いいね一覧/フォロー/管理画面の採用分へ接続。保存/削除後の戻り先、未接続ボタンの説明/非表示を整える。 |
| [#43](https://github.com/CSFreshmenUnion/koko/issues/43) | プロフィール別投稿・本人いいね一覧API | 仕様確定。ローカルfeat/backend-social-managementの9ebd4f1に実装、223 APIテスト成功。未push/未PR/未マージ。 | コードレビューと別実装PR、main反映・実Supabase移行/接続。GET /members/{id}/posts?kind=posts/repliesとGET /me/likesを#44へ共有。 |
| [#44](https://github.com/CSFreshmenUnion/koko/issues/44) | アカウント画面・本人いいね一覧 | 画面は未接続。既存プロフィールAPIはmain、追加一覧はF12ローカル#43。いいねの意味/公開範囲は確定済み。 | 自分/他人のプロフィール、GET /meを元にした編集、元投稿/返信別一覧、本人いいね一覧を接続。最終URL/配置を#18で統一。 |
| [#45](https://github.com/CSFreshmenUnion/koko/issues/45) | 一方向フォローAPI・DB | 仕様確定。ローカル9ebd4f1に0010/RLSと状態/追加/解除/双方一覧を実装、同時操作を含め223 APIテスト成功。 | 別実装PRでレビュー/main反映。所有ロールで0010を移行し#46へ契約を共有。 |
| [#46](https://github.com/CSFreshmenUnion/koko/issues/46) | フォロー操作・双方一覧 | FE未接続。方式/公開範囲は確定済み、APIはF12ローカル#45。F03相互承認とは別。 | 状態/追加/解除とfollowing/followersをプロフィールへ接続。自己追加を出さず送信中は二重操作を防ぐ。 |
| [#47](https://github.com/CSFreshmenUnion/koko/issues/47) | 本人限定の投稿編集・会話保持削除API | 仕様確定。ローカル9ebd4f1/0010に実装。編集/いいね/返信と削除の競合、会話/件数/候補の整合を含め223 APIテスト成功。 | 別実装PRでレビュー/main反映。PATCH/DELETEとupdatedAt/isDeletedを#48へ共有し、既存DBへはバックアップ/接続先確認後に移行。 |
| [#48](https://github.com/CSFreshmenUnion/koko/issues/48) | 本人の投稿編集・削除画面 | FE未接続。編集項目と会話を残す削除方式は確定済み、APIはF12ローカル#47。 | Me.id/author.idで導線判定、作成と更新を区別して既存内容を編集。削除確認/取消、isDeletedの印、更新後の詳細/件数/関連/いいね一覧を再取得。 |
