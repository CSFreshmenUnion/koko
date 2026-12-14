# バックエンド仕様書

状態: 草案。技術の決定は [decisions/decided.md](decisions/decided.md)。

## 技術構成

FastAPI / Pydantic v2 / SQLAlchemy 2 / Alembic / PostgreSQL / pytest / uv。`apps/api` は土台（`/api/health`, `/api`）のみ実装済み。下は今後の構成。

```text
apps/api/
  app/
    main.py        アプリ生成・ルーター登録・エラー処理
    config.py      環境変数
    deps.py        DB接続・認証ユーザー・所属団体
    routers/       入力検証と応答
    services/      業務ルール・状態遷移
    models/        SQLAlchemy
    schemas/       Pydantic
  migrations/      Alembic
  tests/
```

## 利用者の選択（D2）

認証なし。[F01](features/F01-auth.md) のとおり、一覧から選ぶか名前を入れるとセッション Cookie（`HttpOnly`, `SameSite=Lax`, 7日）を発行する。更新系リクエストは `Origin` を確認する。画面と API は同一オリジンにする。

## 認可

- 認証と所属確認は `deps.py` の共通処理で行う
- すべてのクエリを所属団体で絞る。他団体のIDは 404
- 非公開情報は API から返さない

## 環境変数

| 名前 | 用途 |
| --- | --- |
| `DATABASE_URL` | DB接続 |
| `APP_ORIGIN` | Origin 確認 |
| `AI_API_KEY` | AI（選定後） |

値はコミットせず、`.env.example` に名前だけ置く。

## 制限・エラー・ログ（提案）

- レート制限: 利用者の選択 10回/分、AI提案 5回/分
- AI のタイムアウト 10秒。失敗時はルールベースの候補を返す
- セッショントークン、プロフィール本文はログに出さない
- バッチ・非同期ジョブは使わない
