# AI・開発者向け作業ルール

このプロジェクトは SDD（仕様駆動開発）で進める。

## 作業前に読む順番

1. `docs/README.md`(進め方と文書の一覧)
2. 担当機能の `docs/features/Fxx-*.md`
3. 関連する `docs/api.md` / `database.md` / `backend.md` / `frontend.md`
4. `docs/decisions/decided.md`(決定事項)と `open-questions.md`(未決事項)

## 守ること

- 仕様にない機能を実装しない。必要なら先に仕様の変更を提案する。
- 「未決」の事項を勝手に決めて実装しない。担当者に確認する。
- 実装と仕様がずれる場合は、同じPRで仕様も直す。
- 受入条件をテストにしてから、または同時に実装する。
- 担当外の機能やファイルを変更しない。
- 秘密情報をコミットしない。実ユーザーの情報を使わず、架空データを使う。
- `plasmic/` は外部から取り込んだコードなので、明示の指示がない限り変更しない。

## 完了前の確認

```sh
pnpm typecheck
pnpm test
pnpm build
```

API は `pnpm test:api` も実行する。
