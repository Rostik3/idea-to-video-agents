'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Logo } from '@/components/ui';
import { signOut, useMe } from '@/components/auth';

const NAV = [
  { href: '/studio', label: 'Home', match: ['/studio', '/runs', '/stories'] },
  { href: '/clips', label: 'Clips', match: ['/clips'] },
  { href: '/characters', label: 'Characters', match: ['/characters'] },
  { href: '/knowledge', label: 'Knowledge', match: ['/knowledge'] },
  { href: '/insights', label: 'Insights', match: ['/insights'] },
  { href: '/evals', label: 'Evals', match: ['/evals'], admin: true },
  { href: '/admin', label: 'Admin', match: ['/admin'], admin: true },
];

/** The app's top bar: logo, sections, the account menu, and a warning when the API renders placeholder video for free. */
export function AppHeader() {
  const path = usePathname();
  const { me } = useMe();
  const [mock, setMock] = useState(false);

  useEffect(() => {
    api<{ videoProvider: string }>('/health')
      .then((h) => setMock(h.videoProvider === 'mock'))
      .catch(() => {});
  }, []);

  return (
    <header className="flex flex-wrap items-center gap-6 border-b border-raised bg-bg px-7 py-3 text-sm">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-10 focus:rounded-lg focus:bg-panel focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Link href="/studio" className="flex items-center gap-2.5">
        <Logo size={28} />
        <span className="font-display text-[21px] font-extrabold tracking-[-0.04em]">imastudio</span>
      </Link>
      <nav aria-label="App" className="flex flex-wrap gap-1 font-medium">
        {NAV.filter((n) => !n.admin || me.admin).map((n) => {
          const on = n.match.some((m) => path === m || path.startsWith(`${m}/`));
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={on ? 'page' : undefined}
              className={`rounded-[10px] px-3 py-2 transition-colors ${on ? 'bg-raised text-fg' : 'text-soft hover:text-fg'}`}
            >
              {n.label}
              {n.href === '/admin' && me.pendingRequests > 0 && (
                <span aria-label={`${me.pendingRequests} waiting`} className="ml-1.5 rounded-full bg-accent px-1.5 py-px text-[11px] font-bold text-on-accent">
                  {me.pendingRequests}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex flex-wrap items-center gap-3.5">
        {mock && (
          <span
            title="VIDEO_PROVIDER=mock: frames and clips are rendered locally as placeholder cards, so no video is paid for."
            className="rounded-lg border border-dashed border-caution px-2.5 py-1 text-xs font-bold tracking-[0.04em] text-caution"
          >
            MOCK MODE
          </span>
        )}
        <AccountMenu email={me.email} />
      </div>
    </header>
  );
}

/** Avatar with the account's email and Sign out. */
function AccountMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="grid h-9 w-9 place-items-center rounded-full bg-raised font-display text-[15px] font-extrabold text-accent uppercase hover:bg-line"
      >
        {email.slice(0, 1)}
      </button>
      {open && (
        <div role="menu" className="absolute top-11 right-0 z-20 flex w-64 flex-col gap-1 rounded-2xl border border-line bg-panel p-2 shadow-xl">
          <span className="truncate px-3 py-2 text-[13px] text-muted">{email}</span>
          <Link href="/settings" role="menuitem" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2 font-semibold hover:bg-raised">
            Settings
          </Link>
          <button type="button" role="menuitem" onClick={() => void signOut()} className="rounded-xl px-3 py-2 text-left font-semibold hover:bg-raised">
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
