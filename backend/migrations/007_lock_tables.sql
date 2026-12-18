-- On Supabase every table in the public schema is reachable through its REST API with the publishable key,
-- which ships in the browser. The browser never reads tables directly (all data goes through the backend,
-- which connects as the database owner and bypasses RLS), so RLS is enabled with no policies: REST sees nothing.
-- Covers tables created outside these files too (the LangGraph checkpointer's). Harmless on local Postgres.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
