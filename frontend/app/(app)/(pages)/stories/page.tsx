'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type RunSummary, type World } from '@/lib/api';
import { Arrow, Button, ErrorCard, PageTitle, Skeleton } from '@/components/ui';
import { StoryCard } from '@/components/story-card';

interface Clip {
  run_id: string;
  url: string;
}

/** Every story world of the user, most recently active first. */
export default function StoriesPage() {
  const [worlds, setWorlds] = useState<World[] | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [cast, setCast] = useState<Record<string, string[]>>({});
  const [failed, setFailed] = useState(false);

  const load = () => {
    setFailed(false);
    api<World[]>('/worlds')
      .then((list) => {
        setWorlds(list);
        for (const w of list)
          api<{ characters: { name: string }[] }>(`/characters?world=${encodeURIComponent(w.id)}`)
            .then((r) => setCast((c) => ({ ...c, [w.id]: r.characters.map((x) => x.name) })))
            .catch(() => {});
      })
      .catch(() => setFailed(true));
    api<RunSummary[]>('/runs?limit=500').then(setRuns).catch(() => {});
    api<Clip[]>('/clips').then(setClips).catch(() => {});
  };
  useEffect(load, []);

  const worldOfRun = new Map(runs.map((r) => [r.id, r.world_id]));
  const posterOf = (id: string) => clips.find((c) => worldOfRun.get(c.run_id) === id)?.url;
  const lastRunOf = (id: string) => runs.find((r) => r.world_id === id);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle sub="Every story you've started. Each keeps its own canon, characters and memory.">All stories</PageTitle>
        <Link href="/studio" className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 font-bold text-on-accent hover:brightness-110">
          New story
          <Arrow />
        </Link>
      </div>
      {failed && (
        <ErrorCard
          title="We couldn't load your stories."
          action={
            <Button variant="light" onClick={load}>
              Try again
            </Button>
          }
        >
          Your work is safe. Check your connection and try again.
        </ErrorCard>
      )}
      {!worlds && !failed && (
        <div aria-busy="true" aria-label="Loading stories" className="grid grid-cols-[repeat(auto-fill,minmax(min(400px,100%),1fr))] gap-3.5">
          <Skeleton className="h-[220px]" />
          <Skeleton className="h-[220px]" />
        </div>
      )}
      {worlds && worlds.length === 0 && (
        <section className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-line px-6 py-9 text-center">
          <h2 className="text-[17px] font-semibold">No stories yet</h2>
          <p className="max-w-[420px] leading-normal text-muted">Write an idea on Home and we&apos;ll build its world.</p>
        </section>
      )}
      {worlds && worlds.length > 0 && (
        <section aria-label="Stories" className="grid grid-cols-[repeat(auto-fill,minmax(min(400px,100%),1fr))] gap-3.5">
          {worlds.map((w) => (
            <StoryCard key={w.id} world={w} last={lastRunOf(w.id)} posterUrl={posterOf(w.id)} cast={cast[w.id] ?? []} premise />
          ))}
        </section>
      )}
    </>
  );
}
