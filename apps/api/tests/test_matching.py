"""Unit tests for local post relevance scoring and community clustering (no DB/AI)."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.matching import (
    CLUSTER_THRESHOLD,
    RELATED_THRESHOLD,
    PostSignal,
    build_clusters,
    compute_idf,
    prepare_signal,
    score_pair,
)

NOW = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)


def make_signal(
    *,
    title: str | None = None,
    body: str = "本文",
    tags: list[str] | None = None,
    author_id=None,
    hours_ago: int = 0,
    author_tags: frozenset[str] = frozenset(),
    activity_count: int = 0,
) -> PostSignal:
    return PostSignal(
        id=uuid4(),
        author_id=author_id or uuid4(),
        title=title,
        body=body,
        tags=tags or [],
        created_at=NOW - timedelta(hours=hours_ago),
        author_tags=author_tags,
        activity_count=activity_count,
    )


def test_common_tags_and_cross_tag_body_matching():
    a = make_signal(title="写真の整理", body="Pythonで一括リネームした", tags=["写真"])
    b = make_signal(title="自動化メモ", body="Pythonスクリプトを作った", tags=["Python", "写真"])
    c = make_signal(title="撮影散歩", body="川沿いの写真を撮りました", tags=[])
    prepared = [prepare_signal(x) for x in (a, b, c)]
    idf = compute_idf(prepared)

    ab = score_pair(prepared[0], prepared[1], idf)
    assert ab.common_tags == ["写真"]
    assert "Python" in ab.cross_matched_tags
    assert ab.score >= CLUSTER_THRESHOLD
    assert ab.summary.startswith("共通のタグ：")

    ac = score_pair(prepared[0], prepared[2], idf)
    assert ac.common_tags == []
    assert "写真" in ac.cross_matched_tags
    assert ac.score >= RELATED_THRESHOLD
    assert "話題" in ac.summary


def test_untagged_topic_and_keyword_matching_without_external_ai():
    game = make_signal(
        title="文化祭ゲームの敵AI",
        body="迷路で敵が最短経路を移動するアルゴリズムを組みたい",
        tags=[],
    )
    atcoder = make_signal(
        title="AtCoderでBFSを練習",
        body="幅優先探索で最短経路を求める実装をした",
        tags=["AtCoder"],
    )
    cooking = make_signal(
        title="カレー作り",
        body="スパイスを調合して煮込んだ",
        tags=["料理"],
    )
    prepared = [prepare_signal(x) for x in (game, atcoder, cooking)]
    idf = compute_idf(prepared)

    match = score_pair(prepared[0], prepared[1], idf)
    assert match.score >= CLUSTER_THRESHOLD
    assert "競プロ・アルゴリズム" in match.shared_topics
    assert "最短経路" in match.matched_keywords

    unrelated = score_pair(prepared[0], prepare_signal(cooking), idf)
    assert unrelated.score == 0
    assert unrelated.summary == ""


def test_stopwords_do_not_create_false_matches():
    a = make_signal(body="今日の投稿です。よろしくお願いします。", tags=[])
    b = make_signal(body="今日の相談を投稿しました。教えてください。", tags=[])
    pa, pb = prepare_signal(a), prepare_signal(b)
    match = score_pair(pa, pb, compute_idf([pa, pb]))
    assert match.score == 0


def test_build_clusters_groups_similar_posts_and_prioritizes_multi_member_communities():
    alice, bob, carol, dave = (uuid4() for _ in range(4))
    # Single-author 2-post cluster
    solo_1 = make_signal(author_id=alice, title="React入門", body="Reactの基本を学んだ", tags=["React"], activity_count=1)
    solo_2 = make_signal(author_id=alice, title="Reactフック", body="ReactのuseEffectを整理", tags=["React"], activity_count=1)
    # Multi-author 3-post cluster
    p1 = make_signal(author_id=bob, title="夜の散歩", body="フィルムカメラで写真を撮った", tags=["写真"])
    p2 = make_signal(author_id=carol, title="レンズ相談", body="おすすめのカメラを教えて", tags=["写真"])
    p3 = make_signal(author_id=dave, title="現像した", body="フィルム写真の現像が完了", tags=["写真"])
    # Isolated post
    iso = make_signal(author_id=dave, title="カレー研究", body="スパイスを調合", tags=["料理"])

    result = build_clusters([solo_1, solo_2, p1, p2, p3, iso])
    assert len(result.clusters) == 2
    assert result.clusters[0].label == "#写真"
    assert result.clusters[0].member_count == 3
    assert len(result.clusters[0].post_ids) == 3
    assert result.clusters[1].label == "#React"
    assert result.clusters[1].member_count == 1
    assert result.isolated_ids == [iso.id]
