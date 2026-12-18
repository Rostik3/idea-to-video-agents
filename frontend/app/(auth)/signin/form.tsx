'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Check } from '@/components/ui';
import { supabase } from '@/lib/supabase';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Only same-site paths, so a crafted ?next= can't send people elsewhere after signing in. */
export const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/studio');

/** Email -> magic link. Sign-up is closed: only invited people (and the admin) get a link. */
export function SignInForm() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<{ text: string; access?: boolean } | null>(params.get('error') ? { text: params.get('error')! } : null);

  // Already signed in: straight to the studio.
  useEffect(() => {
    supabase()
      .auth.getSession()
      .then(({ data }) => data.session && window.location.replace(next));
  }, [next]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) return setError({ text: 'Enter a valid email address.' });
    setError(null);
    setState('sending');
    const { error } = await supabase().auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (!error) return setState('sent');
    setState('idle');
    if (/signup|not allowed|not found|otp_disabled/i.test(`${error.code} ${error.message}`)) {
      setError({ text: "This email doesn't have access yet.", access: true });
    } else if (/rate limit|too many|security purposes/i.test(error.message)) {
      setError({ text: 'Too many sign-in emails. Wait a minute, then try again.' });
    } else {
      setError({ text: "We couldn't send the link. Try again in a moment." });
    }
  };

  if (state === 'sent') {
    return (
      <div role="status" className="flex flex-col items-start gap-3.5">
        <span aria-hidden="true" className="grid h-[52px] w-[52px] place-items-center rounded-2xl bg-accent text-on-accent">
          <Check size={26} />
        </span>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Check your email</h1>
        <p className="leading-relaxed text-soft">
          We sent a sign-in link to <strong className="text-fg">{email.trim()}</strong>. Open it in this browser to sign in.
        </p>
        <button type="button" onClick={() => setState('idle')} className="text-sm font-semibold text-accent hover:underline">
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.04em]">Sign in</h1>
        <p className="leading-relaxed text-soft">We&apos;ll email you a link. No password needed.</p>
      </div>
      {error && (
        <div role="alert" className="rounded-xl bg-tally-wash px-3.5 py-3 text-sm leading-snug text-[#ffc2cd]">
          {error.text}{' '}
          {error.access && (
            <Link href="/#access" className="font-semibold text-fg underline">
              Request access
            </Link>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="signin-email" className="text-sm font-semibold">
          Email
        </label>
        <input
          id="signin-email"
          type="email"
          autoComplete="email"
          autoFocus
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@studio.com"
          className="rounded-xl border border-line bg-bg px-3.5 py-3 text-base text-fg"
        />
      </div>
      <Button type="submit" disabled={state === 'sending'} className="justify-center py-3">
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </Button>
      <p className="text-sm text-muted">
        No account?{' '}
        <Link href="/#access" className="font-semibold text-soft hover:text-accent">
          Request access
        </Link>
      </p>
    </form>
  );
}
