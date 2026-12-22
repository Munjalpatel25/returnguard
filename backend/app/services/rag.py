import math
import re
from collections import Counter
from rank_bm25 import BM25Okapi
from app.schemas import PolicyCitation


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def _char_ngrams(text: str, n: int = 3) -> Counter:
    cleaned = re.sub(r"\s+", " ", text.lower().strip())
    if len(cleaned) < n:
        return Counter([cleaned])
    return Counter(cleaned[i : i + n] for i in range(len(cleaned) - n + 1))


def _cosine_sim(a: Counter, b: Counter) -> float:
    if not a or not b:
        return 0.0
    common = set(a.keys()) & set(b.keys())
    dot = sum(a[k] * b[k] for k in common)
    norm_a = math.sqrt(sum(v * v for v in a.values()))
    norm_b = math.sqrt(sum(v * v for v in b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def hybrid_retrieve_policies(
    query: str,
    chunks: list[dict],
    top_k: int = 3,
    rrf_k: int = 60,
) -> list[PolicyCitation]:
    """
    Combines BM25 lexical ranking + character/token dense-style cosine similarity
    via Reciprocal Rank Fusion (RRF).
    """
    if not chunks:
        return []

    corpus_tokens = [_tokenize(f"{c['section_title']} {c['content']}") for c in chunks]
    bm25 = BM25Okapi(corpus_tokens)
    q_tokens = _tokenize(query)
    bm25_scores = bm25.get_scores(q_tokens)

    bm25_order = sorted(range(len(chunks)), key=lambda i: bm25_scores[i], reverse=True)
    bm25_ranks = {idx: rank + 1 for rank, idx in enumerate(bm25_order)}

    q_vec = _char_ngrams(query, 3) + Counter(q_tokens)
    vec_scores = []
    for i, c in enumerate(chunks):
        doc_vec = _char_ngrams(f"{c['section_title']} {c['content']}", 3) + Counter(corpus_tokens[i])
        vec_scores.append(_cosine_sim(q_vec, doc_vec))

    vec_order = sorted(range(len(chunks)), key=lambda i: vec_scores[i], reverse=True)
    vec_ranks = {idx: rank + 1 for rank, idx in enumerate(vec_order)}

    fused = []
    for i, c in enumerate(chunks):
        r_bm25 = bm25_ranks[i]
        r_vec = vec_ranks[i]
        rrf = (1.0 / (rrf_k + r_bm25)) + (1.0 / (rrf_k + r_vec))
        fused.append(
            PolicyCitation(
                chunk_id=c["chunk_id"],
                section_title=c["section_title"],
                content=c["content"],
                rrf_score=round(rrf, 4),
                bm25_rank=r_bm25,
                vector_rank=r_vec,
            )
        )

    fused.sort(key=lambda x: x.rrf_score, reverse=True)
    return fused[:top_k]
