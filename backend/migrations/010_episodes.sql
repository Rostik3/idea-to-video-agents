-- Episode numbers and titles, and per-user run numbers ("The Lantern Keepers / Episode 4 / Run #12").
-- run_no: the user's own run counter, given when a run starts.
-- episode: the episode's place in its world, given when the run completes (failed or abandoned runs leave no gap).
-- title: the script's title, kept here so lists don't have to read checkpoints.
-- Re-runnable: the backfills only touch rows that are still empty.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS run_no INT;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS episode INT;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS title TEXT;

UPDATE runs r SET run_no = n.no
FROM (SELECT id, row_number() OVER (PARTITION BY owner_id ORDER BY created_at, id) AS no FROM runs) n
WHERE r.id = n.id AND r.run_no IS NULL
  AND NOT EXISTS (SELECT 1 FROM runs x WHERE x.owner_id = r.owner_id AND x.run_no IS NOT NULL);

UPDATE runs r SET episode = n.no
FROM (SELECT id, row_number() OVER (PARTITION BY world_id ORDER BY created_at, id) AS no
      FROM runs WHERE status = 'completed' AND world_id IS NOT NULL) n
WHERE r.id = n.id AND r.episode IS NULL
  AND NOT EXISTS (SELECT 1 FROM runs x WHERE x.world_id = r.world_id AND x.episode IS NOT NULL);

CREATE INDEX IF NOT EXISTS runs_owner_no_idx ON runs (owner_id, run_no);
CREATE INDEX IF NOT EXISTS runs_world_episode_idx ON runs (world_id, episode);
