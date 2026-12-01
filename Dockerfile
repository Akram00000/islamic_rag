# Build the React frontend, then serve it from the FastAPI backend.
FROM node:20-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim
WORKDIR /app/backend
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /frontend/dist /app/frontend/dist
ENV PORT=8333 RAG_DEFAULT_PROVIDER=none
EXPOSE 8333
# The corpus index is built on first start (a few minutes) and kept in /app/backend/data; mount a volume there to reuse it.
CMD ["sh", "-c", "[ -f data/qdrant/corpus.json ] || python build_corpus.py; python app.py"]
