"""Insert fictional demo data (docs/seed-data.md). Development only."""
import hashlib

from sqlalchemy import text

from app.db import engine

INVITE_CODE = "DEMO-2026"
MEMBERS = [
    ("あおい", ["React", "デザイン"], ["料理"], ["写真"]),
    ("はると", ["Python"], ["React"], ["ゲーム"]),
    ("ゆい", ["イラスト"], ["Python"], ["映画"]),
    ("そうた", ["動画編集"], ["デザイン"], ["音楽"]),
    ("りん", ["料理"], ["動画編集"], ["写真"]),
    ("みなと", [], ["React"], ["ゲーム"]),
]
ACCEPTED = [("あおい", "ゆい"), ("はると", "そうた"), ("ゆい", "りん")]
PENDING = [("そうた", "あおい")]


def invite_hash(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode()).hexdigest()


def run() -> None:
    with engine.begin() as db:
        if db.execute(text("select count(*) from organizations")).scalar():
            print("seed: already present, skipped")
            return
        org = db.execute(
            text("insert into organizations (name, description, invite_code_hash) values (:n, :d, :h) returning id"),
            {"n": "サンプル研究会", "d": "ものづくりと勉強会のサークル（架空）", "h": invite_hash(INVITE_CODE)},
        ).scalar()
        ids: dict[str, object] = {}
        for i, (name, skills, learning, hobbies) in enumerate(MEMBERS):
            uid = db.execute(
                text("insert into users (google_sub, display_name, profile_completed) values (:s, :n, true) returning id"),
                {"s": f"seed-{i}", "n": name},
            ).scalar()
            ids[name] = uid
            db.execute(text("insert into memberships (organization_id, user_id) values (:o, :u)"), {"o": org, "u": uid})
            for kind, tags in (("skill", skills), ("learning", learning), ("hobby", hobbies)):
                for tag in tags:
                    tid = db.execute(
                        text("insert into tags (name) values (:t) on conflict (name) do update set name = excluded.name returning id"),
                        {"t": tag},
                    ).scalar()
                    db.execute(
                        text("insert into user_tags (organization_id, user_id, tag_id, kind) values (:o, :u, :t, :k)"),
                        {"o": org, "u": uid, "t": tid, "k": kind},
                    )
        for status, pairs in (("accepted", ACCEPTED), ("pending", PENDING)):
            for a, b in pairs:
                db.execute(
                    text("insert into connections (organization_id, requester_id, recipient_id, status) values (:o, :a, :b, :s)"),
                    {"o": org, "a": ids[a], "b": ids[b], "s": status},
                )
        for title, desc, cap, status, creator in (
            ("React 相談会", "React で詰まっていることを持ち寄って話します", 4, "open", "あおい"),
            ("写真を見せ合う会", "最近撮った写真を1枚ずつ紹介します", 4, "completed", "りん"),
        ):
            aid = db.execute(
                text("insert into activities (organization_id, creator_id, title, description, capacity, duration_minutes, status) "
                     "values (:o, :c, :t, :d, :cap, 10, :s) returning id"),
                {"o": org, "c": ids[creator], "t": title, "d": desc, "cap": cap, "s": status},
            ).scalar()
            db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', now())"),
                       {"a": aid, "u": ids[creator]})
            if status == "completed":
                db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', now())"),
                           {"a": aid, "u": ids["あおい"]})
                for author, body in (("りん", "海で撮った夕焼け"), ("あおい", "部室の猫"), ("りん", "また集まりたい")):
                    db.execute(text("insert into activity_posts (activity_id, author_id, kind, content) values (:a, :u, 'result', :c)"),
                               {"a": aid, "u": ids[author], "c": body})
    print("seed: done")


if __name__ == "__main__":
    run()
