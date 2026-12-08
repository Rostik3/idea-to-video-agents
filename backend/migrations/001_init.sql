CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Knowledge Base: documents shared by every department (and every agent)
CREATE TABLE IF NOT EXISTS documents (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  department  TEXT NOT NULL DEFAULT 'story',
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chunks (
  id           SERIAL PRIMARY KEY,
  document_id  INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  content      TEXT NOT NULL,
  embedding    vector(384) NOT NULL,
  tsv          tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS chunks_tsv_idx ON chunks USING gin (tsv);

-- Canonical entities (the graph itself lives in Neo4j; this table powers entity resolution)
CREATE TABLE IF NOT EXISTS entities (
  id              SERIAL PRIMARY KEY,
  canonical_name  TEXT NOT NULL UNIQUE,
  type            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  aliases         TEXT[] NOT NULL DEFAULT '{}',
  embedding       vector(384) NOT NULL
);
CREATE INDEX IF NOT EXISTS entities_embedding_idx ON entities USING hnsw (embedding vector_cosine_ops);

-- Long-term agent memory: facts learned from produced episodes
CREATE TABLE IF NOT EXISTS memories (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL,
  content     TEXT NOT NULL,
  source_run  UUID,
  embedding   vector(384) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS memories_embedding_idx ON memories USING hnsw (embedding vector_cosine_ops);

-- Runs (the full graph state lives in LangGraph checkpoint tables; this is the UI-facing summary)
CREATE TABLE IF NOT EXISTS runs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idea               TEXT NOT NULL,
  intent             TEXT,
  status             TEXT NOT NULL DEFAULT 'running',
  current_node       TEXT,
  final_video        TEXT,
  error              TEXT,
  approved_unchanged BOOLEAN,
  tokens_in          INT NOT NULL DEFAULT 0,
  tokens_out         INT NOT NULL DEFAULT 0,
  cost_usd           NUMERIC(10,5) NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS run_events (
  id          BIGSERIAL PRIMARY KEY,
  run_id      UUID NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  node        TEXT NOT NULL,
  type        TEXT NOT NULL,
  message     TEXT NOT NULL,
  payload     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS run_events_run_idx ON run_events (run_id, id);

-- Every request users send to the agents, for pattern analysis
CREATE TABLE IF NOT EXISTS user_requests (
  id          SERIAL PRIMARY KEY,
  run_id      UUID REFERENCES runs(id) ON DELETE SET NULL,
  text        TEXT NOT NULL,
  intent      TEXT NOT NULL,
  embedding   vector(384) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eval_results (
  id          SERIAL PRIMARY KEY,
  suite_run   TEXT NOT NULL,
  case_id     TEXT NOT NULL,
  passed      BOOLEAN NOT NULL,
  scores      JSONB NOT NULL,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
