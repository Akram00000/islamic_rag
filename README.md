# Islamic Jurisprudence RAG

Arabic retrieval-augmented question answering over linked fatwa, hadith and book sources, with reranking and an automatic grounding check.

## Demo

Step through retrieval and grounding outcomes using fictional identifiers. The demo does not generate rulings.

[Open the case study and interactive demo](https://portfolio-main-akram00000s-projects.vercel.app/work/islamic-rag)

## Key concepts

- **Linked retrieval:** fatwas reference hadiths and books, and retrieval follows those links in a Qdrant vector database.
- **Reranking:** a cross-encoder reorders candidates before generation.
- **Grounding verification:** an LLM-as-judge checks every claim against the retrieved sources and abstains when evidence is weak.
- **Arabic NLP:** query language detection, metadata filtering by school of law, and a review workflow for extending the knowledge base.

## Tech stack

Python · FastAPI · Qdrant · SentenceTransformers · cross-encoders · Gemini · React · Server-Sent Events
