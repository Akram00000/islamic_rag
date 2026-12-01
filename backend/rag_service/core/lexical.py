"""In-memory BM25 over a Qdrant collection, for hybrid (lexical + dense) retrieval.

Dense embeddings capture meaning but blur exact wording, which matters for quotations
("إنما الأعمال بالنيات"). BM25 over normalised, lightly stemmed Arabic recovers those.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict

from ..utils.arabic import normalize_arabic

_PREFIXES = ("وبال", "وال", "بال", "فال", "كال", "لل", "ال", "و", "ف", "ب", "ل")


def tokenize(text: str) -> list[str]:
    out = []
    for tok in normalize_arabic(text).split():
        for p in _PREFIXES:  # strip one proclitic so "والصلاه", "بالصلاه" and "الصلاه" meet
            if tok.startswith(p) and len(tok) - len(p) >= 3:
                tok = tok[len(p):]
                break
        out.append(tok)
    return out


# Question words and particles that say nothing about the topic (normalised, after proclitic stripping).
STOPWORDS = set(tokenize(
    "ما ماذا من هل كيف متى اين لماذا كم اي في على عن الى الي او ثم قد لا لم لن ان انه انها هذا هذه ذلك تلك "
    "الذي التي الذين كان كانت هو هي هم حكم يجوز يقول قال الاسلام الشرع شرعا فضل")) | {
    "what", "does", "do", "is", "are", "the", "a", "an", "of", "in", "on", "about", "say", "says", "islam", "how",
    "to", "and", "or", "for", "with", "ruling", "allowed", "can", "i", "me", "my", "it"}


def content_terms(text: str) -> set[str]:
    return {t for t in tokenize(text) if t not in STOPWORDS and len(t) > 1}


class BM25Index:
    def __init__(self, docs: dict, k1: float = 1.4, b: float = 0.75):
        """docs: point id -> text."""
        self.k1, self.b = k1, b
        self.postings: dict[str, list[tuple]] = defaultdict(list)
        self.length: dict = {}
        for pid, text in docs.items():
            tf = Counter(tokenize(text))
            self.length[pid] = sum(tf.values())
            for term, n in tf.items():
                self.postings[term].append((pid, n))
        self.n = max(1, len(self.length))
        self.avg = sum(self.length.values()) / self.n

    def search(self, query: str, limit: int = 30) -> list[tuple]:
        scores: dict = defaultdict(float)
        for term in set(tokenize(query)):
            plist = self.postings.get(term)
            if not plist:
                continue
            idf = math.log(1 + (self.n - len(plist) + 0.5) / (len(plist) + 0.5))
            for pid, tf in plist:
                norm = tf + self.k1 * (1 - self.b + self.b * self.length[pid] / self.avg)
                scores[pid] += idf * tf * (self.k1 + 1) / norm
        return sorted(scores.items(), key=lambda kv: kv[1], reverse=True)[:limit]


def load_index(client, collection: str) -> BM25Index:
    docs, offset = {}, None
    while True:
        points, offset = client.scroll(collection, limit=2000, offset=offset, with_payload=["content"])
        docs.update({p.id: p.payload.get("content", "") for p in points})
        if offset is None:
            break
    return BM25Index(docs)
