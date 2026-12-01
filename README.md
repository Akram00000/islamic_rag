# Islamic Jurisprudence RAG

Arabic retrieval-augmented question answering over linked Islamic sources. Ask in Arabic or English and the system retrieves the hadiths, Qur'an verses and commentary that bear on the question, follows the links between them, and answers with clickable citations. When the evidence is weak it abstains instead of guessing.

It runs end-to-end on a laptop: the vector index is stored on disk (no database server), the default corpus is public domain, and no API key is needed. Plug in an LLM provider to switch from extractive answers to generated, citation-checked ones.

The portfolio case study is [here](https://portfolio-main-akram00000s-projects.vercel.app/work/islamic-rag).

## Quick start

Python 3.10+ and Node 18+.

```sh
cd backend
python -m pip install -r requirements.txt
python build_corpus.py          # downloads the corpus and builds the index, a few minutes on CPU
cd ../frontend
npm install
npm run build                   # the backend serves this build
cd ../backend
python app.py
```

Open http://localhost:8333. For a quick look, `python build_corpus.py --limit 300` builds a small sample in under a minute.

For frontend development, run `npm run dev` in `frontend/` (Vite proxies `/api` to the backend on port 8333).

Or with Docker (the index is built on first start; mount a volume on `/app/backend/data` to keep it):

```sh
docker build -t islamic-rag .
docker run -p 8333:8333 -v islamic-rag-data:/app/backend/data islamic-rag
```

## What you can do

- **Chat:** ask a question, watch the status stream (analysing, retrieving, answering), and open any cited source in a side panel. Answers can be edited and sent to the review queue.
- **Search:** run a query and filter the results by source type (Qur'an, hadith, tafsir, fatwa, book), or browse a random sample of the knowledge base.
- **Scholar review:** approved answers are embedded and stored in their own collection, so the knowledge base grows from reviewed material.
- **Translation and word analysis:** these use the LLM. Without one they say how to turn them on.
- **Voice questions:** these use a local Whisper model when `faster-whisper` is installed.

## How it works

1. **Arabic normalisation:** queries and passages are stripped of diacritics and tatweel, and alef, ya and ta marbuta forms are unified, so spelling variants match.
2. **Matn-aware indexing:** a hadith begins with its chain of narrators (isnad). The index embeds the matn, the saying itself, so the names do not dominate similarity. The full text is still what users see.
   - Short verses are embedded together with the opening of their tafsir, so they carry their meaning.
3. **Hybrid search:** a multilingual E5 embedding ranking is fused with BM25 by reciprocal-rank fusion. The BM25 side uses normalised, proclitic-stripped Arabic.
   - Dense retrieval handles paraphrases and English questions.
   - BM25 catches exact wording, such as quoting the first words of a hadith.
4. **Linked retrieval:** fatwas are searched first when the corpus has them. Their hadith and book references are followed with pattern extraction, falling back to semantic search. On a corpus without fatwas, hadiths become the primary evidence.
   - Verses are retrieved directly, and also through the links stored at index time from each hadith to the verses it quotes. Those links come from shared word 5-grams specific to one verse.
   - Every verse brings its tafsir.
5. **Grounding:**
   - *Retrieval-only mode:* quotes the strongest passages with citations. A passage only counts as evidence if it shares most of the question's content words or is very close semantically; otherwise the system abstains.
   - *With an LLM:* answers are generated from the retrieved sources only. Citations that point to sources that were not retrieved are removed, and Qur'an and hadith references are checked against the source text.
6. **Optional re-ranking:** a cross-encoder can reorder the candidates before answering.

## Corpus

`build_corpus.py` downloads and indexes about 29,000 passages:

| Collection | Content | Source |
| --- | --- | --- |
| `quran` | 6,236 verses (simple Arabic script) | [quran-api](https://github.com/fawazahmed0/quran-api), text from tanzil.net |
| `tafsir` | Tafsir al-Jalalayn, one entry per verse | quran-api, text from tanzil.net |
| `hadiths` | Sahih al-Bukhari, Sahih Muslim, Muwatta Malik, al-Nawawi's Forty | [hadith-api](https://github.com/fawazahmed0/hadith-api) |

Both APIs are released into the public domain (Unlicense). The Qur'an and tafsir texts are used verbatim, with attribution to tanzil.net as its terms ask.

The pipeline also ingests fatwa collections and fiqh books (`rag_service/data_ingestion`). They are not bundled: modern fatwa archives are copyrighted.

## Configuration

Settings live in `backend/rag_service/.env`; see `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `RAG_DEFAULT_PROVIDER` | `none` | `gemini`, `openai`, `huggingface` or `lmstudio` turns on generation and translation |
| `RAG__EMBEDDING__MODEL_NAME` | `intfloat/multilingual-e5-small` | any sentence-transformers model; rebuild the index after changing it (the server always uses the model the index was built with) |
| `RAG__QDRANT__PATH` / `RAG__QDRANT__HOST` | on-disk store in `backend/data/qdrant` | point at a Qdrant server instead |
| `RAG__RETRIEVAL__RERANK_MODEL` | none | cross-encoder re-ranker |
| `RAG_MIN_TERM_COVERAGE` / `RAG_MIN_EVIDENCE_SCORE` | `0.5` / `0.88` | a passage counts as evidence if it contains this share of the question's content words, or reaches this similarity |

## Tests

```sh
cd backend
python -m pytest tests
```

The tests build a 150-hadith sample index and cover the main flows:
- A hadith question finds the hadith.
- A verse question returns the verse and its tafsir.
- A hadith that quotes the Qur'an brings the verse it quotes.
- An unrelated question gets an abstention.
- The answer stream, random sampling, the reviewed-answer store and the frontend route work.
- The LLM-only endpoints report that they are off.

## Scope

This is a research and teaching tool, not a source of religious rulings. It quotes and links texts; it does not issue fatwas. Questions of practice belong with a qualified scholar.

## Tech stack

Python · FastAPI · Qdrant · SentenceTransformers · cross-encoders · Server-Sent Events · React · TypeScript · Tailwind · optional Gemini / OpenAI-compatible LLMs · faster-whisper
