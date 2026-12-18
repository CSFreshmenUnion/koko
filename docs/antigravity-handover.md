# Antigravity向け引継ぎ

更新：2026-12-19。今回の区切りでは追加開発を止めて、ユーザー指示で記録を優先した。

## 最初に読むもの

1. AGENTS.md、[README](README.md)、[現在地](status.md)。
2. [議事録](gijiroku.md)の有効な重要項目と最新10件。特に057〜059。
3. [F13](features/F13-multi-organization.md)（稼働済み）と[F14](features/F14-organization-administration.md)（追加依頼・未実装）。
4. 担当箇所の[API](api.md)、[DB](database.md)、[バックエンド](backend.md)、[フロント](frontend.md)、[決定事項](decisions/decided.md)。

**直近の依頼は、団体参加前の共通画面からの団体作成・招待コード発行・管理者指定。F13の複数団体対応を作り直す依頼ではない。**

## 現在、使えるもの

- PR [#123](https://github.com/CSFreshmenUnion/koko/pull/123)はマージ済み。コードのmainは`e89c0fa`。ローカル共有mainも更新済み。
- 全体プロフィール自動設定、所属一覧、招待参加時の初期コピー、団体別プロフィール、同一アカウントの別タブ別団体、下書き/状態分離、全タブログアウトが実装・稼働済み。
- ユーザーの「利用開始まで」の指示を受け、Supabaseのpublicアプリスキーマを0010から`0012_multiple_organizations`まで適用した。0011も含む。**クラウドが0010のままという古い記述を現在状態と扱わない。**
- 移行前バックアップを作成しpg_restore --listで検証。既存14アプリテーブルは、元の列について件数とSHA-256を前後照合し一致。団体プロフィールのバックフィル一致・RLS・TLSも確認。Auth/storageスキーマは触っていない。
- 通常URLで起動し、Web経由/api/readyが200（database/schemaともok）。未認証/accountは401。Chromiumでログイン画面へ遷移・pageerrorなしを確認。ユーザーの実OAuth完了までは確認していない。

## 起動中のサービス

| 用途 | URL/状態 |
| --- | --- |
| 実際のアプリ | http://127.0.0.1:47310/organizations （未ログインなら/login） |
| API | http://127.0.0.1:47311/api/docs |
| DB/スキーマ確認 | http://127.0.0.1:47310/api/ready |
| Storybook | http://127.0.0.1:47312/ |
| 専用ローカルPostgreSQL | Docker koko-social-test-db、127.0.0.1:47324 |

通常Web/APIは共有mainのコードを使い、APIはクラウドDBへ接続する。ブラウザでの通常投稿・編集・削除は実データへ反映する。47520/47522のF13テスト用Web/APIは停止済み。Dockerのkarno-db-1（47314）は旧スキーマなので最新検証に流用しない。ユーザーが使う通常サービスを勝手に止めない。

## Git・ファイル

- 共有リポジトリ：`C:/Users/kouta/12月ハッカソン/koko`。共有mainにはユーザーの未追跡`docs/frontend-tasks.md`がある。上書き・削除・無断コミットしない。
- 別worktree：`koko/.env.cloud-backup/auth-worktree`。今回の引継ぎ文書は`docs/antigravity-handover`で作成した。次の実装用に`feat/organization-administration`も作ったが、まだF14コードはない。
- node_modulesには共有元へのjunctionがある。worktreeやnode_modulesを再帰削除してリンク先を巻き込まない。
- F13のコミット：`ae4d66c`実装、`770e543`契約/公開手順、`e66552e`PR記録。mainへはsquashで`e89c0fa`として取り込まれた。
- 古い`fix/db-validate-feed-limits`の0011はF13へ取り込み済み。もう一度別migrationとして追加しない。

## 最新の未実装依頼（承認済み）

1. 共通の所属団体一覧から団体を作成し、招待コードを発行する。
2. 作成者は固定管理者。作成者だけが同団体の参加者を管理者に指定/解除できる。自分の管理者権限は解除不可。
3. 指定された管理者も招待コードを再発行できる。一般メンバーは不可。再発行後は旧コード無効。
4. コードは発行直後だけ表示。DBにはハッシュだけ保存し、平文コードをURL/ログ/文書/localStorageへ残さない。
5. 管理用一覧は名前・アイコン・権限の最小情報だけ。非公開自己紹介/タグと他団体情報は出さない。
6. 団体削除、所有者変更、他人の投稿の管理者削除、退会/追放等は今回含めない。
7. **既存団体の作成者も今すぐ設定したい**とユーザーが指示し、候補を読み取り確認して1組を明示承認済み。まだ設定していない。

既存団体/利用者の承認済みIDは、共有rootのGit対象外`.env.cloud-backup/organization-owner-assignment.json`に保存した。個人情報を文書やテストへ転記しない。新しいmigrationでowner列を追加した後、対象のactive所属と未設定の作成者を再確認してから、作成者とmembership.role=adminを同一トランザクションで設定する。**この1組を再確認で聞き直す必要はない。別の人・団体へ推測で割り当てない。**

## 次の作業順

1. 最新mainとworktreeの状態を確認し、実装用ブランチを最新へ合わせる。引継ぎ文書PRだけでF14完了としない。
2. F14を読んで、API/DB契約を既存コードと合わせる。新revisionは0012の後に0013等。organizations.created_byと既存member/adminロールを使う案がある。
3. 受入テストを先に/同時に追加し、作成とcreator所属・団体プロフィール・コードを原子的に保存する。
4. サーバー側で作成者/管理者を毎回検証。コード再発行・管理者指定/解除の同時操作も扱う。
5. 共通画面の作成フォーム・発行コードの表示/コピー・団体内管理画面を実装する。作成者だけに権限変更操作、指定管理者にはコード操作を表示する。
6. 専用ローカルDBと架空データでAPI/画面/権限・E2Eを確認。既存API299/Web73/E2E26の回帰を維持。
7. 利用開始までの依頼は継続中。PR/CI確認後にmainへ反映し、バックアップ→旧API停止→クラウド新migration→承認済み既存owner割当→新API/Web起動→ready/画面確認の順で行う。新機能の公開前にコードとスキーマをそろえる。
8. docs/gijiroku.md、status/API/database/backend/frontend/tests/decisions等を同じPRで更新する。

## テストと環境

- F13は`pnpm typecheck`、`pnpm test`（73件）、`pnpm build`（Plasmic/Storybook含む）、`pnpm test:api`（299件・skipなし）成功。GitHub CIも全件成功。
- PlaywrightはMULTI_ORG_E2E=1とTWO_USER_E2E=1、1ワーカーで全26件成功。2タブ分離・画面からの参加/初期編集・従来2ユーザー6件・認証導線・モバイルを含む。Authはローカル代役で実OAuthではない。
- 専用DB `koko_latest_test`は0012。`koko_f13_migration_test`もローカルで、0010→0012の非公開/投稿保持、単一所属downgrade/re-upgrade、複数所属時の巻戻し拒否を確認するため作成した。いずれも削除しない。
- TEST_DATABASE_URLには明示的に専用ローカルDBを指定し、REQUIRE_DB_TESTS=1。DBテストのURLチェックはSupabaseを拒否する。**クラウド実データへpytestを向けない。**
- Nodeの組み込みlocalStorageがVitestと衝突する場合はプロセス限定NODE_OPTIONS=--no-experimental-webstorage。
- 共有依存を使うworktreeでpnpmが自動再配置しようとしたら、プロセス限定`pnpm_config_verify_deps_before_run=false`で既存依存を使える。npm_configではなくpnpm_config。依存ディレクトリを削除しない。
- Pythonはrootのapps/api/.venvとworktreeのapps/api/.venvがある。素の`python`はWindows Storeへ向くことがあるので実体を使う。PowerShellからのuv --env-fileではパスを/区切りにする。
- PowerShellのhere-stringをnode/pythonへパイプすると日本語が`?`になる場合がある。日本語を含むスクリプトはUTF-8ファイルへ書いて実行する。

## 秘密設定とバックアップ（中身を出さない）

共有rootの`.env`にクラウドDB接続とSupabase公開設定、`.env.supabase-auth`に管理APIトークン/各社OAuth資格情報がある。これらはGit対象外。`.env.auth-verification`は確認用の団体/招待情報。公開キーと管理トークンを取り違えない。

F13公開記録は共有rootのGit対象外`.env.cloud-backup/`内：

- `cloud-before-f13-20261218T144939Z.dump`（publicアプリスキーマの移行前バックアップ、復元リスト検証済み）
- `f13-release-20261218T144939Z.json`（元テーブルの件数/ハッシュ、0012・RLS・TLS確認結果）
- `f13-release.py`（今回の手順。0010を前提にするため、現在のクラウドへそのまま再実行しない）
- `organization-owner-assignment.json`（承認済み1組、未適用）

次の移行でも新しいバックアップと保持照合を行う。owner割当のrole変更は承認済みの意図的変更として別に照合する。管理トークン・パスワード・実データ・バックアップをツール出力/Git/Issueへ載せない。DB削除は絶対禁止。

## GitHub Issueの扱い

#112〜#121はF13実装・ローカル検証済みを記載したままOPEN。今回main/クラウド反映が完了したため、次の整理で現在地の本文更新とクローズを検討する。**元の更新ルールとして、Issueの作成/本文更新/クローズは先に具体的な要約を提示してユーザー承認後に反映する。** F14の新規Issueはまだない。担当はFE/BEで区分し、個人へ勝手に割り当てない。実OAuthは#99、実認証の複数利用者は#100、公開デプロイは#101として別の残作業。
