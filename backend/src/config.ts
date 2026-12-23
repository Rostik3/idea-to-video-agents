const env = (key: string, fallback?: string): string => {
  const value = process.env[key] ?? fallback;
  if (value === undefined) throw new Error(`Missing env var ${key}`);
  return value;
};

export const config = {
  port: Number(env('PORT', '3001')),
  // Legacy local defaults: they match the Docker volumes created under the old StoryForge name.
  databaseUrl: env('DATABASE_URL', 'postgres://storyforge:storyforge@localhost:5433/storyforge'),
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
  neo4j: {
    url: env('NEO4J_URL', 'bolt://localhost:7687'),
    user: env('NEO4J_USER', 'neo4j'),
    password: env('NEO4J_PASSWORD', 'storyforge'),
  },
  /**
   * Browser origins allowed to call the API: APP_URL plus CORS_ORIGINS (comma-separated, e.g. a Vercel preview URL).
   * Requests without an Origin header (MCP clients, curl, webhooks) aren't affected by CORS.
   */
  corsOrigins: [env('APP_URL', 'http://localhost:3000'), ...env('CORS_ORIGINS', '').split(',')]
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),
  models: {
    primary: env('LLM_PRIMARY_MODEL', 'claude-opus-5-5'),
    fallback: env('LLM_FALLBACK_MODEL', 'claude-sonnet-5-5'),
    fast: env('LLM_FAST_MODEL', 'claude-haiku-5-5'),
  },
  media: {
    provider: env('VIDEO_PROVIDER', 'higgsfield'),
    dir: env('MEDIA_DIR', './media'),
    mockFailureRate: Number(env('MOCK_FAILURE_RATE', '0.15')),
  },
  higgsfield: {
    baseUrl: env('HIGGSFIELD_BASE_URL', 'https://api.higgsfield.ai'),
    /** HIGGSFIELD_API_KEY: "KEY_ID:KEY_SECRET" from the Higgsfield dashboard. */
    credentials: env('HIGGSFIELD_API_KEY', ''),
    maxWaitMs: Number(env('HIGGSFIELD_MAX_WAIT_MIN', '20')) * 60_000,
    /**
     * Public HTTPS address of this API (e.g. an ngrok/cloudflared tunnel). When set, Higgsfield calls
     * <PUBLIC_BASE_URL>/webhooks/higgsfield on completion; polling continues as a slower fallback.
     */
    publicBaseUrl: env('PUBLIC_BASE_URL', '').replace(/\/$/, ''),
    /** "whsec_..." signing secret from the Higgsfield console; webhooks are verified with it when set. */
    webhookSecret: env('HIGGSFIELD_WEBHOOK_SECRET', ''),
  },
  /** Default output settings for new episodes; model ids are the keys of VIDEO_MODELS in media/video-models.ts. */
  video: {
    model: env('VIDEO_MODEL', 'seedance-2.5'),
    aspectRatio: env('VIDEO_ASPECT_RATIO', '16:9'),
    resolution: env('VIDEO_RESOLUTION', '480p'),
    /** Length of the whole episode in seconds (the producer can change it on the approval screen). */
    durationSec: Number(env('VIDEO_DURATION_SEC', '10')),
    /** Approve a still first frame per shot before paying for video (the producer can switch it off per run). */
    firstFrames: env('VIDEO_FIRST_FRAMES', 'true') === 'true',
    /** The model's built-in audio: speech for the shot's dialogue (lip-synced by the model), ambient sound and effects. */
    audio: env('VIDEO_AUDIO', 'true') === 'true',
  },
  /** Supabase Auth: users sign in with a magic link; the API verifies their JWT against the project's signing keys. */
  auth: {
    supabaseUrl: env('SUPABASE_URL', '').replace(/\/$/, ''),
    /** sb_secret_...: server-only. Sends invites and creates the admin account. */
    secretKey: env('SUPABASE_SECRET_KEY', ''),
    /** The admin account: approves access requests and owns everything made before accounts existed. */
    adminEmail: env('ADMIN_EMAIL', '').trim().toLowerCase(),
    /** Where the web app runs; invite and sign-in links return to <APP_URL>/auth/callback. */
    appUrl: env('APP_URL', 'http://localhost:3000').replace(/\/$/, ''),
  },
  qc: {
    threshold: Number(env('QC_THRESHOLD', '7')),
    maxAttempts: Number(env('QC_MAX_ATTEMPTS', '2')),
    forceFirstFail: env('QC_FORCE_FIRST_FAIL', 'false') === 'true',
  },
};
