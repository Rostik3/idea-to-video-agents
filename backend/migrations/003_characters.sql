-- Soul ID characters: one trained Higgsfield character reference per series character, reused by every run.
-- Characters themselves live in the KB (entities.type = 'character'); this table only holds their Soul ID state.
CREATE TABLE IF NOT EXISTS characters (
  name          TEXT PRIMARY KEY,               -- entities.canonical_name
  -- none -> generating (reference portraits) -> portraits (pick the good ones) -> training -> ready | failed
  status        TEXT NOT NULL DEFAULT 'none',
  -- [{ path, url, remoteUrl }] generated from the KB description; Soul ID trains on the chosen ones
  portraits     JSONB NOT NULL DEFAULT '[]',
  portraits_at  TIMESTAMPTZ,
  reference_id  TEXT,                           -- Higgsfield custom_reference_id once trained
  thumbnail_url TEXT,
  error         TEXT,
  cost_usd      NUMERIC(10, 4) NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
