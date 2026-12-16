"""Idempotently add fictional demo content to an existing organization."""

import argparse
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid5

from sqlalchemy import Connection, text
from sqlalchemy.exc import SQLAlchemyError

from app.db import create_db_engine

NAMESPACE = UUID("fc89b71b-318b-5d2f-a5ea-8d7661b40d9c")
MEMBERS = ["あおい", "はると", "ゆい", "そうた", "りん", "みなと"]
PROFILE_TAGS = [("Python", "skill"), ("Web", "interest"), ("AI", "learning"), ("写真", "hobby")]
ACTIVITIES = [
    ("Python作業会", "写真整理の小さなツールを試します。", "open"),
    ("Webアイデア共有", "試作した画面と学びを共有します。", "completed"),
]
# Author index, body, tags, index of the post it replies to
POSTS = [
    (0, "Pythonで写真整理を自動化したい", ["Python", "写真", "AI"], None),
    (1, "画像の分類にAIを使った経験があります", ["AI", "Python"], None),
    (2, "Webアプリのデザインを試しています", ["Web", "デザイン"], None),
    (3, "Pythonの小さなツールを作りました", ["Python", "Web"], None),
    (4, "写真のバックアップ方法を相談したい", ["写真", "Web"], None),
    (5, "生成AIの使い方を勉強中です", ["AI", "学習"], None),
    (0, "まずは重複ファイルを見つけるとよさそう", ["Python", "写真"], 0),
    (1, "画像の特徴量を比べる方法もあります", ["AI", "Python"], 0),
    (2, "一覧をWebで見られると便利ですね", ["Web", "Python"], 6),
    (3, "最近触ったライブラリを共有します", ["Python", "学習"], None),
    (4, "週末に写真を整理しました", ["写真", "趣味"], None),
    (5, "WebからAIを呼ぶ設計を調べています", ["Web", "AI"], None),
]


def stable_id(organization_id: UUID, key: str) -> UUID:
    return uuid5(NAMESPACE, f"{organization_id}:{key}")


def seed(connection: Connection, organization_id: UUID) -> None:
    def insert(table: str, **values: object) -> None:
        columns, params = ", ".join(values), ", ".join(f":{name}" for name in values)
        connection.execute(
            text(f"INSERT INTO {table} ({columns}) VALUES ({params}) ON CONFLICT DO NOTHING"), values
        )

    found = connection.execute(
        text("SELECT 1 FROM organizations WHERE id = :id"), {"id": organization_id}
    ).scalar_one_or_none()
    if found is None:
        raise ValueError("指定された団体がありません。")
    now = datetime.now(timezone.utc)

    users = [stable_id(organization_id, f"user:{i}") for i in range(len(MEMBERS))]
    for user_id, name in zip(users, MEMBERS):
        insert("users", id=user_id, display_name=name, profile_completed=True)
        insert("memberships", organization_id=organization_id, user_id=user_id)

    for i, user_id in enumerate(users):
        for name, kind in PROFILE_TAGS[: 2 + i % 3]:
            insert("tags", name=name)
            tag_id = connection.execute(
                text("SELECT id FROM tags WHERE lower(name) = lower(:name)"), {"name": name}
            ).scalar_one()
            insert("user_tags", organization_id=organization_id, user_id=user_id, tag_id=tag_id, kind=kind)

    posts = [stable_id(organization_id, f"post:{i}") for i in range(len(POSTS))]
    roots: list[UUID] = []
    for i, (author, body, tags, parent) in enumerate(POSTS):
        roots.append(posts[i] if parent is None else roots[parent])
        insert(
            "feed_posts", id=posts[i], organization_id=organization_id, author_id=users[author], body=body,
            reply_to_id=None if parent is None else posts[parent], root_post_id=None if parent is None else roots[i],
            created_at=now - timedelta(hours=len(POSTS) - i),
        )
        for tag in tags:
            insert("feed_post_tags", post_id=posts[i], tag=tag)
        if i % 3 == 0:
            insert("feed_post_likes", post_id=posts[i], user_id=users[(author + 1) % len(users)])

    for i, (title, description, status) in enumerate(ACTIVITIES):
        activity_id = stable_id(organization_id, f"activity:{i}")
        insert(
            "activities", id=activity_id, organization_id=organization_id, creator_id=users[i], title=title,
            description=description, capacity=6, duration_minutes=10, status=status,
            started_at=None if status == "open" else now - timedelta(hours=1),
        )
        for user_id in users[:3]:
            insert(
                "activity_members", organization_id=organization_id, activity_id=activity_id, user_id=user_id,
                status="joined", joined_at=now - timedelta(hours=2),
            )
    insert(
        "activity_posts", id=stable_id(organization_id, "activity-post:result"), activity_id=activity_id,
        author_id=users[1], kind="result", content="Web画面の試作と改善点を共有しました。",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--organization", required=True, type=UUID, metavar="ID")
    parser.add_argument("--allow-remote", action="store_true", help="Allow a database that is not local.")
    args = parser.parse_args()
    try:
        engine = create_db_engine()
        try:
            if engine.url.host not in {"localhost", "127.0.0.1", "db"} and not args.allow_remote:
                raise ValueError("リモートのDBに投入するには --allow-remote が必要です。")
            with engine.begin() as connection:
                seed(connection, args.organization)
        finally:
            engine.dispose()
    except ValueError as error:
        raise SystemExit(str(error)) from None
    except SQLAlchemyError:
        raise SystemExit("デモデータを投入できませんでした。DB接続とマイグレーションを確認してください。") from None
    print("デモデータを投入しました。")


if __name__ == "__main__":
    main()
