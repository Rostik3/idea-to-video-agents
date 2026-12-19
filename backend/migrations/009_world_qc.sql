-- Quality check per story world (Settings). NULL = the server default (QC_THRESHOLD / QC_MAX_ATTEMPTS).
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS qc_threshold NUMERIC(3, 1);
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS qc_max_attempts INT;
-- Optional: QC compares each shot with its character's Soul ID portraits; a face that doesn't match is regenerated.
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS soul_check BOOLEAN NOT NULL DEFAULT false;
