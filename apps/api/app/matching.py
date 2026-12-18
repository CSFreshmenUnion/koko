"""Local, zero-external-AI relevance scoring and community clustering for posts."""

from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from math import log
import re
from typing import Sequence
from unicodedata import normalize
from uuid import UUID

RELATED_THRESHOLD = 20
CLUSTER_THRESHOLD = 35
MAX_CLUSTER_SIZE = 8
MIN_MERGE_AVG_SCORE = 22.0

STOPWORDS = frozenset({
    "投稿", "相談", "質問", "今日", "昨日", "明日", "最近", "テスト", "メモ", "お願い",
    "します", "しました", "教えて", "ください", "みんな", "こちら", "自分", "相手",
    "感じ", "少し", "ちょっと", "とても", "まだ", "もう", "です", "ます", "ました",
    "ない", "ある", "いる", "する", "できる", "こと", "もの", "ため", "よう",
    "これ", "それ", "あれ", "ここ", "そこ", "よろしく", "ありがとう", "一緒に", "方法",
    "知りたい", "作りたい", "作ってみた", "やってみた",
    "test", "post", "hello", "the", "and", "for", "with", "this", "that", "from",
})

TOPIC_GROUPS: dict[str, frozenset[str]] = {
    "競プロ・アルゴリズム": frozenset({
        "競プロ", "atcoder", "アルゴリズム", "bfs", "dfs", "dp", "動的計画法",
        "経路探索", "最短経路", "探索", "グラフ", "icpc", "計算量", "データ構造", "ダイクストラ",
    }),
    "フロントエンド・UI": frozenset({
        "フロントエンド", "react", "typescript", "javascript", "vite", "css", "html",
        "ui", "ux", "デザイン", "アイコン", "レイアウト", "配色", "画面", "アニメーション",
        "tailwind", "mantine", "figma", "storybook",
    }),
    "バックエンド・インフラ": frozenset({
        "バックエンド", "fastapi", "api", "sql", "postgresql", "postgres", "db",
        "データベース", "supabase", "docker", "compose", "認証", "oauth", "クラウド",
        "デプロイ", "サーバー", "python", "go", "rust", "node",
    }),
    "ゲーム制作": frozenset({
        "ゲーム", "ゲーム制作", "unity", "godot", "unreal", "シェーダー", "3d",
        "blender", "ドット絵", "敵", "移動", "物理", "文化祭", "文化祭ゲーム",
    }),
    "AI・データ分析": frozenset({
        "ai", "機械学習", "深層学習", "llm", "データ分析", "データ", "pytorch",
        "tensorflow", "kaggle", "自然言語", "画像認識", "プロンプト", "モデル",
    }),
    "写真・カメラ": frozenset({
        "写真", "カメラ", "フィルムカメラ", "撮影", "散歩", "星空", "地図",
    }),
    "イラスト・映像・音楽": frozenset({
        "イラスト", "動画", "動画編集", "音楽", "dtm", "作曲", "映画",
    }),
    "勉強会・イベント": frozenset({
        "lt", "発表", "スライド", "勉強会", "もくもく会", "ハッカソン", "jphacks",
        "チーム開発", "共同開発", "環境構築", "開発環境", "git", "github",
    }),
}

_ASCII_TERM_RE = re.compile(r"[a-z0-9][a-z0-9+#._-]{1,29}")
_KATAKANA_RE = re.compile(r"[ァ-ヶー]{2,20}")
_KANJI_RE = re.compile(r"[一-龥々]{2,12}")
_BIGRAM_RUN_RE = re.compile(r"[一-龥々ァ-ヶ]{2,}")


@dataclass(frozen=True)
class PostSignal:
    id: UUID
    author_id: UUID
    title: str | None
    body: str
    tags: list[str]
    created_at: datetime
    author_tags: frozenset[str] = frozenset()
    activity_count: int = 0


@dataclass(frozen=True)
class MatchScore:
    score: int
    common_tags: list[str]
    cross_matched_tags: list[str]
    matched_keywords: list[str]
    shared_topics: list[str]
    summary: str


@dataclass(frozen=True)
class PreparedSignal:
    signal: PostSignal
    normalized_text: str
    title_terms: set[str]
    body_terms: set[str]
    all_terms: set[str]
    bigrams: set[str]
    topics: set[str]
    tag_map: dict[str, str]


def normalize_text(value: str | None) -> str:
    return normalize("NFKC", value or "").strip().lower()


def extract_terms(value: str | None) -> set[str]:
    normalized = normalize_text(value)
    if not normalized:
        return set()
    terms: set[str] = set()
    for token in _ASCII_TERM_RE.findall(normalized):
        if not token.isdigit() and token not in STOPWORDS:
            terms.add(token)
    for token in _KATAKANA_RE.findall(normalized):
        if token not in STOPWORDS:
            terms.add(token)
    for token in _KANJI_RE.findall(normalized):
        if token not in STOPWORDS:
            terms.add(token)
        if len(token) >= 4:
            for index in range(len(token) - 1):
                piece = token[index : index + 2]
                if piece not in STOPWORDS:
                    terms.add(piece)
    return terms


def extract_bigrams(value: str | None) -> set[str]:
    normalized = normalize_text(value)
    bigrams: set[str] = set()
    for run in _BIGRAM_RUN_RE.findall(normalized):
        if run in STOPWORDS:
            continue
        for index in range(len(run) - 1):
            gram = run[index : index + 2]
            if gram not in STOPWORDS:
                bigrams.add(gram)
    return bigrams


def detect_topics(terms: set[str], normalized_text: str, tag_keys: set[str]) -> set[str]:
    topics: set[str] = set()
    for topic, vocab in TOPIC_GROUPS.items():
        for keyword in vocab:
            if keyword in terms or keyword in tag_keys:
                topics.add(topic)
                break
            if len(keyword) >= 2 and any(ord(ch) > 127 for ch in keyword) and keyword in normalized_text:
                topics.add(topic)
                break
    return topics


def prepare_signal(signal: PostSignal) -> PreparedSignal:
    title_text = normalize_text(signal.title)
    body_text = normalize_text(signal.body)
    combined = f"{title_text} {body_text}".strip()
    title_terms = extract_terms(signal.title)
    body_terms = extract_terms(signal.body)
    tag_map: dict[str, str] = {}
    tag_terms: set[str] = set()
    for tag in signal.tags:
        key = normalize_text(tag)
        if key:
            tag_map.setdefault(key, tag)
            tag_terms.add(key)
            tag_terms.update(extract_terms(tag))
    all_terms = title_terms | body_terms
    bigrams = extract_bigrams(combined)
    topics = detect_topics(all_terms | tag_terms, combined, set(tag_map))
    return PreparedSignal(
        signal=signal,
        normalized_text=combined,
        title_terms=title_terms,
        body_terms=body_terms,
        all_terms=all_terms,
        bigrams=bigrams,
        topics=topics,
        tag_map=tag_map,
    )


def compute_idf(prepared: Sequence[PreparedSignal]) -> dict[str, float]:
    total = len(prepared)
    if total == 0:
        return {}
    doc_freq: dict[str, int] = {}
    for item in prepared:
        for term in item.all_terms | set(item.tag_map):
            doc_freq[term] = doc_freq.get(term, 0) + 1
    return {term: log((total + 1) / (df + 1)) + 1.0 for term, df in doc_freq.items()}


def _contains_tag(text: str, terms: set[str], tag_key: str) -> bool:
    if len(tag_key) < 2:
        return False
    if tag_key in terms:
        return True
    if any(ord(ch) > 127 for ch in tag_key):
        return tag_key in text
    return bool(re.search(rf"(?<![a-z0-9]){re.escape(tag_key)}(?![a-z0-9])", text))


def score_pair(
    source: PreparedSignal,
    candidate: PreparedSignal,
    idf: dict[str, float] | None = None,
) -> MatchScore:
    idf = idf or {}
    common_keys = sorted(set(source.tag_map) & set(candidate.tag_map))
    common_tags = [source.tag_map[key] for key in common_keys]
    common_key_set = set(common_keys)

    if len(common_tags) >= 3:
        tag_points = 58
    elif len(common_tags) == 2:
        tag_points = 50
    elif len(common_tags) == 1:
        tag_points = 38
    else:
        tag_points = 0

    cross_keys: list[str] = []
    cross_labels: list[str] = []
    for key, label in source.tag_map.items():
        if key not in common_key_set and _contains_tag(candidate.normalized_text, candidate.all_terms, key):
            cross_keys.append(key)
            cross_labels.append(label)
    for key, label in candidate.tag_map.items():
        if key not in common_key_set and key not in cross_keys and _contains_tag(source.normalized_text, source.all_terms, key):
            cross_keys.append(key)
            cross_labels.append(label)

    cross_points = 30 if len(cross_labels) >= 2 else 22 if len(cross_labels) == 1 else 0

    excluded_terms = common_key_set | set(cross_keys)
    shared_terms = (source.all_terms & candidate.all_terms) - excluded_terms
    weighted_sum = 0.0
    term_weights: list[tuple[float, str]] = []
    for term in shared_terms:
        weight = idf.get(term, 1.2)
        if term in source.title_terms or term in candidate.title_terms:
            weight *= 1.5
        weighted_sum += weight
        term_weights.append((weight, term))
    term_weights.sort(key=lambda item: (-item[0], item[1]))
    matched_keywords = [term for _, term in term_weights[:3]]

    keyword_points = min(26, round(weighted_sum * 10))
    if source.bigrams and candidate.bigrams:
        common_bigrams = source.bigrams & candidate.bigrams
        if len(common_bigrams) >= 2:
            dice = (2 * len(common_bigrams)) / (len(source.bigrams) + len(candidate.bigrams))
            if dice >= 0.20:
                keyword_points = min(28, keyword_points + min(6, round(dice * 12)))

    shared_topics = sorted(source.topics & candidate.topics)
    topic_points = 0
    if not common_tags:
        topic_points = 24 if len(shared_topics) >= 2 else 18 if len(shared_topics) == 1 else 0

    content_score = tag_points + cross_points + keyword_points + topic_points
    if content_score <= 0:
        return MatchScore(
            score=0,
            common_tags=[],
            cross_matched_tags=[],
            matched_keywords=[],
            shared_topics=[],
            summary="",
        )

    author_overlap = len(source.signal.author_tags & candidate.signal.author_tags)
    author_points = min(8, author_overlap * 4)

    age_days = abs((source.signal.created_at - candidate.signal.created_at).total_seconds()) / 86400
    recency_points = 5 if age_days <= 7 else 2 if age_days <= 30 else 0

    total = min(100, content_score + author_points + recency_points)

    if common_tags:
        summary = "共通のタグ：" + "、".join(common_tags)
    elif cross_labels:
        summary = "本文に話題あり：" + "、".join(cross_labels[:2])
    elif matched_keywords:
        summary = "共通のキーワード：" + "、".join(matched_keywords[:3])
    elif shared_topics:
        summary = "近いテーマ：" + "、".join(shared_topics[:2])
    else:
        summary = ""

    return MatchScore(
        score=total,
        common_tags=common_tags,
        cross_matched_tags=cross_labels[:3],
        matched_keywords=matched_keywords,
        shared_topics=shared_topics,
        summary=summary,
    )


@dataclass(frozen=True)
class EdgeResult:
    source_id: UUID
    target_id: UUID
    match: MatchScore


@dataclass(frozen=True)
class ClusterResult:
    id: str
    label: str
    primary_tag: str | None
    tags: list[str]
    keywords: list[str]
    post_ids: list[UUID]
    member_count: int
    activity_count: int
    edges: list[EdgeResult]


@dataclass(frozen=True)
class FieldClusters:
    clusters: list[ClusterResult]
    isolated_ids: list[UUID]
    bridge_edges: list[EdgeResult]


def _pick_cluster_label(
    members: Sequence[PreparedSignal],
    edges: Sequence[EdgeResult],
) -> tuple[str, str | None, list[str], list[str]]:
    tag_counts: dict[str, int] = {}
    tag_display: dict[str, str] = {}
    for member in members:
        for key, display in member.tag_map.items():
            tag_counts[key] = tag_counts.get(key, 0) + 1
            tag_display.setdefault(key, display)

    ranked_tags = sorted(tag_counts.items(), key=lambda item: (-item[1], item[0]))
    top_tags = [tag_display[key] for key, _ in ranked_tags[:3]]
    primary_tag = top_tags[0] if top_tags else None

    topic_counts: dict[str, int] = {}
    keyword_counts: dict[str, int] = {}
    for edge in edges:
        for topic in edge.match.shared_topics:
            topic_counts[topic] = topic_counts.get(topic, 0) + 1
        for kw in edge.match.matched_keywords:
            keyword_counts[kw] = keyword_counts.get(kw, 0) + 1
    if not topic_counts:
        for member in members:
            for topic in member.topics:
                topic_counts[topic] = topic_counts.get(topic, 0) + 1

    ranked_topics = [name for name, _ in sorted(topic_counts.items(), key=lambda item: (-item[1], item[0]))]
    ranked_keywords = [name for name, _ in sorted(keyword_counts.items(), key=lambda item: (-item[1], item[0]))]
    highlights = list(dict.fromkeys([*ranked_keywords, *ranked_topics]))[:4]

    if len(top_tags) >= 2 and ranked_tags[1][1] >= 2:
        label = f"#{top_tags[0]} × #{top_tags[1]}"
    elif top_tags:
        label = f"#{top_tags[0]}"
    elif ranked_topics:
        label = ranked_topics[0]
    elif ranked_keywords:
        label = "・".join(ranked_keywords[:2]) + " の集まり"
    else:
        label = "話題の集まり"
    return label, primary_tag, top_tags, highlights


def build_clusters(signals: Sequence[PostSignal]) -> FieldClusters:
    if not signals:
        return FieldClusters(clusters=[], isolated_ids=[], bridge_edges=[])

    prepared = sorted((prepare_signal(item) for item in signals), key=lambda item: item.signal.id)
    idf = compute_idf(prepared)
    by_id = {item.signal.id: item for item in prepared}

    pair_scores: dict[tuple[UUID, UUID], MatchScore] = {}
    candidate_edges: list[EdgeResult] = []
    for index, left in enumerate(prepared):
        for right in prepared[index + 1 :]:
            match = score_pair(left, right, idf)
            a, b = sorted((left.signal.id, right.signal.id))
            pair_scores[(a, b)] = match
            if match.score >= RELATED_THRESHOLD:
                candidate_edges.append(EdgeResult(source_id=left.signal.id, target_id=right.signal.id, match=match))

    strong_edges = [edge for edge in candidate_edges if edge.match.score >= CLUSTER_THRESHOLD]
    strong_edges.sort(
        key=lambda edge: (
            -edge.match.score,
            -max(by_id[edge.source_id].signal.created_at, by_id[edge.target_id].signal.created_at).timestamp(),
            tuple(sorted((str(edge.source_id), str(edge.target_id)))),
        )
    )

    groups: dict[UUID, list[UUID]] = {item.signal.id: [item.signal.id] for item in prepared}
    owner: dict[UUID, UUID] = {item.signal.id: item.signal.id for item in prepared}

    for edge in strong_edges:
        root_a = owner[edge.source_id]
        root_b = owner[edge.target_id]
        if root_a == root_b:
            continue
        group_a = groups[root_a]
        group_b = groups[root_b]
        if len(group_a) + len(group_b) > MAX_CLUSTER_SIZE:
            continue
        cross_scores = [
            pair_scores[tuple(sorted((id_a, id_b)))].score
            for id_a in group_a
            for id_b in group_b
        ]
        if sum(cross_scores) / len(cross_scores) < MIN_MERGE_AVG_SCORE:
            continue
        merged = group_a + group_b
        groups[root_a] = merged
        del groups[root_b]
        for member_id in group_b:
            owner[member_id] = root_a

    clusters: list[ClusterResult] = []
    isolated: list[PreparedSignal] = []

    for member_ids in groups.values():
        if len(member_ids) < 2:
            isolated.append(by_id[member_ids[0]])
            continue
        member_set = set(member_ids)
        members = sorted(
            (by_id[mid] for mid in member_ids),
            key=lambda item: (-item.signal.created_at.timestamp(), str(item.signal.id)),
        )
        internal_edges = [
            edge for edge in candidate_edges if edge.source_id in member_set and edge.target_id in member_set
        ]
        internal_edges.sort(key=lambda edge: (-edge.match.score, str(edge.source_id), str(edge.target_id)))
        label, primary_tag, tags, keywords = _pick_cluster_label(members, internal_edges)
        sorted_ids = sorted(str(mid) for mid in member_ids)
        cluster_id = "cluster-" + sha256("|".join(sorted_ids).encode("utf-8")).hexdigest()[:12]
        member_count = len({item.signal.author_id for item in members})
        activity_count = sum(item.signal.activity_count for item in members)
        clusters.append(
            ClusterResult(
                id=cluster_id,
                label=label,
                primary_tag=primary_tag,
                tags=tags,
                keywords=keywords,
                post_ids=[item.signal.id for item in members],
                member_count=member_count,
                activity_count=activity_count,
                edges=internal_edges,
            )
        )

    clusters.sort(
        key=lambda cluster: (
            cluster.member_count >= 2,
            cluster.member_count,
            len(cluster.post_ids),
            cluster.activity_count,
            max(by_id[pid].signal.created_at for pid in cluster.post_ids).timestamp(),
            cluster.id,
        ),
        reverse=True,
    )
    isolated.sort(key=lambda item: (-item.signal.created_at.timestamp(), str(item.signal.id)))
    bridge_edges = [
        edge for edge in candidate_edges if owner[edge.source_id] != owner[edge.target_id]
    ]
    bridge_edges.sort(key=lambda edge: (-edge.match.score, str(edge.source_id), str(edge.target_id)))
    return FieldClusters(
        clusters=clusters,
        isolated_ids=[item.signal.id for item in isolated],
        bridge_edges=bridge_edges[:12],
    )
