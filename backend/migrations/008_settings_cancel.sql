-- Per-user settings (Settings page). Missing row = defaults.
CREATE TABLE IF NOT EXISTS user_settings (
  owner_id      UUID PRIMARY KEY,
  -- Insights may approve a script for you when you've approved scripts like it unchanged often enough.
  auto_approve  BOOLEAN NOT NULL DEFAULT true,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- "Pause and review": the producer asked to see this run's script even though Insights would approve it.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS review_script BOOLEAN NOT NULL DEFAULT false;

-- MCP tokens act for their owner; the email decides admin rights the same way a sign-in does.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS owner_email TEXT NOT NULL DEFAULT '';

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
