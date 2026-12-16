# 決定事項（2026-12-13）

`spec.md` と食い違う場合は、この決定を優先する。

担当者が仮に決めた値はここに含めず、[未決事項](open-questions.md) の「担当者の暫定採用」に置く。

| # | 決定 | 影響 |
| --- | --- | --- |
| D1 | API は FastAPI（Python） | Hono・Hono RPC・Drizzle は使わない。OpenAPI を契約にする。`apps/api` は作り直し済み（土台のみ） |
| D2 | Google ログイン + 招待コードで団体に参加 | Google の OAuth クライアント ID が必要 |
| D3 | 12/18 までに F01〜F09 を全部作る（AI・ゲーム・通知を含む） | F10 は対象外。日程は厳しいので下の順で守る |

## 間に合わない場合に削る順（提案）

2026-12-16時点の実装では、D2のGoogleログインにSupabase Authを使い、データはSupabase PostgreSQLを利用する方針。開発時にローカルPostgreSQLでも検証する。主要な開発フローは [F11 共有フィールド](../features/F11-shared-feed.md) を参照。D3の初期機能一覧と今回の提出範囲との調整は未決で、個別機能の採否はチームで確認する。

1. ミニゲーム3つ目（共同制作バトン）
2. ミニゲーム2つ目（伝言ゲーム）
3. F09 通知
4. F07 の AI 呼び出し（ルールベースの候補だけ残す）

12/17 の朝に削るかどうかを判断する。

## D1 に伴う構成（提案・要確認）

- Python 3.12、FastAPI、Pydantic v2、SQLAlchemy 2、Alembic、pytest、パッケージ管理は uv
- フロントの型は FastAPI の OpenAPI から `openapi-typescript` で生成する
- ローカルは Docker Compose に PostgreSQL を追加し、API はポート 47311
- デプロイ先は未決。コンテナを動かせるサービスを想定する
