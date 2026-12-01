"""End-to-end tests on a small sample of the public-domain corpus, in retrieval-only mode.

Builds a sample index (150 hadiths per collection plus the verses they need) into a temporary
directory, so the first run downloads the source files (~25 MB, cached in backend/data/raw).
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def client(tmp_path_factory):
    store = tmp_path_factory.mktemp("qdrant")
    subprocess.run([sys.executable, str(BACKEND / "build_corpus.py"), "--limit", "150", "--qdrant-path", str(store)],
                   check=True, cwd=BACKEND, env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    os.environ["RAG__QDRANT__PATH"] = str(store)
    os.environ["RAG_DEFAULT_PROVIDER"] = "none"
    from fastapi.testclient import TestClient
    import app as backend
    with TestClient(backend.app) as c:  # the app's shutdown hook closes the store
        yield c


def ask(client, query):
    r = client.post("/api/query", json={"query": query})
    assert r.status_code == 200, r.text
    return r.json()


def test_health_reports_corpus_and_mode(client):
    h = client.get("/api/health").json()
    assert h["mode"] == "retrieval-only" and not h["llm_available"]
    assert 400 <= h["corpus"]["hadiths"] <= 600  # up to 150 from each collection (al-Nawawi's has ~42)
    assert h["corpus"]["quran"] >= 300 and h["corpus"]["tafsir"] == h["corpus"]["quran"]


def test_hadith_question_finds_the_hadith_and_cites_it(client):
    res = ask(client, "إنما الأعمال بالنيات")
    top = [s for s in res["sources"] if s["type"] == "hadith"][:3]
    assert any(s["title"] in ("صحيح البخاري · 1", "الأربعون النووية · 1") for s in top), top
    assert 'class="source-link"' in res["answer"] and res["disclaimer"]


def test_verse_question_returns_the_verse_and_its_tafsir(client):
    res = ask(client, "كتب عليكم الصيام كما كتب على الذين من قبلكم")
    verses = [s for s in res["sources"] if s["type"] == "quran"]
    assert verses and verses[0]["reference"] == "2:183"
    tafsir = [s for s in res["sources"] if s["type"] == "tafsir"]
    assert any(t["reference"] == "2:183" and t["linked_from"] for t in tafsir)


def test_hadith_links_to_the_verses_it_quotes(client):
    import app as backend
    store = backend.rag_state.fatwa_retriever._qdrant_client
    points, _ = store.scroll("hadiths", limit=1000, with_payload=True)
    quoting = next(p for p in points if p.payload.get("quran_ids"))
    # Asking with the hadith's text surfaces the quoted verse (directly or through the link)...
    res = ask(client, quoting.payload["content"])
    assert any(s["reference"] in quoting.payload["quran_refs"] for s in res["sources"] if s["type"] == "quran")
    # ...and the link alone is enough: with an unrelated query, the verse still arrives via the hadith.
    from rag_service.core.retriever import RetrievalResult
    hadith = RetrievalResult(id=str(quoting.id), content=quoting.payload["content"], score=0.9, metadata=quoting.payload)
    verses, tafsir = backend.rag_state.linked_retriever._retrieve_quran_and_tafsir("zzzz", [hadith], top_k=3)
    linked = [v for v in verses if v.metadata.get("linked_from") == quoting.payload["title"]]
    assert linked and linked[0].metadata["ref"] in quoting.payload["quran_refs"]
    assert any(t.metadata["verse_id"] == int(linked[0].id) for t in tafsir)


def test_weak_evidence_abstains(client):
    res = ask(client, "zzzz qqqq xxxx")
    assert "No verified answer" in res["answer"] or "لم يُعثر" in res["answer"]


def test_stream_sends_sources_tokens_and_done(client):
    with client.stream("POST", "/api/query/stream", json={"query": "فضل العلم"}) as r:
        events = [json.loads(line[6:]) for line in r.iter_lines() if line.startswith("data: ")]
    kinds = [e["type"] for e in events]
    assert "sources" in kinds and "token" in kinds and kinds[-1] == "done"


def test_random_sources_mix_collections(client):
    res = client.get("/api/sources/random?limit=12").json()
    assert res["total"] == 12 and len({s["type"] for s in res["sources"]}) >= 2


def test_llm_only_features_explain_they_are_off(client):
    assert client.post("/api/translate", json={"text": "الصلاة"}).status_code == 503
    assert client.post("/api/word-analysis", json={"term": "الصلاة"}).status_code == 503


def test_reviewed_answer_is_stored(client):
    r = client.post("/api/approved", json={"question": "ما فضل العلم؟", "answer": "نص مراجع", "reviewer": "test"})
    assert r.status_code == 200 and r.json()["collection"] == "approved_answers"


def test_frontend_is_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "<html" in r.text.lower()


def test_matn_display_skips_the_chain_of_narrators():
    import app as backend
    text = "حَدَّثَنَا الْحُمَيْدِيُّ، قَالَ حَدَّثَنَا سُفْيَانُ، عَنْ عُمَرَ، قَالَ سَمِعْتُ رَسُولَ اللَّهِ صلى الله عليه وسلم يَقُولُ " \
           "\"إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى\""
    shown = backend._matn_display(text)
    assert shown.startswith("سَمِعْتُ") and "حَدَّثَنَا" not in shown and "بِالنِّيَّاتِ" in shown
