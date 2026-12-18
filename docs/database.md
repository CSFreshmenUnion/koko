# DB仕様

変更予定：[F13](features/F13-multi-organization.md)の複数所属・organization_profiles追加案は未適用。memberships.user_id一意の変更と既存プロフィールの移行は、API認可/互換対応と合わせて実施する。新revisionは未採番で、保留中0011と調整する。今回DB操作はしない。

更新: 2026-12-18。PostgreSQL。実スキーマの正は対象コードの `apps/api/migrations/versions/`。

ユーザー指示でアプリデータもSupabaseクラウドDBへ集約する。接続・既存データ移行・切り替え状況は[cloud-database.md](cloud-database.md)。設定を用意したことと、移行完了を区別する。

| リビジョン | mainの内容 |
| --- | --- |
| 0001_baseline | 初期基準 |
| 0002_user_memberships | users・organizations・memberships。利用者IDはSupabase UUID、1人1団体 |
| 0003_invite_attempts | 認証利用者ごとの招待試行レート制限 |
| 0004_feed_posts | 元投稿/返信のfeed_posts、文字列タグ。団体IDを含む返信先/元投稿FK |
| 0005_protect_api_tables | 当時の6テーブルでRLS有効 |
| 0006_post_title_likes | 任意タイトル・サイズ制約・feed_post_likes・索引 |
| 0007_profile_tags | users.visibility、tags、user_tags |
| 0008_activities | activities、activity_members、activity_tags |
| 0009_activity_posts | 活動の成果/質問/感想 |

以後の追加テーブルもRLS有効。Supabase公開キーで直アクセスするポリシーは作らずAPI用DB所有ロールを使う。旧案のgoogle_sub/sessions/connections/games/notificationsテーブルは存在しない。

## 制約

- membershipsは利用者ID一意、status=active/left。団体・利用者の複合FKでタグ/活動参加/返信の団体混在を防ぐ。
- 投稿本文1〜1000字、元投稿タイトル任意100字、投稿タグ各30字・最大3件。最大3件・返信タイトル禁止はAPI側検証。
- プロフィールの自己紹介500字、タグ各20字・最大30件、公開範囲org/private。投稿タグとは別に扱う。
- feed_post_likesは(post_id,user_id)のPK。プロフィールタグは公開範囲を持つ。これらの非公開情報を公開応答へ混ぜない。

## 0010_social_management（main・クラウド反映済み）

9ebd4f1の実装はmain cc640b1へマージ済み。クラウドDBもバックアップ後0010へ適用済み。

- feed_postsにupdated_at/deleted_at。未削除は非空本文、削除済みは空本文/nullタイトルというCHECK。会話のFKとIDは維持。
- プロフィール投稿と本人いいね一覧の索引。
- member_follows: 団体/follower/followedの複合PK、自己操作禁止、双方の所属への複合FK、作成日時、両方向の一覧索引、RLS。
- APIは削除時に当該タグ/いいねを消し、他人の返信は消さない。投稿行ロックで編集/削除/いいね/直接返信を直列化する。
- downgradeはフォロー/日時列等を除去し、削除済み本文を「削除された投稿」の印へ置き換える。消した内容は復元しない。

巻戻し/再適用は専用テストDBで確認済み。クラウドはバックアップ後0010へ更新しデータ保持を確認した。今後もDB削除禁止、別環境への反映は対象/バックアップ/コード版を確認する。
