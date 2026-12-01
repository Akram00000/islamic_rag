"""
Islamic RAG Web Application - FastAPI Backend

Run with: python app.py
Then open: http://localhost:8000
"""

import sys
import json
import asyncio
import random
import uuid
import re
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Any
from dataclasses import dataclass, asdict

from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from loguru import logger
import uvicorn

# Add parent to path for imports
sys.path.insert(0, str(Path(__file__).parent))

from rag_service.core.retriever import Retriever
from rag_service.core.linked_retrieval import LinkedRetriever
from rag_service.core.context_manager import ContextManager, ContextConfig
from rag_service.citation.citation_generator import CitationGenerator
from rag_service.providers.factory import get_provider
from rag_service.providers.base import Message
from rag_service.core.generator import Generator, GenerationConfig
from rag_service.utils.preprocessing import detect_language
from rag_service.translation.query_translator import translate_query_to_arabic
from rag_service.utils.scholarly_prompts import QURAN_REFERENCE_PATTERN, HADITH_REFERENCE_PATTERN
from rag_service.utils.citation_verifier import extract_valid_source_ids
from rag_service.utils.arabic import normalize_arabic
from rag_service.config.settings import settings


# ============================================================
# API Models
# ============================================================

class QueryRequest(BaseModel):
    """Request model for RAG queries."""
    query: str
    madhab: Optional[str] = None
    top_k: int = 5
    history: Optional[List[dict]] = None  # Chat history for context
    strict: bool = False  # Deprecated: strict citation mode removed


class ChatMessage(BaseModel):
    """A single message in chat history."""
    role: str  # 'user' or 'assistant'
    content: str


class TranslateRequest(BaseModel):
    """Request model for translation."""
    text: str
    sources: Optional[List[dict]] = None  # Source metadata for smart translation


class TranslateResponse(BaseModel):
    """Response model for translation."""
    original_text: str
    translated_text: str
    provider: Optional[str] = None
    cached: bool = False


class WordAnalysisRequest(BaseModel):
    """Request model for word sense analysis."""
    term: str
    language: Optional[str] = None


class WordAnalysisResponse(BaseModel):
    """Response model for word sense analysis."""
    term: str
    analysis: str
    provider: Optional[str] = None


class ApprovedAnswerRequest(BaseModel):
    """Request model for approved answers."""
    question: str
    answer: str
    sources: Optional[List[dict]] = None
    language: Optional[str] = None
    reviewer: Optional[str] = None
    notes: Optional[str] = None


class ApprovedAnswerResponse(BaseModel):
    """Response model for approved answer storage."""
    id: str
    collection: str


class TranscribeResponse(BaseModel):
    """Response model for audio transcription."""
    text: str
    provider: str


class SourceInfo(BaseModel):
    """Information about a source document."""
    chunk_id: str  # Unique identifier for source linking
    type: str
    title: Optional[str] = None
    author: Optional[str] = None
    scholar: Optional[str] = None
    source_name: Optional[str] = None
    content_preview: str
    full_content: str  # Full content for popup display
    score: float
    reference: Optional[str] = None  # e.g. "2:183" for verses, hadith number for hadiths
    linked_from: Optional[str] = None  # set when the source was reached by following a link
    relevance: Optional[float] = None  # fused dense + BM25 rank score (higher is better)
    term_coverage: Optional[float] = None  # share of the question's content words found in the passage


class QueryResponse(BaseModel):
    """Response model for RAG queries."""
    answer: str
    language: str
    sources: List[SourceInfo]
    total_sources: int
    translated_query: Optional[str] = None  # Show translated query if applicable
    disclaimer: Optional[str] = None


class RandomSourcesResponse(BaseModel):
    """Response model for random sources."""
    sources: List[SourceInfo]
    total: int


# ============================================================
# Application Setup
# ============================================================

app = FastAPI(
    title="Islamic RAG API",
    description="Retrieve and generate answers from Islamic texts using RAG",
    version="1.0.0"
)

# Allow local frontend dev servers to call the API
cors_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
).split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in cors_origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure static directory exists
static_dir = Path(__file__).parent / "static"
static_dir.mkdir(exist_ok=True)

# Mount static files
app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


# ============================================================
# Global State (Lazy Initialization)
# ============================================================

class RAGState:
    """Holds initialized RAG components."""
    def __init__(self):
        self.initialized = False
        self.fatwa_retriever = None
        self.hadith_retriever = None
        self.book_retriever = None
        self.linked_retriever = None
        self.llm_provider = None
        self.generator = None
    
    _lock = __import__("threading").Lock()

    def initialize(self):
        if self.initialized:
            return
        with self._lock:  # the startup warm-up and a first request may race; open the store once
            if not self.initialized:
                self._initialize()

    def _initialize(self):
        
        logger.info("Initializing RAG components...")
        
        # Initialize retrievers (Qdrant location, embedding model and re-ranker come from settings)
        self.fatwa_retriever = Retriever(collection_name="fatwas")
        self.hadith_retriever = Retriever(collection_name="hadiths")
        self.book_retriever = Retriever(collection_name="books")
        self.quran_retriever = Retriever(collection_name="quran")
        self.tafsir_retriever = Retriever(collection_name="tafsir")

        self.fatwa_retriever.initialize_from_settings()

        # Share models
        for retriever in [self.hadith_retriever, self.book_retriever, self.quran_retriever, self.tafsir_retriever]:
            retriever._embedding_model = self.fatwa_retriever._embedding_model
            retriever._qdrant_client = self.fatwa_retriever._qdrant_client
            retriever._reranker = self.fatwa_retriever._reranker
            retriever._initialized = True

        self.linked_retriever = LinkedRetriever(
            fatwa_retriever=self.fatwa_retriever,
            hadith_retriever=self.hadith_retriever,
            book_retriever=self.book_retriever,
            quran_retriever=self.quran_retriever,
            tafsir_retriever=self.tafsir_retriever,
        )

        # Initialize LLM (RAG_DEFAULT_PROVIDER=none keeps the service retrieval-only)
        if settings.default_provider == "none":
            logger.info("No LLM provider configured: retrieval-only mode with extractive answers")
            self.llm_provider = None
            self.generator = None
        else:
            try:
                self.llm_provider = get_provider()
                self.generator = Generator(provider=self.llm_provider)
                logger.info(f"LLM provider initialized: {self.llm_provider.name}")
            except Exception as e:
                logger.warning(f"LLM provider not available: {e}")
                self.llm_provider = None
                self.generator = None
        
        self.initialized = True
        logger.info("RAG components initialized successfully!")


rag_state = RAGState()


@app.on_event("startup")
async def _warm_up():
    """Load the embedding model and BM25 indexes in the background so the first question is fast."""
    import threading

    def warm():
        try:
            rag_state.initialize()
            for name in ("hadiths", "quran", "tafsir", "fatwas", "books"):
                if rag_state.fatwa_retriever.has_collection(name):
                    rag_state.fatwa_retriever.lexical_index(name)
        except Exception as exc:  # the first request will surface the error
            logger.warning(f"Warm-up failed: {exc}")

    if os.getenv("RAG_WARMUP", "1") != "0":
        threading.Thread(target=warm, daemon=True).start()


@app.on_event("shutdown")
async def _close_store():
    """Release the local Qdrant store cleanly (it holds a file lock)."""
    if rag_state.initialized and rag_state.fatwa_retriever._qdrant_client:
        rag_state.fatwa_retriever._qdrant_client.close()

# ============================================================
# Safety & Validation Helpers
# ============================================================

SCOPE_DISCLAIMER_AR = (
    "تنبيه النطاق: هذه الخدمة مخصصة للمساعدة البحثية والتعليمية فقط "
    "ولا تُعد فتوى معتمدة. يُنصح بالرجوع إلى عالم مؤهل."
)
SCOPE_DISCLAIMER_EN = (
    "Scope: This service is for research/educational assistance and is not a "
    "certified juristic ruling. Please consult a qualified scholar."
)

NO_EVIDENCE_AR = "\u0644\u0645 \u064a\u064f\u0639\u062b\u0631 \u0639\u0644\u0649 \u0625\u062c\u0627\u0628\u0629 \u0645\u0648\u062b\u0642\u0629 \u0641\u064a \u0627\u0644\u0645\u0635\u0627\u062f\u0631 \u0627\u0644\u0645\u062a\u0627\u062d\u0629. \u062a\u0645 \u0625\u062f\u0631\u0627\u062c \u0627\u0644\u0645\u0635\u0627\u062f\u0631 \u0623\u062f\u0646\u0627\u0647 \u0644\u0644\u0627\u0637\u0644\u0627\u0639."
NO_EVIDENCE_EN = "No verified answer was found in the available sources. The sources are listed below for reference."

GENERATION_ERROR_AR = "تعذر توليد جواب موثق في الوقت الحالي."
GENERATION_ERROR_EN = "Unable to generate a verified answer at this time."


def _get_lang_tag(detected_lang: str) -> str:
    return "en" if detected_lang == "en" else "ar"


def _get_scope_disclaimer(detected_lang: str) -> str:
    return SCOPE_DISCLAIMER_EN if _get_lang_tag(detected_lang) == "en" else SCOPE_DISCLAIMER_AR


def _build_no_evidence_answer(detected_lang: str) -> str:
    return NO_EVIDENCE_EN if _get_lang_tag(detected_lang) == "en" else NO_EVIDENCE_AR


def _build_generation_error(detected_lang: str) -> str:
    return GENERATION_ERROR_EN if _get_lang_tag(detected_lang) == "en" else GENERATION_ERROR_AR


def _normalize_ref(text: str) -> str:
    return re.sub(r'[\s:\-#()\[\]]+', '', text)


def _find_reference_matches(pattern: re.Pattern, text: str) -> list[str]:
    return [m.group(0) for m in pattern.finditer(text)]


def _collect_source_reference_blob(sources: list[dict]) -> str:
    parts = []
    for s in sources:
        parts.append(s.get("text", ""))
        parts.append(str(s.get("metadata", {})))
    return " ".join(parts)


def _references_supported(answer: str, sources: list[dict]) -> bool:
    if not answer or not sources:
        return False

    quran_refs = _find_reference_matches(QURAN_REFERENCE_PATTERN, answer)
    hadith_refs = _find_reference_matches(HADITH_REFERENCE_PATTERN, answer)
    if not quran_refs and not hadith_refs:
        return True

    source_blob = _collect_source_reference_blob(sources)
    source_blob_norm = _normalize_ref(source_blob)

    for ref in quran_refs + hadith_refs:
        if _normalize_ref(ref) not in source_blob_norm:
            logger.warning(f"Reference not found in sources: {ref}")
            return False

    return True


def _has_valid_citations(answer: str, sources: list[dict]) -> bool:
    valid_chunk_ids = [s.get("chunk_id") for s in sources if s.get("chunk_id")]
    return bool(extract_valid_source_ids(answer, valid_chunk_ids))


SOURCES_HEADER_EN = "Sources:"
SOURCES_HEADER_AR = "\u0627\u0644\u0645\u0635\u0627\u062f\u0631 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645\u0629:"
CITATION_WARNING_EN = "Note: citations were not linked automatically. Please review the sources below."
CITATION_WARNING_AR = "\u062a\u0646\u0628\u064a\u0647: \u0644\u0645 \u064a\u062a\u0645 \u0631\u0628\u0637 \u0627\u0644\u0627\u0642\u062a\u0628\u0627\u0633\u0627\u062a \u0627\u0644\u064a\u0627. \u064a\u0631\u062c\u0649 \u0645\u0631\u0627\u062c\u0639\u0629 \u0627\u0644\u0645\u0635\u0627\u062f\u0631 \u0623\u062f\u0646\u0627\u0647."
REFERENCE_WARNING_EN = "Note: unsupported Quran/Hadith references were removed."
REFERENCE_WARNING_AR = "\u062a\u0646\u0628\u064a\u0647: \u062a\u0645\u062a \u0625\u0632\u0627\u0644\u0629 \u0625\u062d\u0627\u0644\u0627\u062a \u0642\u0631\u0622\u0646\u064a\u0629/\u062d\u062f\u064a\u062b\u064a\u0629 \u063a\u064a\u0631 \u0645\u062f\u0639\u0648\u0645\u0629."


def _build_sources_appendix(sources: list[dict], detected_lang: str) -> str:
    if not sources:
        return ""

    header = SOURCES_HEADER_EN if _get_lang_tag(detected_lang) == "en" else SOURCES_HEADER_AR
    lines = []

    for source in sources[:5]:
        chunk_id = source.get("chunk_id")
        metadata = source.get("metadata", {})
        title = metadata.get("title") or metadata.get("question") or metadata.get("source") or source.get("source_type")
        label = title if title else chunk_id
        if not chunk_id:
            continue
        lines.append(f"- [source:{chunk_id}]{label}[/source]")

    if not lines:
        return ""

    return f"{header}\n" + "\n".join(lines)


def _ensure_citations(answer: str, sources: list[dict], detected_lang: str) -> str:
    if _has_valid_citations(answer, sources):
        return answer

    appendix = _build_sources_appendix(sources, detected_lang)
    if not appendix:
        return answer

    return f"{answer}\n\n{appendix}"


def _strip_sources_appendix(answer: str) -> str:
    if not answer:
        return ""

    lines = []
    for line in answer.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        lower = stripped.lower()
        if "sources" in lower:
            continue
        if "\u0627\u0644\u0645\u0635\u0627\u062f\u0631" in stripped:
            continue
        if re.match(r'^-\s*\[source:', stripped):
            continue
        lines.append(line)
    return "\n".join(lines).strip()


def _remove_reference_mentions(answer: str) -> str:
    if not answer:
        return ""
    cleaned = re.sub(QURAN_REFERENCE_PATTERN, "", answer)
    cleaned = re.sub(HADITH_REFERENCE_PATTERN, "", cleaned)
    return re.sub(r'\s{2,}', ' ', cleaned).strip()


def _validate_answer_or_fallback(answer: str, sources: list[dict], detected_lang: str) -> str:
    answer_body = _strip_sources_appendix(answer)
    if not answer_body:
        appendix = _build_sources_appendix(sources, detected_lang)
        fallback = _build_no_evidence_answer(detected_lang)
        return f"{fallback}\n\n{appendix}" if appendix else fallback
    warnings = []
    if not _references_supported(answer, sources):
        warning = REFERENCE_WARNING_EN if _get_lang_tag(detected_lang) == "en" else REFERENCE_WARNING_AR
        warnings.append(warning)
    if not _has_valid_citations(answer, sources):
        warning = CITATION_WARNING_EN if _get_lang_tag(detected_lang) == "en" else CITATION_WARNING_AR
        warnings.append(warning)

    if warnings:
        appendix = _build_sources_appendix(sources, detected_lang)
        warning_block = "\n".join(warnings)
        return f"{answer_body}\n\n{warning_block}\n\n{appendix}" if appendix else f"{answer_body}\n\n{warning_block}"
    return answer_body


def _build_history_messages(history: Optional[List[dict]]) -> list[Message]:
    """Coerce history items to Message objects with string content."""
    if not history:
        return []

    messages: list[Message] = []
    for item in history:
        role = item.get("role", "user")
        content = item.get("content", "")
        if not isinstance(content, str):
            continue
        content = content.strip()
        if not content:
            continue
        messages.append(Message(role=role, content=content))

    return messages


# ============================================================
# Sources and retrieval-only answers
# ============================================================

def _build_sources(all_docs) -> tuple[list[dict], list[dict]]:
    """Turn retrieved documents into the API's source objects and the records used for citation checks."""
    sources, for_verification = [], []
    for i, doc in enumerate(all_docs):
        doc_type = doc.metadata.get("type", "fatwa")
        chunk_id = f"{doc_type}_{i}"
        title = (doc.metadata.get("title") or doc.metadata.get("question") or "")[:100]
        source_name = doc.metadata.get("source", doc.metadata.get("website", ""))
        author = doc.metadata.get("author", doc.metadata.get("scholar", ""))
        sources.append({
            "chunk_id": chunk_id,
            "type": doc_type,
            "title": title or None,
            "source_name": source_name or None,
            "author": author if author and doc_type in ("book", "tafsir") else None,
            "scholar": author if author and doc_type == "fatwa" else None,
            "content_preview": doc.content[:300] + "..." if len(doc.content) > 300 else doc.content,
            "full_content": doc.content,
            "score": float(doc.score),
            "reference": doc.metadata.get("ref") or doc.metadata.get("number"),
            "linked_from": doc.metadata.get("linked_from"),
            "relevance": doc.metadata.get("_fused"),
            "term_coverage": doc.metadata.get("_coverage"),
        })
        for_verification.append({"chunk_id": chunk_id, "text": doc.content, "source_type": doc_type, "metadata": doc.metadata})
    return sources, for_verification


_MATN_MARKERS = [normalize_arabic(m) for m in (
    "قال رسول الله صلى الله عليه وسلم", "أن رسول الله صلى الله عليه وسلم", "عن النبي صلى الله عليه وسلم",
    "أن النبي صلى الله عليه وسلم", "سمعت رسول الله صلى الله عليه وسلم", "قال النبي صلى الله عليه وسلم",
    "رسول الله صلى الله عليه وسلم", "النبي صلى الله عليه وسلم")]


def _matn_display(content: str, max_words: int = 45) -> str:
    """Show the saying itself (after the chain of narrators), keeping the original diacritics."""
    tokens = [(tok, normalize_arabic(tok)) for tok in content.split()]
    tokens = [(o, n) for o, n in tokens if n]
    norm_words = [n for _, n in tokens]
    start = 0
    for marker in _MATN_MARKERS:
        m = marker.split()
        hit = next((i for i in range(len(norm_words) - len(m) + 1) if norm_words[i:i + len(m)] == m), None)
        if hit is not None and len(norm_words) - hit >= 6:
            start = hit
            break
    words = [o for o, _ in tokens[start:]]
    return " ".join(words[:max_words]) + (" …" if len(words) > max_words else "")


LLM_REQUIRED = ("{feature} needs a language model. This instance runs retrieval-only; set "
                "RAG_DEFAULT_PROVIDER (gemini, openai, huggingface or lmstudio) and its API key to enable it.")

# A passage counts as evidence when it shares enough of the question's content words, or when its
# semantic similarity is high on its own (cross-lingual questions have no word overlap).
MIN_TERM_COVERAGE = float(os.getenv("RAG_MIN_TERM_COVERAGE", "0.5"))
MIN_EVIDENCE_SCORE = float(os.getenv("RAG_MIN_EVIDENCE_SCORE", "0.88"))


def _is_evidence(source: dict) -> bool:
    return (source.get("term_coverage") or 0) >= MIN_TERM_COVERAGE or source["score"] >= MIN_EVIDENCE_SCORE


def _extractive_answer(sources: list[dict], detected_lang: str) -> str:
    """Retrieval-only answer: quote the strongest passages with clickable citations, or abstain."""
    english = _get_lang_tag(detected_lang) == "en"
    ranked = sorted((s for s in sources if not s.get("linked_from") and _is_evidence(s)),
                    key=lambda s: (round(s.get("relevance") or 0, 4), s.get("term_coverage") or 0, s["score"]), reverse=True)
    if not ranked:
        return _build_no_evidence_answer(detected_lang)

    def link(s):
        label = s["title"] or s["chunk_id"]
        return f'<a href="#" class="source-link" data-source-id="{s["chunk_id"]}">{label}</a>'

    lines = ["**The closest evidence in the corpus:**" if english else "**أقرب النصوص في المصادر المتاحة:**", ""]
    for n, s in enumerate(ranked[:3], 1):
        text = _matn_display(s["full_content"]) if s["type"] == "hadith" else s["full_content"][:260]
        lines.append(f"{n}. {link(s)}: «{text}»")
        quoted = [q for q in sources if q.get("linked_from") == s["title"] and q["type"] == "quran"]
        for q in quoted[:2]:
            lines.append(f"   ↳ {'quotes' if english else 'يستشهد بـ'} {link(q)}")
    lines += ["", "_Retrieval-only mode: passages are quoted as they are; no text is generated and no ruling is given._"
              if english else "_وضع الاسترجاع فقط: تُعرض النصوص كما وردت، دون توليد نص أو إصدار حكم._"]
    return "\n".join(lines)


# ============================================================
# Whisper (Local) Helpers
# ============================================================

_WHISPER_MODEL = None
_WHISPER_MODEL_NAME = None


def _get_whisper_model():
    """Load Whisper model once and reuse it."""
    global _WHISPER_MODEL, _WHISPER_MODEL_NAME
    if _WHISPER_MODEL is None:
        model_name = os.getenv("WHISPER_MODEL_SIZE", "large-v3")
        device = os.getenv("WHISPER_DEVICE", "cpu")
        compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
        download_root = os.getenv("WHISPER_DOWNLOAD_ROOT")

        from faster_whisper import WhisperModel

        kwargs = {}
        if download_root:
            kwargs["download_root"] = download_root

        logger.info(
            f"Loading Whisper model: {model_name} (device={device}, compute_type={compute_type})"
        )
        try:
            _WHISPER_MODEL = WhisperModel(
                model_name,
                device=device,
                compute_type=compute_type,
                **kwargs,
            )
        except Exception as exc:
            logger.warning(f"Whisper init failed ({device}/{compute_type}): {exc}. Falling back to CPU/int8.")
            _WHISPER_MODEL = WhisperModel(
                model_name,
                device="cpu",
                compute_type="int8",
                **kwargs,
            )
        _WHISPER_MODEL_NAME = model_name
    return _WHISPER_MODEL


# ============================================================
# API Endpoints
# ============================================================

frontend_dist = Path(__file__).parent.parent / "frontend" / "dist"
if (frontend_dist / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dist / "assets")), name="assets")


@app.get("/")
async def serve_frontend():
    """Serve the React app when it has been built (npm run build), else the lightweight static page."""
    index_path = frontend_dist / "index.html"
    if not index_path.exists():
        index_path = static_dir / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend not found")
    return FileResponse(index_path)


@app.get("/api/health")
async def health_check():
    """Check API health status and what the knowledge base contains."""
    rag_state.initialize()
    client = rag_state.fatwa_retriever._qdrant_client
    corpus = {}
    for name in ("fatwas", "hadiths", "books", "quran", "tafsir"):
        try:
            if client.collection_exists(name):
                corpus[name] = client.count(name).count
        except Exception:
            pass
    return {
        "status": "healthy",
        "rag_initialized": rag_state.initialized,
        "llm_available": rag_state.llm_provider is not None,
        "mode": "generation" if rag_state.generator else "retrieval-only",
        "embedding_model": settings.embedding.model_name,
        "corpus": corpus,
    }


@app.post("/api/query", response_model=QueryResponse)
async def query_rag(request: QueryRequest):
    """
    Query the Islamic RAG system.
    
    Returns an answer generated from retrieved sources.
    """
    # Initialize on first request
    rag_state.initialize()
    
    query = request.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    
    detected_lang = detect_language(query)
    logger.info(f"Processing query: {query[:50]}... (lang={detected_lang})")
    
    # Translate English queries to Arabic for better retrieval
    translated_query = None
    retrieval_query = query
    if detected_lang == "en" and rag_state.llm_provider:
        translated_query = translate_query_to_arabic(
            query=query,
            llm_provider=rag_state.llm_provider,
            detected_lang=detected_lang
        )
        if translated_query != query:
            retrieval_query = translated_query
            logger.info(f"Using translated query for retrieval: {retrieval_query[:50]}...")
    
    # Retrieve documents using Arabic query
    result = rag_state.linked_retriever.retrieve_with_links(
        query=retrieval_query,
        top_k_fatwas=request.top_k,
        top_k_hadiths_per_fatwa=2,
        top_k_books=3,
        madhab=request.madhab,
    )
    
    all_docs = result.all_documents
    logger.info(f"Retrieved {len(all_docs)} documents")

    
    # Build sources list with chunk_id for linking
    source_dicts, sources_for_verification = _build_sources(all_docs)
    sources = [SourceInfo(**s) for s in source_dicts]

    # Generate answer using scholarly prompts
    answer = ""
    if rag_state.generator and all_docs:
        from rag_service.utils.scholarly_prompts import SCHOLARLY_SYSTEM_PROMPT
        from rag_service.utils.fiqh_glossary import inject_glossary_definitions, build_glossary_footnotes
        from rag_service.utils.citation_verifier import (
            verify_answer_citations,
            convert_source_links_to_html,
            build_source_context_for_prompt,
        )
        
        # Build context with chunk_id for proper citations
        sources_context = build_source_context_for_prompt(sources_for_verification)
        
        user_prompt = f"""السؤال / Question:
{query}

المصادر المتاحة / Available Sources:
{sources_context}

⚠️ IMPORTANT: Use ONLY the chunk_id values above for citations!
If citations are missing, still answer normally and list sources at the end.
Format: [source:chunk_id]description[/source]
Example: [source:fatwa_0]فتوى من إسلام ويب[/source]

أجب وفق الصيغة المحددة."""

        messages = [
            Message(role="system", content=SCHOLARLY_SYSTEM_PROMPT),
            Message(role="user", content=user_prompt),
        ]
        
        try:
            response = rag_state.generator.generate(messages, GenerationConfig(
                max_tokens=3000,
                temperature=0.5,
            ))
            answer = response.content
            
            # Post-processing: Remove thought block
            import re
            thought_match = re.search(r'<thought>.*?</thought>', answer, re.DOTALL | re.IGNORECASE)
            if thought_match:
                cleaned = answer[:thought_match.start()] + answer[thought_match.end():]
                if cleaned.strip():
                    answer = cleaned.strip()
                else:
                    answer = re.sub(r'</?thought>', '', answer, flags=re.IGNORECASE).strip()
            
            # Post-processing: Verify and fix hallucinated citations
            answer, hallucinations = verify_answer_citations(answer, sources_for_verification)
            if hallucinations:
                logger.warning(f"Fixed {len(hallucinations)} hallucinated citations")

            # Enforce citations and verify Quran/Hadith references
        # Strict citation mode removed; keep model answer intact.
            
            # Post-processing: Convert [source:ID]text[/source] to clickable HTML
            def replace_source_tag(match):
                source_id = match.group(1)
                display_text = match.group(2)
                return f'<a href="#" class="source-link" data-source-id="{source_id}" onclick="showSourceModal(\'{source_id}\'); return false;">{display_text}</a>'
            
            answer = re.sub(r'\[source:([^\]]+)\]([^\[]+)\[/source\]', replace_source_tag, answer)
            
            # Also handle old format [[source_id:ID|Text]]
            def replace_old_source_link(match):
                parts = match.group(1).split('|')
                source_id = parts[0].replace('source_id:', '')
                display_text = parts[1] if len(parts) > 1 else source_id
                return f'<a href="#" class="source-link" data-source-id="{source_id}" onclick="showSourceModal(\'{source_id}\'); return false;">{display_text}</a>'
            
            answer = re.sub(r'\[\[([^\]]+)\]\]', replace_old_source_link, answer)
            
        except Exception as e:
            logger.error(f"Generation failed: {e}")
            answer = _build_generation_error(detected_lang)
    elif not all_docs:
        answer = _build_no_evidence_answer(detected_lang)
    else:
        answer = _extractive_answer(source_dicts, detected_lang)

    disclaimer = _get_scope_disclaimer(detected_lang)
    
    return QueryResponse(
        answer=answer,
        language=detected_lang,
        sources=sources,
        total_sources=len(sources),
        translated_query=translated_query if translated_query != query else None,
        disclaimer=disclaimer,
    )


@app.post("/api/approved", response_model=ApprovedAnswerResponse)
async def store_approved_answer(request: ApprovedAnswerRequest):
    """
    Store a researcher-approved answer for later retrieval.
    """
    rag_state.initialize()

    question = request.question.strip()
    answer = request.answer.strip()
    if not question or not answer:
        raise HTTPException(status_code=400, detail="Question and answer are required")

    if not rag_state.fatwa_retriever or not rag_state.fatwa_retriever._embedding_model:
        raise HTTPException(status_code=503, detail="Embedding model unavailable")

    qdrant_client = rag_state.fatwa_retriever._qdrant_client
    if not qdrant_client:
        raise HTTPException(status_code=503, detail="Qdrant client unavailable")

    embedding_text = f"Question: {question}\nAnswer: {answer}"
    try:
        vector = rag_state.fatwa_retriever.embed([embedding_text], kind="passage")[0]
    except Exception as exc:
        logger.error(f"Embedding failed for approved answer: {exc}")
        raise HTTPException(status_code=500, detail="Failed to embed approved answer")

    collection_name = "approved_answers"
    try:
        qdrant_client.get_collection(collection_name)
    except Exception:
        try:
            from qdrant_client.models import Distance, VectorParams
        except Exception as exc:
            logger.error(f"Qdrant models unavailable: {exc}")
            raise HTTPException(status_code=500, detail="Qdrant models unavailable")

        qdrant_client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=len(vector), distance=Distance.COSINE),
        )

    payload = {
        "type": "approved_answer",
        "question": question,
        "answer": answer,
        "language": request.language or detect_language(answer),
        "sources": request.sources or [],
        "source_count": len(request.sources or []),
        "reviewer": request.reviewer,
        "notes": request.notes,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    payload = {key: value for key, value in payload.items() if value is not None}

    point_id = str(uuid.uuid4())

    try:
        from qdrant_client.models import PointStruct
        qdrant_client.upsert(
            collection_name=collection_name,
            points=[
                PointStruct(
                    id=point_id,
                    vector=vector,
                    payload=payload,
                )
            ],
        )
    except Exception as exc:
        logger.error(f"Failed to store approved answer: {exc}")
        raise HTTPException(status_code=500, detail="Failed to store approved answer")

    return ApprovedAnswerResponse(id=point_id, collection=collection_name)


# ============================================================
# Streaming Endpoint for Non-blocking Responses
# ============================================================

@app.post("/api/query/stream")
async def query_rag_stream(request: QueryRequest, http_request: Request):
    """
    Stream the RAG response using Server-Sent Events (SSE).
    
    Sends events:
    - sources: JSON with retrieved sources
    - token: Each token of the generated response
    - done: Final message with complete response
    - error: If an error occurs
    """
    # Initialize on first request
    rag_state.initialize()
    
    query = request.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    
    async def generate_stream():
        try:
            # Status: Starting
            yield f"data: {json.dumps({'type': 'status', 'status': 'analyzing', 'message': 'جاري تحليل السؤال...'})}\n\n"
            
            detected_lang = detect_language(query)
            logger.info(f"[STREAM] Processing query: {query[:50]}... (lang={detected_lang})")
              # Translate English queries to Arabic for better retrieval
            translated_query = None
            retrieval_query = query
            if detected_lang == "en" and rag_state.llm_provider:
                yield f"data: {json.dumps({'type': 'status', 'status': 'translating', 'message': 'جاري ترجمة السؤال...'})}\n\n"
                translated_query = translate_query_to_arabic(
                    query=query,
                    llm_provider=rag_state.llm_provider,
                    detected_lang=detected_lang
                )
                if translated_query != query:
                    retrieval_query = translated_query
                    logger.info(f"[STREAM] Using translated query: {retrieval_query[:50]}...")
            
            # Send language detection event
            yield f"data: {json.dumps({'type': 'meta', 'language': detected_lang, 'translated_query': translated_query})}\n\n"
            
            # Status: Retrieving
            yield f"data: {json.dumps({'type': 'status', 'status': 'retrieving', 'message': 'جاري البحث في المصادر...'})}\n\n"
            
            # Retrieve documents
            result = rag_state.linked_retriever.retrieve_with_links(
                query=retrieval_query,
                top_k_fatwas=request.top_k,
                top_k_hadiths_per_fatwa=2,
                top_k_books=3,
                madhab=request.madhab,
            )
            
            all_docs = result.all_documents
            logger.info(f"[STREAM] Retrieved {len(all_docs)} documents")
            
            # Build sources list
            sources, sources_for_verification = _build_sources(all_docs)

            # Send sources immediately
            yield f"data: {json.dumps({'type': 'sources', 'sources': sources, 'total': len(sources)})}\n\n"
            
            # Generate answer with streaming
            if rag_state.generator and all_docs:
                # Status: Generating
                yield f"data: {json.dumps({'type': 'status', 'status': 'generating', 'message': 'جاري توليد الإجابة...'})}\n\n"
                
                from rag_service.utils.scholarly_prompts import SCHOLARLY_SYSTEM_PROMPT
                from rag_service.utils.citation_verifier import build_source_context_for_prompt
                
                # Build context and history
                sources_context = build_source_context_for_prompt(sources_for_verification)
                
                # Build messages including chat history
                messages = [Message(role="system", content=SCHOLARLY_SYSTEM_PROMPT)]
                
                # Add chat history (limited to last 10 messages for context window)
                history_limit = 10
                recent_history = request.history[-history_limit:] if request.history and len(request.history) > history_limit else request.history
                messages.extend(_build_history_messages(recent_history))
                
                user_prompt = f"""السؤال / Question:
{query}

المصادر المتاحة / Available Sources:
{sources_context}

⚠️ IMPORTANT: Use ONLY the chunk_id values above for citations!
If citations are missing, still answer normally and list sources at the end.
Format: [source:chunk_id]description[/source]
Example: [source:fatwa_0]فتوى من إسلام ويب[/source]

أجب وفق الصيغة المحددة."""

                messages.append(Message(role="user", content=user_prompt))
                
                # Stream tokens
                full_response = ""
                try:
                    async for token in rag_state.generator.stream(messages, GenerationConfig(
                        max_tokens=3000,
                        temperature=0.5,
                    )):
                        # Check if client disconnected
                        if await http_request.is_disconnected():
                            logger.info("[STREAM] Client disconnected, stopping generation")
                            return
                        
                        full_response += token
                        yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
                        await asyncio.sleep(0)  # Allow other tasks to run
                    
                    # Post-process the complete response
                    answer = full_response
                    
                    # Remove thought block
                    thought_match = re.search(r'<thought>.*?</thought>', answer, re.DOTALL | re.IGNORECASE)
                    if thought_match:
                        cleaned = answer[:thought_match.start()] + answer[thought_match.end():]
                        if cleaned.strip():
                            answer = cleaned.strip()
                        else:
                            answer = re.sub(r'</?thought>', '', answer, flags=re.IGNORECASE).strip()
                    
                    # Verify citations
                    from rag_service.utils.citation_verifier import verify_answer_citations
                    answer, hallucinations = verify_answer_citations(answer, sources_for_verification)
                    if hallucinations:
                        logger.warning(f"[STREAM] Fixed {len(hallucinations)} hallucinated citations")

                    # Enforce citations and verify Quran/Hadith references
                    # Strict citation mode removed; keep model answer intact.
                    
                    # Convert source tags to HTML
                    def replace_source_tag(match):
                        source_id = match.group(1)
                        display_text = match.group(2)
                        return f'<a href="#" class="source-link" data-source-id="{source_id}" onclick="showSourceModal(\'{source_id}\'); return false;">{display_text}</a>'
                    
                    answer = re.sub(r'\[source:([^\]]+)\]([^\[]+)\[/source\]', replace_source_tag, answer)
                    
                    # Handle old format
                    def replace_old_source_link(match):
                        parts = match.group(1).split('|')
                        source_id = parts[0].replace('source_id:', '')
                        display_text = parts[1] if len(parts) > 1 else source_id
                        return f'<a href="#" class="source-link" data-source-id="{source_id}" onclick="showSourceModal(\'{source_id}\'); return false;">{display_text}</a>'
                    
                    answer = re.sub(r'\[\[([^\]]+)\]\]', replace_old_source_link, answer)

                    disclaimer = _get_scope_disclaimer(detected_lang)
                    
                    # Send done event with final processed answer
                    yield f"data: {json.dumps({'type': 'done', 'answer': answer, 'disclaimer': disclaimer})}\n\n"
                    
                except Exception as e:
                    logger.error(f"[STREAM] Generation error: {e}")
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Generation failed'})}\n\n"
                    
            elif not all_docs:
                disclaimer = _get_scope_disclaimer(detected_lang)
                answer = _build_no_evidence_answer(detected_lang)
                yield f"data: {json.dumps({'type': 'done', 'answer': answer, 'disclaimer': disclaimer})}\n\n"
            else:
                # Retrieval-only: stream the extractive answer line by line so the UI behaves the same way.
                disclaimer = _get_scope_disclaimer(detected_lang)
                answer = _extractive_answer(sources, detected_lang)
                for line in answer.splitlines(keepends=True):
                    yield f"data: {json.dumps({'type': 'token', 'content': line})}\n\n"
                    await asyncio.sleep(0.02)
                yield f"data: {json.dumps({'type': 'done', 'answer': answer, 'disclaimer': disclaimer})}\n\n"
                
        except Exception as e:
            logger.error(f"[STREAM] Error: {e}")
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
    
    return StreamingResponse(
        generate_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # Disable nginx buffering
        }
    )


@app.get("/api/sources/random", response_model=RandomSourcesResponse)
async def random_sources(limit: int = 10):
    """
    Return a random sample of sources from Qdrant.
    """
    rag_state.initialize()

    limit = max(1, min(limit, 50))
    client = rag_state.fatwa_retriever._qdrant_client if rag_state.fatwa_retriever else None
    if not client:
        raise HTTPException(status_code=503, detail="Retriever unavailable")

    collections = [c for c in ("fatwas", "hadiths", "books", "quran", "tafsir") if client.collection_exists(c)]
    candidates: list[tuple[str, Any]] = []

    for collection in collections:
        try:
            # Sample ids across the collection (not just its first points), then fetch their payloads
            ids, _ = client.scroll(collection_name=collection, limit=3000, with_payload=False)
            picked = random.sample(ids, min(len(ids), limit * 2))
            points = client.retrieve(collection_name=collection, ids=[p.id for p in picked], with_payload=True)
            for point in points:
                candidates.append((collection, point))
        except Exception as e:
            logger.warning(f"Failed to sample collection {collection}: {e}")

    if not candidates:
        return RandomSourcesResponse(sources=[], total=0)

    random.shuffle(candidates)
    sample = candidates[:limit]
    sources: list[SourceInfo] = []

    for collection, point in sample:
        payload = point.payload or {}
        doc_type = payload.get("type")
        if not doc_type:
            doc_type = {"fatwas": "fatwa", "hadiths": "hadith", "quran": "quran", "tafsir": "tafsir"}.get(collection, "book")
        title = (payload.get("title") or payload.get("question") or "")[:100]
        source_name = payload.get("source", payload.get("website", ""))
        author = payload.get("author", payload.get("scholar", ""))
        content = payload.get("content", payload.get("text", "")) or ""

        sources.append(
            SourceInfo(
                chunk_id=f"random_{collection}_{point.id}",
                type=doc_type,
                title=title if title else None,
                source_name=source_name if source_name else None,
                reference=payload.get("ref") or payload.get("number"),
                author=author if author and doc_type in ("book", "tafsir") else None,
                scholar=author if author and doc_type == "fatwa" else None,
                content_preview=content[:300] + "..." if len(content) > 300 else content,
                full_content=content,
                score=0.0,
            )
        )

    return RandomSourcesResponse(sources=sources, total=len(sources))



# ============================================================
# Run Server
# ============================================================

# Translation provider (lazy-loaded)
_translation_provider = None


def get_translation_provider():
    """Get or create translation provider, reusing RAG's LLM provider if available."""
    global _translation_provider
    if settings.default_provider == "none":
        return None
    if _translation_provider is None:
        try:
            from rag_service.translation import TranslationProviderFactory
            
            # First, try to reuse the existing RAG LLM provider (already initialized and working)
            if rag_state.llm_provider:
                logger.info("Creating translation provider from existing RAG LLM provider")
                _translation_provider = TranslationProviderFactory.from_llm_provider(
                    rag_state.llm_provider
                )
            else:
                # Fallback: create a new provider
                _translation_provider = TranslationProviderFactory.create_with_fallback()
            
            if _translation_provider:
                logger.info(f"Translation provider initialized: {_translation_provider.llm_provider.name}")
        except Exception as e:
            logger.warning(f"Could not initialize translation provider: {e}")
    return _translation_provider


@app.post("/api/translate", response_model=TranslateResponse)
async def translate_text(request: TranslateRequest):
    """
    Translate Arabic text to English.
    
    Uses smart translation that:
    - Preserves existing English hadith translations when available
    - Keeps Quranic text in Arabic with translation
    - Uses LLM for remaining content
    """
    text = request.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    
    logger.info(f"[TRANSLATE] Translating text ({len(text)} chars)")
    
    try:
        from rag_service.translation import SmartResponseTranslator, Language
        
        # Get or create translator
        provider = get_translation_provider()
        
        if not provider:
            raise HTTPException(
                status_code=503, 
                detail=LLM_REQUIRED.format(feature="Translation")
            )
        
        translator = SmartResponseTranslator(provider)
        
        # Perform translation
        result = translator.translate_response(
            text=text,
            sources=request.sources,
        )
        
        return TranslateResponse(
            original_text=text,
            translated_text=result.translated_text,
            provider=result.metadata.get("provider"),
            cached=False,
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[TRANSLATE] Error: {e}")
        raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")


@app.post("/api/word-analysis", response_model=WordAnalysisResponse)
async def analyze_word(request: WordAnalysisRequest):
    """
    Analyze word senses using the LLM directly (no retrieval).
    """
    rag_state.initialize()

    term = request.term.strip()
    if not term:
        raise HTTPException(status_code=400, detail="Term cannot be empty")

    if not rag_state.llm_provider:
        raise HTTPException(status_code=503, detail=LLM_REQUIRED.format(feature="Word analysis"))

    detected_lang = request.language or detect_language(term)
    is_english = detected_lang == "en"
    if is_english:
        headings = ["### Meanings", "### Nuances", "### Short Examples", "### Fiqh/Usul Usage"]
        system_prompt = (
            "You are a scholarly Arabic lexicon assistant. Provide detailed word-sense analysis. "
            "Structure the answer with Markdown headings and bullet points. "
            "Start with a one-line concise definition (3-8 words) before headings. "
            "Then include headings exactly as: ### Meanings, ### Nuances, ### Short Examples, "
            "### Fiqh/Usul Usage (if any). "
            "Respond in English. "
            "If you include citations, only cite if confident; otherwise avoid inventing references."
        )
    else:
        headings = ["### المعاني", "### الفروق الدقيقة", "### أمثلة موجزة", "### الاستخدامات الفقهية/الأصولية"]
        system_prompt = (
            "You are a scholarly Arabic lexicon assistant. Provide detailed word-sense analysis. "
            "Structure the answer with Markdown headings and bullet points. "
            "Start with a one-line concise definition (3-8 words) before headings. "
            "Then include headings exactly as: ### المعاني، ### الفروق الدقيقة، ### أمثلة موجزة، "
            "### الاستخدامات الفقهية/الأصولية (إذا وُجدت). "
            "Respond in Arabic. "
            "If you include citations, only cite if confident; otherwise avoid inventing references."
        )
    user_prompt = (
        f"Word: {term}\n"
        "Task: Provide a detailed, structured word-sense analysis with the required headings."
    )

    messages = [
        Message(role="system", content=system_prompt),
        Message(role="user", content=user_prompt),
    ]

    response = await rag_state.llm_provider.generate_async(
        messages,
        max_tokens=1100,
        temperature=0.25,
    )
    analysis = (response.content if response else "").strip()

    thought_match = re.search(r'<thought>.*?</thought>', analysis, re.DOTALL | re.IGNORECASE)
    if thought_match:
        cleaned = analysis[:thought_match.start()] + analysis[thought_match.end():]
        analysis = cleaned.strip() if cleaned.strip() else re.sub(r'</?thought>', '', analysis, flags=re.IGNORECASE).strip()

    if not analysis:
        raise HTTPException(status_code=500, detail="Analysis failed")

    def _section_text(text: str, heading: str, next_heading: Optional[str]) -> str:
        start = text.find(heading)
        if start < 0:
            return ""
        start += len(heading)
        end = text.find(next_heading, start) if next_heading else len(text)
        if end < 0:
            end = len(text)
        return text[start:end].strip()

    def _analysis_incomplete(text: str) -> bool:
        for idx, heading in enumerate(headings):
            next_heading = headings[idx + 1] if idx + 1 < len(headings) else None
            section = _section_text(text, heading, next_heading)
            if not section:
                return True
            if '-' not in section and '•' not in section:
                return True
        return False

    if _analysis_incomplete(analysis):
        retry_prompt = (
            f"Word: {term}\n"
            "Your previous answer was incomplete. Provide a full answer again. "
            "Use all required headings and include at least two bullet points per section. "
            "Do not stop early."
        )
        retry_messages = [
            Message(role="system", content=system_prompt),
            Message(role="user", content=retry_prompt),
        ]
        retry_response = await rag_state.llm_provider.generate_async(
            retry_messages,
            max_tokens=1200,
            temperature=0.2,
        )
        analysis = (retry_response.content if retry_response else "").strip()

    return WordAnalysisResponse(
        term=term,
        analysis=analysis,
        provider=rag_state.llm_provider.name,
    )


@app.post("/api/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    prompt: Optional[str] = Form(None),
):
    """
    Transcribe Arabic audio using local Whisper (faster-whisper).
    """
    if file.content_type and not file.content_type.startswith("audio/"):
        raise HTTPException(status_code=400, detail="Only audio files are supported")

    try:
        model = _get_whisper_model()
    except ImportError:
        raise HTTPException(status_code=503, detail="Voice input needs faster-whisper: pip install faster-whisper")
    tmp_path = None

    try:
        suffix = Path(file.filename).suffix if file.filename else ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp_path = tmp.name
            file.file.seek(0)
            tmp.write(file.file.read())

        segments, info = model.transcribe(
            tmp_path,
            language=language,
            initial_prompt=prompt,
        )

        text_parts = [segment.text for segment in segments]
        text = "".join(text_parts).strip()
        provider = f"faster-whisper:{_WHISPER_MODEL_NAME or 'unknown'}"
        return TranscribeResponse(text=text, provider=provider)
    except Exception as e:
        logger.error(f"Transcription failed: {e}")
        raise HTTPException(status_code=500, detail="Transcription failed")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


if __name__ == "__main__":
    logger.info("Starting Islamic RAG Web Server...")
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8333")))
