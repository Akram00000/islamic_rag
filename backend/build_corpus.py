"""Download a public-domain Arabic corpus and index it into a local Qdrant store.

    python build_corpus.py                 # full corpus (~23k passages, a few minutes on CPU)
    python build_corpus.py --limit 300     # small sample, for tests and quick demos

Sources (both released into the public domain under the Unlicense):
  * Qur'an (simple Arabic script) and Tafsir al-Jalalayn  — github.com/fawazahmed0/quran-api (text from tanzil.net)
  * Sahih al-Bukhari, Sahih Muslim, Muwatta Malik, al-Nawawi's Forty — github.com/fawazahmed0/hadith-api

Collections written:
  quran    one point per verse
  tafsir   one point per verse commentary, linked 1:1 to its verse
  hadiths  one point per hadith; the embedding uses the matn (the saying itself, without the chain of
           narrators) and each hadith stores links to the Qur'an verses it quotes
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

QURAN_CDN = "https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1"
HADITH_CDN = "https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1"

HADITH_BOOKS = {  # edition -> (Arabic name, id offset)
    "ara-bukhari": ("صحيح البخاري", 3_000_000),
    "ara-muslim": ("صحيح مسلم", 4_000_000),
    "ara-malik": ("موطأ مالك", 5_000_000),
    "ara-nawawi": ("الأربعون النووية", 6_000_000),
}
TAFSIR_OFFSET = 2_000_000
TAFSIR_AUTHOR = "جلال الدين المحلي وجلال الدين السيوطي"

from rag_service.utils.arabic import normalize_arabic as normalize  # noqa: E402


# Where the matn (the actual saying) usually begins, after the chain of narrators.
_MATN_MARKERS = [normalize(m) for m in (
    "قال رسول الله صلى الله عليه وسلم", "أن رسول الله صلى الله عليه وسلم", "عن النبي صلى الله عليه وسلم",
    "أن النبي صلى الله عليه وسلم", "سمعت رسول الله صلى الله عليه وسلم", "قال النبي صلى الله عليه وسلم",
    "رسول الله صلى الله عليه وسلم", "النبي صلى الله عليه وسلم",
)]


def matn_of(text_norm: str) -> str:
    """Best-effort split of a hadith into isnad and matn, so the embedding focuses on the content."""
    for marker in _MATN_MARKERS:
        i = text_norm.find(marker)
        if i >= 0:
            rest = text_norm[i:]
            if len(rest.split()) >= 6:
                return rest
    words = text_norm.split()
    return " ".join(words[len(words) // 3:]) if len(words) > 30 else text_norm


# ── download ────────────────────────────────────────────────────────────────

def fetch(url: str, cache: Path) -> dict:
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        print(f"  downloading {url.rsplit('/', 1)[-1]} …", flush=True)
        with urllib.request.urlopen(url, timeout=120) as r:
            cache.write_bytes(r.read())
    return json.loads(cache.read_text(encoding="utf-8"))


# ── records ─────────────────────────────────────────────────────────────────

def build_records(raw: Path, limit: int | None):
    info = fetch(f"{QURAN_CDN}/info.json", raw / "quran-info.json")
    surah_name = {c["chapter"]: c["arabicname"].replace("سُوْرَةُ", "").strip() for c in info["chapters"]}
    verses = fetch(f"{QURAN_CDN}/editions/ara-quransimple.min.json", raw / "ara-quransimple.json")["quran"]
    tafsir = fetch(f"{QURAN_CDN}/editions/ara-jalaladdinalmah.min.json", raw / "ara-jalaladdinalmah.json")["quran"]
    tafsir_by_ref = {(t["chapter"], t["verse"]): t["text"] for t in tafsir}

    quran, tafsirs = [], []
    for v in verses:
        ch, vs = v["chapter"], v["verse"]
        vid = ch * 1000 + vs
        ref = f"{ch}:{vs}"
        # Short verses carry little signal on their own; the start of the tafsir adds their meaning.
        gloss = normalize(tafsir_by_ref.get((ch, vs), ""))[:300]
        quran.append({"id": vid, "embed": normalize(v["text"]), "context": gloss, "payload": {
            "type": "quran", "title": f"سورة {surah_name[ch]} · الآية {vs}", "source": "القرآن الكريم",
            "ref": ref, "surah": ch, "ayah": vs, "content": v["text"], "tafsir_id": TAFSIR_OFFSET + vid}})
        if (ch, vs) in tafsir_by_ref:
            tafsirs.append({"id": TAFSIR_OFFSET + vid, "embed": normalize(tafsir_by_ref[(ch, vs)])[:1200], "payload": {
                "type": "tafsir", "title": f"تفسير الجلالين · {surah_name[ch]} {vs}", "source": "تفسير الجلالين",
                "author": TAFSIR_AUTHOR, "ref": ref, "verse_id": vid, "content": tafsir_by_ref[(ch, vs)]}})

    hadiths = []
    for edition, (name, offset) in HADITH_BOOKS.items():
        data = fetch(f"{HADITH_CDN}/editions/{edition}.min.json", raw / f"{edition}.json")
        sections = data["metadata"].get("sections", {})
        rows = [h for h in data["hadiths"] if (h.get("text") or "").strip()]
        for i, h in enumerate(rows[:limit] if limit else rows):
            norm = normalize(h["text"])
            book = str(h.get("reference", {}).get("book", ""))
            grades = [g.get("grade") for g in h.get("grades", []) if g.get("grade")]
            hadiths.append({"id": offset + i, "embed": matn_of(norm), "norm": norm, "payload": {
                "type": "hadith", "title": f"{name} · {h.get('hadithnumber')}", "source": name,
                "number": str(h.get("hadithnumber")), "chapter": sections.get(book, ""),
                "grade": grades[0] if grades else None, "content": h["text"].replace("‏", "").strip()}})

    return quran, tafsirs, hadiths


def link_quotations(quran: list[dict], hadiths: list[dict], n: int = 5) -> int:
    """Link each hadith to the verses it quotes, using shared word 5-grams that are specific to a verse."""
    gram_to_verses: dict[tuple, set] = defaultdict(set)
    for q in quran:
        w = q["embed"].split()
        for i in range(len(w) - n + 1):
            gram_to_verses[tuple(w[i:i + n])].add(q["id"])
    specific = {g: v for g, v in gram_to_verses.items() if len(v) <= 2}
    by_id = {q["id"]: q for q in quran}
    linked = 0
    for h in hadiths:
        w = h["norm"].split()
        hits = Counter()
        for i in range(len(w) - n + 1):
            for vid in specific.get(tuple(w[i:i + n]), ()):
                hits[vid] += 1
        refs = [vid for vid, c in hits.most_common(3)
                if c >= 2 or c >= max(1, len(by_id[vid]["embed"].split()) - n + 1)]
        if refs:
            h["payload"]["quran_ids"] = refs
            h["payload"]["quran_refs"] = [by_id[v]["payload"]["ref"] for v in refs]
            linked += 1
    return linked


# ── indexing ────────────────────────────────────────────────────────────────

def index(collections: dict[str, list[dict]], qdrant_path: Path, model_name: str, batch: int = 64) -> None:
    from qdrant_client import QdrantClient
    from qdrant_client.models import Distance, PointStruct, VectorParams
    from sentence_transformers import SentenceTransformer

    print(f"Loading embedding model {model_name}", flush=True)
    model = SentenceTransformer(model_name)
    dim = model.get_sentence_embedding_dimension()
    passage_prefix = "passage: " if "e5" in model_name.lower() else ""
    client = QdrantClient(path=str(qdrant_path))
    try:
        for name, records in collections.items():
            if client.collection_exists(name):
                client.delete_collection(name)
            client.create_collection(name, vectors_config=VectorParams(size=dim, distance=Distance.COSINE))
            t0 = time.time()
            for start in range(0, len(records), batch * 8):
                chunk = records[start:start + batch * 8]
                vectors = model.encode([passage_prefix + (r["embed"] + " " + r.get("context", "")).strip() for r in chunk],
                                       batch_size=batch, normalize_embeddings=True)
                client.upsert(name, points=[PointStruct(id=r["id"], vector=v.tolist(), payload=r["payload"])
                                            for r, v in zip(chunk, vectors)])
                done = start + len(chunk)
                print(f"\r  {name:8s} {done:6d}/{len(records)}  ({time.time() - t0:5.0f}s)", end="", flush=True)
            print(flush=True)
        manifest = {name: len(r) for name, r in collections.items()}
        manifest["embedding_model"] = model_name
        (qdrant_path / "corpus.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    finally:
        client.close()


def main() -> None:
    from rag_service.config.settings import settings

    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--limit", type=int, help="max hadiths per collection (and only the verses they need)")
    p.add_argument("--qdrant-path", type=Path, default=Path(settings.qdrant.path or ROOT / "data" / "qdrant"))
    p.add_argument("--raw-dir", type=Path, default=ROOT / "data" / "raw")
    p.add_argument("--model", default=settings.embedding.model_name)
    args = p.parse_args()

    print("Preparing corpus", flush=True)
    quran, tafsirs, hadiths = build_records(args.raw_dir, args.limit)
    n_linked = link_quotations(quran, hadiths)
    print(f"  {len(quran)} verses, {len(tafsirs)} tafsir entries, {len(hadiths)} hadiths "
          f"({n_linked} quote the Qur'an)", flush=True)
    if args.limit:  # small build: keep the verses the sampled hadiths quote plus a slice of the Qur'an
        keep = {v for h in hadiths for v in h["payload"].get("quran_ids", [])}
        keep |= {q["id"] for q in quran[: args.limit * 2]}
        quran = [q for q in quran if q["id"] in keep]
        tafsirs = [t for t in tafsirs if t["payload"]["verse_id"] in keep]
    args.qdrant_path.mkdir(parents=True, exist_ok=True)
    index({"quran": quran, "tafsir": tafsirs, "hadiths": hadiths}, args.qdrant_path, args.model)
    print(f"Done. Index written to {args.qdrant_path}")


if __name__ == "__main__":
    main()
