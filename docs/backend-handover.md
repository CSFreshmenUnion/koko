# バックエンド引継ぎ

更新: 2026-12-18。まず [status.md](status.md)、[api.md](api.md)、[database.md](database.md)、[F11](features/F11-shared-feed.md)、[F12](features/F12-account-social-management.md) を読む。

## 現在の場所

- main: PR #33/#37/#40の基本API、0001〜0009、PR #41のホーム/新規投稿画面。
- ローカル `feat/backend-social-management` / 9ebd4f1: F12の一覧・フォロー・本人編集/削除、0010、223 APIテスト。未push・未PR・未マージ。
- この文書整理用 `docs/pr41-next-steps` はmain基点。F12コードを取り込まない。

## 次の作業

1. F12コード差分をレビューし、別の実装PRでmainへ反映する。
2. 対象DBとバックアップを確認し、コードと同じAlembic headを適用する。API起動だけではマイグレーションされない。
3. FEの返信/関連・アカウント・いいね一覧・フォロー・編集削除を接続。isDeletedの印、所有者ID、更新後の件数/一覧再取得を扱う。
4. 実Supabaseログインと同団体2人＋別団体1人で [統合確認](mvp-verification.md) を行う。

## 確認済みと未確認

main側のWeb10件/E2E3件、F12側の専用PostgreSQLでAPI223件（skipなし）、0010の巻戻し/再適用、型チェック・全体ビルドは確認済み。実Supabase・デプロイ・画面とF12の結合は未確認。

ローカル検証用DBはkoko-social-test-db（127.0.0.1:47324）で、既存の開発DBやSupabaseと分離している。通常開発URLは [dev-environment.md](dev-environment.md)。テストDBに実データを入れない。

## 注意点

- RLSがあるためAPI用DB接続は所有ロール/BYPASSRLSが必要。
- SUPABASE_LOCAL_EMAIL_AUTHは開発用だけ。検証/本番はfalse/未設定。
- 全体ビルドのapi-extractor不足はPR #40で修正済み。Windowsはpnpmのscript-shellにGit Bashが必要。依存リンクの不整合時はnode_modulesを退避して再インストールした記録がある。
- F12の削除は内容を消して会話を残す。旧FKのCASCADEを根拠に会話全体を削除しない。
- main向けJSONとF12向けJSONは [samples/README.md](samples/README.md) で区別する。
- IssueはAPI実装だけで閉じず、main反映と該当受入条件を確認する。
