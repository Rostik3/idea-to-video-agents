'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { safeNext } from '../../signin/form';

// A code can be exchanged only once; React's dev double-run of effects must not try twice.
let started = false;

/**
 * Where links from emails land. A magic link from the sign-in form brings `?code=` (PKCE: it works in the
 * browser that asked for it); an invite sent by the admin brings the session in the URL hash.
 */
export function Callback() {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started) return;
    started = true;
    const next = safeNext(params.get('next'));
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const failure = params.get('error_description') ?? hash.get('error_description');

    const finish = async () => {
      if (failure) throw new Error(failure);
      const code = params.get('code');
      if (code) {
        const { error } = await supabase().auth.exchangeCodeForSession(code);
        if (error) throw new Error('This link was opened in a different browser, or it has already been used. Ask for a new one.');
      } else if (hash.get('access_token') && hash.get('refresh_token')) {
        const { error } = await supabase().auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! });
        if (error) throw error;
      } else {
        throw new Error('This sign-in link is incomplete.');
      }
      window.location.replace(next);
    };
    finish().catch((err: Error) => setError(/expired|invalid/i.test(err.message) ? 'This link has expired. Ask for a new one.' : err.message));
  }, [params]);

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3.5">
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Couldn&apos;t sign you in</h1>
        <p className="leading-relaxed text-soft">{error}</p>
        <Link href="/signin" className="rounded-xl bg-accent px-4 py-2.5 font-bold text-on-accent hover:brightness-110">
          Get a new link
        </Link>
      </div>
    );
  }
  return (
    <div role="status" className="flex items-center gap-3 text-soft">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-accent" />
      Signing you in…
    </div>
  );
}
