-- Accounts: every world, run, clip and stitch belongs to one user, and each user sees only their own.
-- owner_id is the Supabase auth user id (auth.users.id). No foreign key yet: auth.users exists only on Supabase,
-- and this file must also apply to the local Postgres. Rows left NULL (everything made before accounts)
-- are given to the admin account on its first sign-in.
-- Written to be re-runnable (npm run migrate applies every file each time).

ALTER TABLE worlds ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS worlds_owner_idx ON worlds (owner_id);

ALTER TABLE runs ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS runs_owner_idx ON runs (owner_id, created_at DESC);

ALTER TABLE clips ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS clips_owner_idx ON clips (owner_id);

ALTER TABLE joins ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS joins_owner_idx ON joins (owner_id);

-- Characters, documents, entities and memories belong to a world, so they follow the world's owner.

-- Invite requests from the landing page; an admin approves or declines them.
CREATE TABLE IF NOT EXISTS access_requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  what        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS access_requests_status_idx ON access_requests (status, created_at DESC);

-- Per-user MCP tokens (created and revoked in Settings). Only a SHA-256 hash of the token is stored.
CREATE TABLE IF NOT EXISTS api_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     UUID NOT NULL,
  name         TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  last4        TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS api_tokens_owner_idx ON api_tokens (owner_id);
