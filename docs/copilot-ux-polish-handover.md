# Copilot UX polish 引継ぎ

更新：2026-12-19

Antigravityが追加機能・文書更新をまとめて最終統合するための、フロントエンド作業の引継ぎ。今回の作業範囲はUI/UXの仕上げとデモ台本の更新のみで、新しい機能開発は含まない。

## 作業状態

- 作業ブランチ：`feat/copilot-ux-polish`
- 変更はローカル作業ツリーにあり、未コミット・未push・PR未作成。
- `main`への直接コミットやIssueの本文変更・クローズはしていない。
- 別worktreeから変更を取り込む場合は、ユーザーと調整し、対象ファイルと差分を確認してから行う。未コミット差分の受け渡しができる前提にしない。

## 今回の変更

| ファイル | 内容 |
| --- | --- |
| `apps/web/src/pages/CommunityField.tsx` | コミュニティ取得失敗時も通常の投稿一覧を表示し、再試行できるようにした。 |
| `apps/web/src/pages/Community.test.tsx` | 失敗時のフォールバック、再試行、Tab/Enter操作を確認するテストを追加。 |
| `apps/web/src/pages/OrganizationAdmin.tsx` | 団体管理情報の初回取得失敗に再試行導線を追加。作成フォームの必須項目と文字数カウンターを読み上げ可能にした。 |
| `apps/web/src/pages/OrganizationAdmin.test.tsx` | 初回ロード失敗後の再試行・キーボード操作と、フォームの必須/説明関連付けを確認するテストを追加。 |
| `apps/web/src/pages/Account.test.tsx` | プロフィール取得失敗後のキーボード再試行を確認するテストを追加。 |
| `e2e/home.spec.ts` | `/preview/home`からプロフィール編集へ移動し、タグ追加後も375px幅で横はみ出しがないことを確認するE2Eを追加。 |
| `docs/demo.md` | F13/F14の現状、未確認事項、安全なデモ準備、5分進行と失敗時の代替を反映。 |

## 検証結果

- `NODE_OPTIONS=--no-experimental-webstorage pnpm test`：13ファイル、79テスト成功。
- `pnpm --filter @karno/web build`：型チェック・本番ビルド成功。
- `PLAYWRIGHT_BASE_URL=http://127.0.0.1:47319 pnpm exec playwright test e2e/home.spec.ts`：10件成功。
- Playwright用の一時Webサーバーは47319で起動して検証後に停止済み。既存の47310/47311には接続・操作していない。
- `git diff --check` 成功。

## 未確認の受入項目

- Google・Discord・GitHub・Slackの実ブラウザOAuthログイン。
- 実認証での複数ユーザー通し確認。
- インターネット公開デプロイ。

これらはフロントのローカルテストでは代替できない。Issue #57/#99/#100/#106/#127はこの作業で変更・クローズしていないため、統合時に最新状態と受入条件を確認する。未確認の認証・デプロイを完了扱いにしない。

## 統合時の注意

1. `feat/copilot-ux-polish`の差分を確認し、Antigravity側の追加機能・文書変更とファイル単位で統合する。重複編集は片方を上書きせず、両方の意図を反映する。
2. 統合後に関連テストとビルドを再実行する。クラウドDBへpytestを向けない。
3. 既存の [Antigravity向け引継ぎ](antigravity-handover.md) には「F14未実装」とする過去の記述がある。F14の実装・反映状況と矛盾するため、最終文書をまとめる際にPR #125/#126と現在の状態を照合し、古い記述をそのまま引き継がない。
4. `docs/gijiroku.md`の番号062はAntigravity用。記録が必要ならPRマージ後、または063以降を使用する。
5. 未追跡の `docs/frontend-tasks.md` はユーザー所有の作業ファイルとして保持する。上書き・削除・ステージングしない。

## 触れない保護対象

ユーザーの並行作業を保護するため、以下は変更・削除・停止・秘密値の出力をしない。

- `.env.cloud-backup/`、`.env*`
- `apps/api/app/db.py`
- `apps/api/tests/test_db.py`
- `apps/api/tests/test_auth_resilience.py`
- `apps/api/scripts/benchmark_feed.py`
- `docs/benchmarks.md`
- 稼働中ローカルサービス47310/47311、クラウドDB
- Issueの無断クローズ、および `docs/frontend-tasks.md`
