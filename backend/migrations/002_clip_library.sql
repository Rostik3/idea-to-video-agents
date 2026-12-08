-- Clip library: every generated clip from every run, with the encoding details that decide whether clips can be joined.
CREATE TABLE IF NOT EXISTS clips (
  id             SERIAL PRIMARY KEY,
  run_id         UUID NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  shot_id        TEXT NOT NULL,
  attempt        INT NOT NULL,
  file_path      TEXT NOT NULL,
  url            TEXT NOT NULL,
  subtitle       TEXT NOT NULL DEFAULT '',
  qc_status      TEXT NOT NULL,
  qc_score       NUMERIC(4,1),
  duration_sec   NUMERIC(8,3) NOT NULL,
  width          INT NOT NULL,
  height         INT NOT NULL,
  -- Codec/size/fps/audio details; clips join losslessly only when these keys are identical.
  encoding       JSONB NOT NULL,
  encoding_key   TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (run_id, shot_id, attempt)
);

-- Videos made by joining clips in the UI. A clip can appear in many joins.
CREATE TABLE IF NOT EXISTS joins (
  id             SERIAL PRIMARY KEY,
  title          TEXT NOT NULL,
  clip_ids       INT[] NOT NULL,
  subtitles      BOOLEAN NOT NULL,
  url            TEXT NOT NULL,
  subtitles_url  TEXT,
  duration_sec   NUMERIC(8,3) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
