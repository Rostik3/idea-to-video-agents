-- Story worlds: every story lives in its own world, and the knowledge base (documents, chunks, entities, graph),
-- long-term memory and Soul ID characters are scoped to it, so stories never mix.
-- A new idea creates a new world (its bible is written by the world_builder agent); a run can also continue an existing one.
-- Written to be re-runnable (npm run migrate applies every file each time).
CREATE TABLE IF NOT EXISTS worlds (
  id          TEXT PRIMARY KEY,                 -- slug, e.g. 'lantern-keepers'
  title       TEXT NOT NULL,
  premise     TEXT NOT NULL DEFAULT '',
  style       TEXT NOT NULL,                    -- visual style used in every image/video prompt
  source_run  UUID,                             -- the run whose idea created this world (NULL for seeded worlds)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Everything that existed before worlds belongs to the seeded series.
INSERT INTO worlds (id, title, premise, style) VALUES (
  'lantern-keepers', 'The Lantern Keepers',
  'In the foggy harbour town of Saltmere every lantern holds a memory; the Vance siblings and their robot fox keep the Grey Tide away.',
  'warm hand-painted 2D animation'
) ON CONFLICT (id) DO NOTHING;

-- ADD COLUMN ... DEFAULT fills existing rows; dropping the default afterwards makes new rows state their world explicitly.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS world_id TEXT NOT NULL DEFAULT 'lantern-keepers' REFERENCES worlds(id) ON DELETE CASCADE;
ALTER TABLE documents ALTER COLUMN world_id DROP DEFAULT;
CREATE INDEX IF NOT EXISTS documents_world_idx ON documents (world_id);

ALTER TABLE entities ADD COLUMN IF NOT EXISTS world_id TEXT NOT NULL DEFAULT 'lantern-keepers' REFERENCES worlds(id) ON DELETE CASCADE;
ALTER TABLE entities ALTER COLUMN world_id DROP DEFAULT;
-- The same name can exist in two worlds (two different "Max"es); unique only within a world.
ALTER TABLE entities DROP CONSTRAINT IF EXISTS entities_canonical_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS entities_world_name_idx ON entities (world_id, canonical_name);

ALTER TABLE memories ADD COLUMN IF NOT EXISTS world_id TEXT NOT NULL DEFAULT 'lantern-keepers' REFERENCES worlds(id) ON DELETE CASCADE;
ALTER TABLE memories ALTER COLUMN world_id DROP DEFAULT;

-- NULL while a new story's world is still being built.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS world_id TEXT DEFAULT 'lantern-keepers' REFERENCES worlds(id) ON DELETE SET NULL;
ALTER TABLE runs ALTER COLUMN world_id DROP DEFAULT;

ALTER TABLE characters ADD COLUMN IF NOT EXISTS world_id TEXT NOT NULL DEFAULT 'lantern-keepers' REFERENCES worlds(id) ON DELETE CASCADE;
ALTER TABLE characters ALTER COLUMN world_id DROP DEFAULT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.key_column_usage
    WHERE table_name = 'characters' AND constraint_name = 'characters_pkey' AND column_name = 'world_id'
  ) THEN
    ALTER TABLE characters DROP CONSTRAINT IF EXISTS characters_pkey;
    ALTER TABLE characters ADD PRIMARY KEY (world_id, name);
  END IF;
END $$;
