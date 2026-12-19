# DB仕様

統合基準（2026-12-19）：main 76c1ad4、クラウド0013。FE/BE接続と自動受入（API350/Web90/E2E42件）は完了。実OAuth・実認証複数人の手動通しと公開保留は別。[現在地](status.md)を参照。

クラウドおよび `main` は `0014_organization_settings` まで適用・反映済み（F14までの15テーブル照合・既存owner1組設定に加え、F15事前バックアップ・全15元テーブル件数/SHA-256照合・全16テーブルRLS/TLS確認完了）。[F13](features/F13-multi-organization.md)・[F14](features/F14-organization-administration.md)・[F15](features/F15-organization-settings.md)。

更新: 2026-12-19。PostgreSQL。実スキーマの正は対象コードの `apps/api/migrations/versions/`。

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
| 0010_social_management | 投稿更新・論理削除列、member_follows、専用索引 |
| 0011_validate_feed_limits | 既存feed_postsのCHECK制約をVALIDATE |
| 0012_multiple_organizations | organization_profiles追加・バックフィル、memberships複数所属対応 |
| 0013_organization_admin | organizations.created_by追加・非NULL部分索引 |
| 0014_organization_settings | organizations.updated_at追加、organization_icons（非公開PNG bytea・2MiB上限CHECK・RLS有効）。`main`・クラウド反映済み |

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

## F13追加スキーマ（0011/0012・main・クラウド反映済み）

0011_validate_feed_limitsは既存の本文/タグ長制約をVALIDATEするだけ。0012_multiple_organizationsはorganization_profiles（団体/利用者の複合PK/FK、表示名/画像/自己紹介/公開範囲/完了状態/更新日時）、membershipのjoined_atと利用者検索索引を追加。既存ユーザーからプロフィールをバックフィルし、user_id単独UNIQUEを外す。新規membership時はトリガーで全体から初期コピー。全体の変更は同期しない。RLS有効。

0012のdowngradeは複数所属があれば変更前に拒否。単一所属でも追加表/列/プロフィールは削除せず残すため、旧コードへの本番切り戻しは別の運用判断が必要。コードの巻戻しだけで更新内容を同期できるとは扱わない。クラウドへのpytestやDB削除は禁止。

## F14追加スキーマ（0013_organization_admin）

`0013_organization_admin`（親 `0012_multiple_organizations`）は `organizations` に `created_by uuid REFERENCES users(id) ON DELETE SET NULL` と非NULL部分索引 `organizations_created_by_idx` を追加する。既存団体は初期値 `NULL` のまま保持し、既存の `memberships.role`（`'member' | 'admin'`）と組み合わせて作成者・指定管理者権限を管理する。`organizations` テーブルの RLS は 0005 から継続して有効。

## F15追加スキーマ（0014_organization_settings・main・クラウド反映済み）

`0014_organization_settings`（親 `0013_organization_admin`）は `organizations.updated_at`（`timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP`）と、`organization_icons` テーブル（`organization_id` PK/FK `ON DELETE CASCADE`、`version uuid NOT NULL`、`content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 2097152)`、`updated_at`、RLS 有効）を追加する。追加データ保護のため `downgrade` は削除を行わない。PR #155 で `main` 反映およびクラウド DB 適用（事前バックアップ・元15テーブル件数/SHA-256一致・全16テーブルRLS/TLS確認）を完了（[F15仕様](features/F15-organization-settings.md)）。
