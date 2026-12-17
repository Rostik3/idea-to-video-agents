'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { clock } from '@/lib/format';
import { money } from '@/components/ui';

/** Breadcrumb, the screen's title, elapsed time and cost so far, then the pipeline. */
export function RunHeader({
  crumbs,
  title,
  startedAt,
  endedAt,
  live,
  costUsd,
  actions,
  children,
}: {
  crumbs: { label: string; href?: string }[];
  title: string;
  startedAt?: string;
  /** When the run stopped moving; elapsed keeps counting while it's live. */
  endedAt?: string;
  live: boolean;
  costUsd?: number;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  const start = startedAt ? new Date(startedAt).getTime() : null;
  const end = live || !endedAt ? now : new Date(endedAt).getTime();

  return (
    <section aria-label="Run" className="flex flex-col gap-2.5 border-b border-raised px-7 pt-5.5 pb-1.5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 text-[13px] text-muted">
            {crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="flex gap-1.5">
                {i > 0 && <span aria-hidden="true">/</span>}
                {c.href ? (
                  <Link href={c.href} className="text-soft hover:text-accent">
                    {c.label}
                  </Link>
                ) : (
                  <span>{c.label}</span>
                )}
              </span>
            ))}
          </nav>
          <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em]">{title}</h1>
        </div>
        <div className="flex items-end gap-5.5 tabular-nums">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-muted">Elapsed</span>
            <span className="text-xl font-semibold">{start ? clock(end - start) : '—'}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-muted">Cost so far</span>
            <span className="text-xl font-semibold">{costUsd == null ? '—' : money(costUsd)}</span>
          </div>
          {actions}
        </div>
      </div>
      {children}
    </section>
  );
}
