'use client';

import { useEffect, useState } from 'react';
import { api, type RunSummary, type World } from '@/lib/api';
import { Button, ErrorCard, PageTitle, Skeleton } from '@/components/ui';
import { RunsTable } from '@/components/runs-table';

const FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'you', label: 'Needs you', match: (r: RunSummary) => r.status === 'awaiting_approval' },
  { id: 'running', label: 'Running', match: (r: RunSummary) => r.status === 'running' },
  { id: 'done', label: 'Finished', match: (r: RunSummary) => r.status === 'completed' },
  { id: 'stopped', label: 'Stopped', match: (r: RunSummary) => ['failed', 'cancelled', 'rejected'].includes(r.status) },
] as const;
const PAGE = 25;

/** Every run of the user, filterable by story and status. */
export default function RunsPage() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [world, setWorld] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [shown, setShown] = useState(PAGE);
  const [failed, setFailed] = useState(false);

  const load = () =>
    api<RunSummary[]>('/runs?limit=500')
      .then((r) => {
        setRuns(r);
        setFailed(false);
      })
      .catch(() => setFailed(true));

  useEffect(() => {
    // "N runs" on All stories links here with ?world=<id>.
    setWorld(new URLSearchParams(window.location.search).get('world') ?? '');
    api<World[]>('/worlds').then(setWorlds).catch(() => {});
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  const inWorld = (runs ?? []).filter((r) => !world || r.world_id === world);
  const count = (id: string) => inWorld.filter(FILTERS.find((f) => f.id === id)!.match).length;
  const visible = inWorld.filter(FILTERS.find((f) => f.id === filter)!.match);

  const pickWorld = (id: string) => {
    setWorld(id);
    setShown(PAGE);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('world', id);
    else url.searchParams.delete('world');
    window.history.replaceState(null, '', url);
  };

  return (
    <>
      <PageTitle sub="Every run you've started: where it stopped, what it cost, and what it needs next.">All runs</PageTitle>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="runs-world" className="text-xs text-muted">
            Story
          </label>
          <select id="runs-world" value={world} onChange={(e) => pickWorld(e.target.value)} className="rounded-[10px] border border-line bg-raised px-2.5 py-2">
            <option value="">All stories</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
        </div>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-0.5 rounded-[10px] bg-raised p-[3px] text-[13px] font-semibold">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => (setFilter(f.id), setShown(PAGE))}
              className={`rounded-lg px-2.5 py-1.5 ${filter === f.id ? 'bg-fg text-on-accent' : 'text-soft hover:text-fg'}`}
            >
              {f.label}
              {runs && <span className={`ml-1.5 tabular-nums ${filter === f.id ? 'opacity-60' : 'text-muted'}`}>{count(f.id)}</span>}
            </button>
          ))}
        </div>
      </div>

      {failed && !runs && (
        <ErrorCard
          title="We couldn't load your runs."
          action={
            <Button variant="light" onClick={load}>
              Try again
            </Button>
          }
        >
          Your work is safe. Check your connection and try again.
        </ErrorCard>
      )}
      {!runs && !failed && <Skeleton className="h-[320px]" />}
      {runs && visible.length === 0 && (
        <section className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-line px-6 py-9 text-center">
          <h2 className="text-[17px] font-semibold">{runs.length ? 'No runs match' : 'No runs yet'}</h2>
          <p className="max-w-[420px] leading-normal text-muted">
            {runs.length ? 'Try another story or status.' : 'Runs you start show up here with their status, step and cost.'}
          </p>
        </section>
      )}
      {runs && visible.length > 0 && (
        <section aria-label="Runs" className="flex flex-col gap-3">
          <RunsTable runs={visible.slice(0, shown)} showRunNo />
          {visible.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="self-center rounded-xl bg-raised px-4 py-2.5 font-semibold hover:text-accent">
              Show {Math.min(PAGE, visible.length - shown)} more
            </button>
          )}
        </section>
      )}
    </>
  );
}
