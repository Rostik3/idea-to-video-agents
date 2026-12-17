'use client';

import { useEffect, useRef, useState } from 'react';
import { API } from '@/lib/api';
import { Check } from '@/components/ui';

/** A muted looping clip that stays still for people who ask for reduced motion. */
export function LoopVideo({ src, poster, className, label }: { src: string; poster?: string; className?: string; label?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => (media.matches ? video.pause() : void video.play().catch(() => {}));
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    />
  );
}

/** Copies a code sample to the clipboard. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        })
      }
      className="rounded-lg bg-raised px-2.5 py-1 font-sans font-semibold text-fg hover:text-accent"
    >
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Invite request. Posts to the API's /access-requests; the request is kept on the page if it can't be sent,
 * so nothing typed is lost.
 */
export function AccessForm() {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [what, setWhat] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [touched, setTouched] = useState(false);
  const invalid = touched && !EMAIL.test(email.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!EMAIL.test(email.trim())) return;
    setState('sending');
    try {
      const res = await fetch(`${API}/access-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), name: name.trim(), what: what.trim() }),
      });
      setState(res.ok ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  };

  if (state === 'sent') {
    return (
      <div role="status" className="flex flex-col items-start gap-3.5 px-1 py-3">
        <span aria-hidden="true" className="grid h-[52px] w-[52px] place-items-center rounded-2xl bg-accent text-on-accent">
          <Check size={26} />
        </span>
        <strong className="font-display text-3xl tracking-[-0.03em]">You&apos;re on the list.</strong>
        <span className="text-base leading-relaxed text-soft">
          We&apos;ll email <strong className="text-fg">{email.trim()}</strong> when your invite is ready.
        </span>
      </div>
    );
  }

  const field = 'rounded-xl border bg-panel px-3.5 py-3 text-base text-fg';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {state === 'failed' && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-tally-wash px-3.5 py-3 text-sm leading-snug text-[#ffc2cd]">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF6B85" strokeWidth="2.4" strokeLinecap="round" className="mt-px shrink-0">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v6M12 16.5v.5" />
          </svg>
          Your request wasn&apos;t sent. Check your connection and try again.
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="f-email" className="text-sm font-semibold">
          Email
        </label>
        <input
          id="f-email"
          type="email"
          autoComplete="email"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => email && setTouched(true)}
          placeholder="you@studio.com"
          aria-invalid={invalid}
          aria-describedby={invalid ? 'f-email-err' : undefined}
          className={`${field} ${invalid ? 'border-tally' : 'border-line'}`}
        />
        {invalid && (
          <span id="f-email-err" className="text-[13px] text-tally-soft">
            Enter a valid email address.
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="f-name" className="text-sm font-semibold">
          Name
        </label>
        <input id="f-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={`${field} border-line`} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="f-what" className="text-sm font-semibold">
          What do you want to make?
        </label>
        <textarea
          id="f-what"
          rows={3}
          value={what}
          onChange={(e) => setWhat(e.target.value)}
          placeholder="A weekly vertical series about…"
          className={`${field} resize-y border-line`}
        />
      </div>
      <button type="submit" disabled={state === 'sending'} className="rounded-[14px] bg-accent p-[15px] text-base font-bold text-on-accent hover:brightness-110 disabled:opacity-60">
        {state === 'sending' ? 'Sending…' : 'Request access'}
      </button>
    </form>
  );
}
