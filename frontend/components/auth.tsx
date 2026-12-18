'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { API, api, type Me } from '@/lib/api';
import { Button, ErrorCard } from '@/components/ui';
import { goToSignIn, supabase } from '@/lib/supabase';

const MeContext = createContext<{ me: Me; reload: () => void } | null>(null);

/** The signed-in user (inside the app, under AuthGate). */
export function useMe() {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error('useMe() outside <AuthGate>');
  return ctx;
}

/**
 * Wraps the working app: nothing renders until there is a session, and a visitor without one is sent to
 * sign in and brought back afterwards. Signing out in another tab signs this one out too.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    api<Me>('/me')
      .then((m) => {
        setMe(m);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    let alive = true;
    supabase()
      .auth.getSession()
      .then(({ data }) => {
        if (!alive) return;
        if (!data.session) goToSignIn();
        else reload();
      });
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') goToSignIn();
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [reload]);

  if (!me && failed) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <ErrorCard title="Can't reach the studio" action={<Button variant="light" onClick={reload} className="self-start">Try again</Button>}>
          The API at {API} isn&apos;t answering. Check that it&apos;s running, then try again.
        </ErrorCard>
      </div>
    );
  }
  if (!me) {
    return (
      <div role="status" aria-label="Loading" className="grid min-h-screen place-items-center">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" />
      </div>
    );
  }
  return <MeContext.Provider value={{ me, reload }}>{children}</MeContext.Provider>;
}

export async function signOut() {
  await supabase().auth.signOut();
  window.location.replace('/');
}
