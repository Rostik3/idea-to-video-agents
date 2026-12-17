'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Logo } from '@/components/ui';

const NAV = [
  { href: '/studio', label: 'Home', match: ['/studio', '/runs'] },
  { href: '/clips', label: 'Clips', match: ['/clips'] },
  { href: '/characters', label: 'Characters', match: ['/characters'] },
  { href: '/knowledge', label: 'Knowledge', match: ['/knowledge'] },
  { href: '/insights', label: 'Insights', match: ['/insights'] },
  { href: '/evals', label: 'Evals', match: ['/evals'] },
];

/** The app's top bar: logo, sections, and a warning when the API renders placeholder video for free. */
export function AppHeader() {
  const path = usePathname();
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
        {NAV.map((n) => {
          const on = n.match.some((m) => path === m || path.startsWith(`${m}/`));
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={on ? 'page' : undefined}
              className={`rounded-[10px] px-3 py-2 transition-colors ${on ? 'bg-raised text-fg' : 'text-soft hover:text-fg'}`}
            >
              {n.label}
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
      </div>
    </header>
  );
}
