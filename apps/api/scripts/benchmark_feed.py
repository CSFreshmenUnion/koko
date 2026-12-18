"""Measure feed, replies, related, community field, and like latency on a dedicated local DB (#97).

Usage (dedicated local test database ONLY; Supabase/remote hosts are rejected before connecting):
    DATABASE_URL=postgresql+psycopg://koko_test:koko_test@127.0.0.1:47324/koko_latest_test \
        uv run --frozen python scripts/benchmark_feed.py
"""

from datetime import datetime, timedelta, timezone
import json
import math
from os import environ
from pathlib import Path
import sys
import time
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import Connection, make_url, text

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.auth import get_authenticated_user_id  # noqa: E402
from app.db import create_db_engine, get_db_engine, is_local_db_host  # noqa: E402
from app.main import app  # noqa: E402
from app.posts import POST_SELECT  # noqa: E402

TOPICS = [
    ("Python入門", "Pythonで写真整理や自動化スクリプトを試しています。", ["Python", "自動化"]),
    ("TypeScript型設計", "ReactとTypeScriptで状態管理とUI設計を工夫しています。", ["TypeScript", "React", "Web"]),
    ("画像処理とAI", "生成AIや埋め込みを使わずに写真分類する方法を検証中です。", ["AI", "写真", "Python"]),
    ("ローカル開発環境", "PostgreSQLとDockerでテスト環境とSQL実行計画を整えています。", ["PostgreSQL", "Docker"]),
    ("技術書読書会", "週末に情報工学と設計パターンの本を読み進めています。", ["設計", "学習"]),
]


def _require_local_database_url() -> str:
    raw = environ.get("DATABASE_URL", "").strip()
    if not raw:
        raise SystemExit("DATABASE_URL must be set to a dedicated local test database.")
    url = make_url(raw)
    host = (url.host or "").strip().lower()
    if host.endswith(".supabase.co") or host.endswith(".supabase.com") or host in {"supabase.co", "supabase.com"}:
        raise SystemExit("Refusing to run benchmark against a Supabase database.")
    if not is_local_db_host(host):
        raise SystemExit("Refusing to run benchmark against a non-local database host.")
    return raw


def _percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil(len(ordered) * pct / 100.0) - 1))
    return round(ordered[idx], 2)


def _stats(samples_ms: list[float], row_count: int) -> dict[str, object]:
    return {
        "iterations": len(samples_ms),
        "result_count": row_count,
        "min_ms": round(min(samples_ms), 2),
        "p50_ms": _percentile(samples_ms, 50),
        "p95_ms": _percentile(samples_ms, 95),
        "p99_ms": _percentile(samples_ms, 99),
        "max_ms": round(max(samples_ms), 2),
    }


def _seed_fictional_org(connection: Connection, num_users: int, num_roots: int, num_replies: int):
    org_id = uuid4()
    connection.execute(
        text("INSERT INTO organizations (id, name, invite_code_hash) VALUES (:id, :name, :hash)"),
        {"id": org_id, "name": "性能計測ベンチマーク団体", "hash": str(org_id)},
    )

    user_ids: list[UUID] = [uuid4() for _ in range(num_users)]
    for i, uid in enumerate(user_ids):
        connection.execute(
            text("INSERT INTO users (id, display_name, profile_completed) VALUES (:id, :name, true)"),
            {"id": uid, "name": f"計測メンバー{i:03d}"},
        )
        connection.execute(
            text("INSERT INTO memberships (organization_id, user_id, role, status) VALUES (:org, :user, 'member', 'active')"),
            {"org": org_id, "user": uid},
        )
        for tag_name in TOPICS[i % len(TOPICS)][2]:
            connection.execute(
                text("INSERT INTO tags (name) VALUES (:name) ON CONFLICT DO NOTHING"),
                {"name": tag_name},
            )
            tag_id = connection.execute(
                text("SELECT id FROM tags WHERE lower(name) = lower(:name)"),
                {"name": tag_name},
            ).scalar_one()
            connection.execute(
                text(
                    "INSERT INTO user_tags (organization_id, user_id, tag_id, kind, visibility) "
                    "VALUES (:org, :user, :tag_id, 'skill', 'org') ON CONFLICT DO NOTHING"
                ),
                {"org": org_id, "user": uid, "tag_id": tag_id},
            )

    now = datetime.now(timezone.utc)
    root_ids: list[UUID] = []
    for i in range(num_roots):
        title, body, tags = TOPICS[i % len(TOPICS)]
        post_id = connection.execute(
            text("""
                INSERT INTO feed_posts (organization_id, author_id, title, body, created_at)
                VALUES (:org, :author, :title, :body, :created_at) RETURNING id
            """),
            {
                "org": org_id,
                "author": user_ids[i % num_users],
                "title": f"{title} #{i}",
                "body": f"{body}（件目 {i}）",
                "created_at": now - timedelta(minutes=num_roots - i),
            },
        ).scalar_one()
        root_ids.append(post_id)
        for tag in tags[:3]:
            connection.execute(
                text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:post, :tag)"),
                {"post": post_id, "tag": tag},
            )
        # Seed initial like from a neighbor so count aggregates stay realistic.
        connection.execute(
            text("INSERT INTO feed_post_likes (post_id, user_id) VALUES (:post, :user) ON CONFLICT DO NOTHING"),
            {"post": post_id, "user": user_ids[(i + 1) % num_users]},
        )

    for r in range(num_replies):
        root_id = root_ids[r % num_roots]
        connection.execute(
            text("""
                INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id, created_at)
                VALUES (:org, :author, :body, :parent, :root, :created_at)
            """),
            {
                "org": org_id,
                "author": user_ids[(r + 3) % num_users],
                "body": f"関連する知見の返信 #{r}",
                "parent": root_id,
                "root": root_id,
                "created_at": now - timedelta(seconds=num_replies - r),
            },
        )

    return org_id, user_ids, root_ids


def _explain(connection: Connection, label: str, sql: str, params: dict[str, object]) -> dict[str, object]:
    plan_lines = connection.execute(text("EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) " + sql), params).scalars().all()
    exec_line = next((line for line in plan_lines if "Execution Time:" in line), "")
    plan_time_line = next((line for line in plan_lines if "Planning Time:" in line), "")
    scans = [line.strip() for line in plan_lines if "Scan on" in line]
    return {
        "query": label,
        "planning_time": plan_time_line.strip(),
        "execution_time": exec_line.strip(),
        "scans": scans[:6],
    }


def main() -> None:
    _require_local_database_url()
    engine = create_db_engine()
    org_id: UUID | None = None
    user_ids: list[UUID] = []

    try:
        with engine.begin() as connection:
            org_id, user_ids, root_ids = _seed_fictional_org(connection, num_users=100, num_roots=300, num_replies=300)

        viewer_id = user_ids[0]
        target_root = root_ids[10]
        app.dependency_overrides[get_authenticated_user_id] = lambda: viewer_id
        app.dependency_overrides[get_db_engine] = lambda: engine

        benchmarks: dict[str, dict[str, object]] = {}
        with TestClient(app) as client:
            endpoints = [
                ("feed_page_1", "GET", f"/api/v1/orgs/{org_id}/posts?limit=20", lambda p: len(p["items"])),
                ("replies_page_1", "GET", f"/api/v1/orgs/{org_id}/posts/{target_root}/replies?limit=20", lambda p: len(p["items"])),
                ("related_posts", "GET", f"/api/v1/orgs/{org_id}/posts/{target_root}/related", lambda p: len(p)),
                ("community_field", "GET", f"/api/v1/orgs/{org_id}/posts/field?limit=60", lambda p: len(p["clusters"]) + len(p["isolated"])),
                ("put_like", "PUT", f"/api/v1/orgs/{org_id}/posts/{target_root}/like", lambda _p: 1),
            ]
            for name, method, path, counter in endpoints:
                for _ in range(2):
                    warm = client.request(method, path)
                    assert warm.status_code == 200, f"{name} warmup failed: {warm.status_code}"
                durations: list[float] = []
                last_count = 0
                for _ in range(20):
                    t0 = time.perf_counter()
                    res = client.request(method, path)
                    elapsed_ms = (time.perf_counter() - t0) * 1000.0
                    assert res.status_code == 200, f"{name} failed: {res.status_code}"
                    durations.append(elapsed_ms)
                    last_count = counter(res.json())
                benchmarks[name] = _stats(durations, last_count)

        with engine.connect() as connection:
            pg_version = connection.execute(text("SHOW server_version")).scalar_one()
            explain_feed = _explain(
                connection,
                "feed_page_1",
                POST_SELECT + " AND p.root_post_id IS NULL AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id DESC LIMIT :limit",
                {"org": org_id, "viewer": viewer_id, "limit": 21},
            )
            explain_replies = _explain(
                connection,
                "replies_page_1",
                POST_SELECT + " AND p.root_post_id = :root ORDER BY p.created_at ASC, p.id ASC LIMIT :limit",
                {"org": org_id, "viewer": viewer_id, "root": target_root, "limit": 21},
            )

        report = {
            "postgres_version": pg_version,
            "volume": {"users": 100, "root_posts": 300, "replies": 300},
            "endpoints": benchmarks,
            "explain": [explain_feed, explain_replies],
        }
        print(json.dumps(report, ensure_ascii=False, indent=2))
    finally:
        app.dependency_overrides.clear()
        try:
            with engine.begin() as connection:
                if org_id is not None:
                    connection.execute(text("DELETE FROM organizations WHERE id = :id"), {"id": org_id})
                if user_ids:
                    connection.execute(text("DELETE FROM users WHERE id = ANY(:ids)"), {"ids": user_ids})
                if org_id is not None:
                    leftover = connection.execute(
                        text("SELECT count(*) FROM feed_posts WHERE organization_id = :org"), {"org": org_id}
                    ).scalar_one()
                    assert leftover == 0
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
