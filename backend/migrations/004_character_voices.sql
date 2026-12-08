-- One canonical voice description per character, written into every clip's audio prompt so a character
-- sounds the same in every shot and episode (each clip's audio is generated separately by the video model).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS voice TEXT;
