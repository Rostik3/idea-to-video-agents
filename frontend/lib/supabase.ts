import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/**
 * Browser-only Supabase client, used for sign-in alone: all data goes through the API, which checks the
 * access token. The session lives in localStorage and is refreshed automatically.
 * Links from emails are handled by /auth/callback itself, so the client doesn't read the URL.
 */
export function supabase() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local');
    client = createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } });
  }
  return client;
}

/** The current access token, refreshed if it's about to expire; null when signed out. */
export async function accessToken() {
  if (typeof window === 'undefined') return null;
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? null;
}

/** Sends the visitor to sign in, coming back to the current page afterwards. */
export function goToSignIn() {
  const next = window.location.pathname + window.location.search;
  window.location.replace(`/signin?next=${encodeURIComponent(next)}`);
}
