-- =========================================================
-- CampusDeploy AI — 002 pgvector & Hybrid RAG Schema
-- Embedding dimension: 768 (Gemini text-embedding-004 / gemini-embedding-001 with output_dimensionality=768)
-- =========================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Curated Troubleshooting Knowledge Base
CREATE TABLE IF NOT EXISTS rag_knowledge_docs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework TEXT NOT NULL,          -- e.g. 'vite', 'react', 'node', 'python', 'platform'
  category TEXT NOT NULL,           -- e.g. 'build', 'runtime', 'env', 'routing', 'limits'
  source_file TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  fts TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, ''))
  ) STORED,
  embedding vector(768) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_file, title)
);

CREATE INDEX IF NOT EXISTS idx_rag_kb_framework ON rag_knowledge_docs(framework);
CREATE INDEX IF NOT EXISTS idx_rag_kb_fts ON rag_knowledge_docs USING GIN (fts);
CREATE INDEX IF NOT EXISTS idx_rag_kb_embedding ON rag_knowledge_docs
  USING hnsw (embedding vector_cosine_ops);

-- 2. Self-Growing Historical Student Fixes
CREATE TABLE IF NOT EXISTS rag_historical_fixes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework TEXT NOT NULL,
  error_signature TEXT UNIQUE NOT NULL,
  error_snippet TEXT NOT NULL,
  fix_json JSONB NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 1,
  downvotes INTEGER NOT NULL DEFAULT 0,
  embedding vector(768) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rag_hist_framework ON rag_historical_fixes(framework);
CREATE INDEX IF NOT EXISTS idx_rag_hist_embedding ON rag_historical_fixes
  USING hnsw (embedding vector_cosine_ops);

-- 3. Campus Project Showcase Semantic Index
CREATE TABLE IF NOT EXISTS project_showcase_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  owner_username TEXT NOT NULL,
  chunk_text TEXT NOT NULL,
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  live_url TEXT,
  embedding vector(768) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_showcase_project_id ON project_showcase_embeddings(project_id);
CREATE INDEX IF NOT EXISTS idx_showcase_embedding ON project_showcase_embeddings
  USING hnsw (embedding vector_cosine_ops);

-- 4. Hybrid Search RPC (Reciprocal Rank Fusion over cosine vector + Postgres FTS)
CREATE OR REPLACE FUNCTION hybrid_search_rag(
  query_text TEXT,
  query_embedding vector(768),
  filter_framework TEXT DEFAULT NULL,
  match_count INT DEFAULT 6,
  rrf_k INT DEFAULT 60
)
RETURNS TABLE (
  source_type TEXT,
  doc_id UUID,
  framework TEXT,
  title TEXT,
  content TEXT,
  score DOUBLE PRECISION
)
LANGUAGE sql
STABLE
AS $$
  WITH vec_kb AS (
    SELECT
      id,
      framework,
      title,
      content,
      ROW_NUMBER() OVER (ORDER BY embedding <=> query_embedding) AS rank_ix
    FROM rag_knowledge_docs
    WHERE filter_framework IS NULL
       OR framework = filter_framework
       OR framework = 'platform'
    ORDER BY embedding <=> query_embedding
    LIMIT match_count * 2
  ),
  fts_kb AS (
    SELECT
      id,
      framework,
      title,
      content,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(fts, websearch_to_tsquery('english', query_text)) DESC) AS rank_ix
    FROM rag_knowledge_docs
    WHERE fts @@ websearch_to_tsquery('english', query_text)
      AND (filter_framework IS NULL OR framework = filter_framework OR framework = 'platform')
    LIMIT match_count * 2
  ),
  kb_combined AS (
    SELECT
      'knowledge_doc'::TEXT AS source_type,
      COALESCE(v.id, f.id) AS doc_id,
      COALESCE(v.framework, f.framework) AS framework,
      COALESCE(v.title, f.title) AS title,
      COALESCE(v.content, f.content) AS content,
      COALESCE(1.0 / (rrf_k + v.rank_ix), 0.0) +
      COALESCE(1.0 / (rrf_k + f.rank_ix), 0.0) AS score
    FROM vec_kb v
    FULL OUTER JOIN fts_kb f ON v.id = f.id
  ),
  hist_ranked AS (
    SELECT
      'historical_fix'::TEXT AS source_type,
      id AS doc_id,
      framework,
      error_signature AS title,
      fix_json::TEXT AS content,
      (1.0 / (rrf_k + ROW_NUMBER() OVER (ORDER BY embedding <=> query_embedding))) *
        LEAST(1.5, 1.0 + (GREATEST(upvotes - downvotes, 0) * 0.05)) AS score
    FROM rag_historical_fixes
    WHERE filter_framework IS NULL OR framework = filter_framework
    ORDER BY embedding <=> query_embedding
    LIMIT match_count
  )
  SELECT * FROM kb_combined
  UNION ALL
  SELECT * FROM hist_ranked
  ORDER BY score DESC
  LIMIT match_count;
$$;
