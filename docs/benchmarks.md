# バックエンド性能・認証耐性・TLS 検証記録（#95・#97・#98）

計測日: 2026-12-19。本計測は専用ローカル環境と架空データで実施した参考記録であり、クラウド実データ DB には負荷・pytest・書き込みを行っていない。

## 1. 100人規模ローカル SQL 性能計測（#97）

- **実行スクリプト**: [benchmark_feed.py](../apps/api/scripts/benchmark_feed.py)（ローカル専用ホストガード付き、終了時に計測用団体・ユーザーを完全削除）
- **環境**: PostgreSQL `17.12 (Debian 17.12-1.pgdg13+1)`（ローカル Docker `koko-social-test-db` / `127.0.0.1:47324/koko_latest_test`）、Python 3.12、FastAPI `TestClient`、スキーマ `0013_organization_admin`
- **データ量**: 1団体・100人（各人に公開プロフィール＋3タグ）・元投稿 300件（タグ・いいね付き）・返信 300件
- **繰り返し回数**: ウォームアップ 2回後、各エンドポイント 20回計測

| エンドポイント / 操作 | 返却件数 | min (ms) | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `GET /orgs/{org}/posts?limit=20`（一覧） | 20 | 10.83 | 11.97 | 13.70 | 14.05 | 14.05 |
| `GET /orgs/{org}/posts/{id}/replies?limit=20`（返信） | 1 | 9.72 | 11.04 | 13.05 | 13.09 | 13.09 |
| `GET /orgs/{org}/posts/{id}/related`（関連候補） | 1 | 25.49 | 28.90 | 32.40 | 34.87 | 34.87 |
| `GET /orgs/{org}/posts/field?limit=60`（泡コミュニティ） | 8 | 51.63 | 56.29 | 89.60 | 123.59 | 123.59 |
| `PUT /orgs/{org}/posts/{id}/like`（いいね） | 1 | 10.14 | 11.53 | 12.56 | 12.89 | 12.89 |

### `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` 要約
- **一覧クエリ（`feed_page_1`）**: `Planning Time: 0.490 ms`、`Execution Time: 1.075 ms`（100人・300投稿規模では PostgreSQL オプティマイザが小規模テーブルに対し高速なインメモリ走査を選択し 1ms 強で完了）。
- **返信クエリ（`replies_page_1`）**: `Planning Time: 0.193 ms`、`Execution Time: 0.116 ms`。
- 現時点では p99 でも全エンドポイントが `125 ms` 未満であり、追加索引やクエリ変更なしでも 100人規模の目安（通常 API 1 秒以内）を十分に満たしている。性能目標の正式採用やクラウド環境特有のネットワーク往復遅延確認は別途判断とする。

## 2. Supabase 認証確認の並列遅延・障害耐性（#98）

- **テスト**: [test_auth_resilience.py](../apps/api/tests/test_auth_resilience.py)（モック `auth.urlopen` を使用し、プロダクションコード `auth.py` には推測キャッシュや JWT 迂回を追加せず現状契約を検証）
- **確認結果**:
  - **16並列・50ms 遅延時の正常トークン**: 全 16件が各ユーザー UUID で成功し、総所要時間は直列化せず 0.6s 未満（上流呼出回数 16/16）。
  - **16並列の失効/不正/匿名トークン（401/403/`is_anonymous=true`/`role=anon`）**: 全 16件が `AuthError(401)`（不正受理 0件、呼出回数 16/16）。
  - **14並列の障害（429/500/502/503/`TimeoutError`/`URLError`/不正JSON）**: 全 14件が `AuthError(503)` へ fail-closed（認証迂回 0件、自動再試行による負荷増幅なし＝呼出回数 14/14）。
  - **HTTP エラー契約**: FastAPI 応答で `401 UNAUTHENTICATED`・`503 AUTH_UNAVAILABLE` の共通 `ErrorResponse` 形式を維持。

## 3. リモート DB TLS 検証（#95）

- `apps/api/app/db.py` に `validate_remote_tls()`（`DB_REQUIRE_TLS_REMOTE=1` 時に `localhost`/`127.0.0.1`/`::1`/`db`/`host.docker.internal` 以外の接続先へ `sslmode=require`/`verify-ca`/`verify-full` を必須化、パスワード・ホスト名非出力）と `python -m app.db --check-tls` を追加（[test_db.py](../apps/api/tests/test_db.py) で禁止設定の拒否と非漏えいを検証）。
- クラウド Supabase DB に対し読み取り専用の `python -m app.db --check-schema --check-tls`（`DB_REQUIRE_TLS_REMOTE=1`）を実行し、`PostgreSQL readiness OK (remote TLS active).`（TLS 有効＋`0013` 一致）を確認済み。
