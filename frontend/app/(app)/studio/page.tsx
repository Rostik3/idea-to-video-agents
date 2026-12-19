'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { API, api, type RunSummary, type World } from '@/lib/api';
import { loadPrefs, savePrefs, videoOptions, type ModelOption } from '@/lib/video';
import { Arrow, Button, PageTitle, Skeleton } from '@/components/ui';
import { RunsTable } from '@/components/runs-table';
import { StoryCard } from '@/components/story-card';

const NEW = '';
const SAMPLE_WORLD = 'lantern-keepers';
const MAX_IDEA = 1500;
const SHAPES = ['9:16', '16:9', '1:1'];

interface Clip {
  id: number;
  run_id: string;
  url: string;
  created_at: string;
}

export default function Home() {
  const router = useRouter();
  const ideaRef = useRef<HTMLTextAreaElement>(null);
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [cast, setCast] = useState<Record<string, string[]>>({});
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loadError, setLoadError] = useState(false);

  const [idea, setIdea] = useState('');
  const [world, setWorld] = useState(NEW);
  const [model, setModel] = useState('');
  const [shape, setShape] = useState('9:16');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<RunSummary[]>('/runs')
      .then((r) => {
        setRuns(r);
        setLoadError(false);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    api<World[]>('/worlds')
      .then((list) => {
        setWorlds(list);
        // "Continue story" links here with ?world=<id>.
        const params = new URLSearchParams(window.location.search);
        const fromUrl = params.get('world');
        if (fromUrl && list.some((w) => w.id === fromUrl)) setWorld(fromUrl);
        // "Edit idea" after the guardrail stopped a run links here with ?idea=<text>.
        const ideaFromUrl = params.get('idea');
        if (ideaFromUrl) setIdea(ideaFromUrl.slice(0, MAX_IDEA));
        for (const w of list.slice(0, 3)) {
          api<{ characters: { name: string }[] }>(`/characters?world=${encodeURIComponent(w.id)}`)
            .then((r) => setCast((c) => ({ ...c, [w.id]: r.characters.map((x) => x.name) })))
            .catch(() => {});
        }
      })
      .catch(() => {});
    api<Clip[]>('/clips').then(setClips).catch(() => {});
    videoOptions()
      .then((o) => {
        setModels(o.models);
        const prefs = loadPrefs();
        setModel(o.models.some((m) => m.id === prefs.model) ? prefs.model! : o.defaults.model);
        setShape(prefs.aspectRatio ?? o.defaults.aspectRatio);
      })
      .catch(() => {});
    return () => clearInterval(t);
  }, [load]);

  const pickWorld = (id: string) => {
    setWorld(id);
    ideaRef.current?.focus();
    ideaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const start = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!idea.trim() || busy) return;
    setBusy(true);
    setError(null);
    savePrefs({ model, aspectRatio: shape });
    try {
      const { id } = await api<{ id: string }>('/runs', { method: 'POST', body: JSON.stringify({ idea, world: world || null }) });
      router.push(`/runs/${id}`);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  const editIdea = (r: RunSummary) => {
    setIdea(r.idea);
    setWorld(r.world_id ?? NEW);
    ideaRef.current?.focus();
  };

  const worldOfRun = new Map((runs ?? []).map((r) => [r.id, r.world_id]));
  const posterOf = (worldId: string) => clips.find((c) => worldOfRun.get(c.run_id) === worldId);
  const lastRunOf = (worldId: string) => (runs ?? []).find((r) => r.world_id === worldId);
  const selectedModel = models.find((m) => m.id === model);
  const shapes = SHAPES.filter((s) => !selectedModel?.aspectRatios || selectedModel.aspectRatios.includes(s));
  const sample = worlds.find((w) => w.id === SAMPLE_WORLD);
  const empty = runs !== null && runs.length === 0;
  const continuing = worlds.find((w) => w.id === world);

  return (
    <main className="mx-auto flex max-w-[1280px] flex-col gap-9 px-7 pt-9 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle sub="Continue a story, or start a new one from an idea.">What happens next?</PageTitle>
        {worlds.length > 0 && (
          <Link href="/stories" className="inline-flex items-center gap-2 rounded-xl border border-line px-3.5 py-2.5 font-semibold hover:border-line-strong">
            All stories
            <Arrow />
          </Link>
        )}
      </div>

      {loadError && runs === null && (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-tally-line bg-[#2a0e16] px-5.5 py-5">
          <div className="flex items-start gap-3">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B85" strokeWidth="2.2" strokeLinecap="round" className="shrink-0">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v6M12 16.5v.5" />
            </svg>
            <div className="flex flex-col gap-1">
              <strong className="text-[15px]">We couldn&apos;t load your stories.</strong>
              <span className="text-[#e8b4bf]">Your work is safe. Check that the API is running at {API}, then try again.</span>
            </div>
          </div>
          <Button variant="light" onClick={load}>
            Try again
          </Button>
        </section>
      )}

      {runs === null && !loadError && (
        <section aria-label="Loading your stories" aria-busy="true" className="grid grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] gap-3.5">
          <Skeleton className="h-[200px]" />
          <Skeleton className="h-[200px]" />
          <Skeleton className="h-[200px]" />
        </section>
      )}

      {empty && (
        <section aria-label="Welcome" className="flex flex-col gap-2.5 rounded-3xl border border-line bg-panel p-7">
          <h2 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Your first story starts here.</h2>
          <p className="max-w-[680px] text-base leading-relaxed text-soft">
            Write an idea below and we&apos;ll build its world{sample ? ', or open the sample world to see how a finished series fits together' : ''}. Nothing
            paid runs until you approve the script.
          </p>
        </section>
      )}

      {runs && worlds.length > 0 && (
        <section aria-label="Continue a story" className="grid grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] gap-3.5">
          {worlds.slice(0, 3).map((w) => (
            <StoryCard key={w.id} world={w} last={lastRunOf(w.id)} posterUrl={posterOf(w.id)?.url} cast={cast[w.id] ?? []} onWrite={pickWorld} />
          ))}
        </section>
      )}

      <section aria-label="Start something new" className="flex flex-wrap items-stretch gap-3.5">
        <form
          onSubmit={start}
          className={`flex min-w-0 flex-[999_1_560px] flex-col gap-3.5 rounded-[22px] border bg-panel p-5 ${empty ? 'border-accent' : 'border-line'}`}
        >
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="idea" className="font-display text-xl font-bold tracking-[-0.02em]">
              {continuing ? `Next episode of ${continuing.title}` : 'New idea'}
            </label>
            <span className="text-[13px] text-muted tabular-nums">
              {idea.length} / {MAX_IDEA}
            </span>
          </div>
          <textarea
            ref={ideaRef}
            id="idea"
            name="idea"
            rows={4}
            maxLength={MAX_IDEA}
            autoComplete="off"
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) start();
            }}
            placeholder={
              continuing
                ? 'What happens in this episode? Who is in it, and what changes?'
                : "A few sentences: who it's about, what happens, the mood. For example: a night-shift dock worker finds a crate that keeps arriving empty."
            }
            className="resize-y rounded-[14px] border border-line bg-bg p-3.5 text-base leading-normal focus:border-accent"
          />
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="world" className="text-xs text-muted">
                World
              </label>
              <select id="world" value={world} onChange={(e) => setWorld(e.target.value)} className="rounded-[10px] border border-line bg-raised px-2.5 py-2">
                <option value={NEW}>New world</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title}
                  </option>
                ))}
              </select>
            </div>
            {shapes.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted">Aspect ratio</span>
                <div role="group" aria-label="Aspect ratio" className="flex gap-0.5 rounded-[10px] bg-raised p-[3px] text-[13px] font-semibold">
                  {shapes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={shape === s}
                      onClick={() => setShape(s)}
                      className={`rounded-lg px-2.5 py-1.5 ${shape === s ? 'bg-fg text-on-accent' : 'text-soft hover:text-fg'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {models.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="model" className="text-xs text-muted">
                  Model
                </label>
                <select id="model" value={model} onChange={(e) => setModel(e.target.value)} className="rounded-[10px] border border-line bg-raised px-2.5 py-2">
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              disabled={!idea.trim() || busy}
              className="ml-auto inline-flex items-center gap-2 rounded-xl bg-accent px-4.5 py-3 text-[15px] font-bold text-on-accent hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? 'Starting…' : 'Start writing'}
              <Arrow />
            </button>
          </div>
          {error ? (
            <span role="alert" className="text-xs text-tally-soft">
              {error}
            </span>
          ) : (
            <span className="text-xs text-muted">
              A guardrail checks the idea first. Writing is free to review; nothing paid runs until you approve the script. Model and aspect ratio can still change at
              script review.
            </span>
          )}
        </form>

        {sample && (
          <aside className="flex flex-[1_1_300px] gap-3.5 rounded-[22px] border border-lime-line bg-lime-wash p-5">
            <div className="relative aspect-[9/16] w-[88px] shrink-0 overflow-hidden rounded-xl bg-[#22301c]">
              <img src="/images/ep-2.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold tracking-[0.08em] text-accent uppercase">Sample world</span>
              <strong className="font-display text-xl tracking-[-0.02em]">{sample.title}</strong>
              <span className="leading-snug text-[#d4dad0]">
                See a finished world bible and its canon, then write episode {sample.episodes + 1} yourself.
              </span>
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => pickWorld(sample.id)} className="rounded-[10px] bg-accent px-3.5 py-2 font-bold text-on-accent hover:brightness-110">
                  Start from sample
                </button>
                <Link href={`/knowledge?world=${sample.id}`} className="rounded-[10px] bg-lime-deep px-3.5 py-2 font-semibold text-[#e6f5b8]">
                  Open canon
                </Link>
              </div>
            </div>
          </aside>
        )}
      </section>

      {runs && runs.length > 0 && (
        <section aria-labelledby="runs-h" className="flex flex-col gap-3.5">
          <div className="flex items-end justify-between gap-4">
            <h2 id="runs-h" className="font-display text-[22px] font-bold tracking-[-0.02em]">
              Recent runs
            </h2>
            <Link href="/runs" className="text-[13px] font-semibold text-soft hover:text-accent">
              All runs
            </Link>
          </div>
          <RunsTable runs={runs.slice(0, 10)} onEdit={editIdea} />
        </section>
      )}

      {empty && (
        <section aria-labelledby="noruns-h" className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-line px-6 py-9 text-center">
          <h2 id="noruns-h" className="text-[17px] font-semibold">
            No runs yet
          </h2>
          <p className="max-w-[420px] leading-normal text-muted">Runs you start show up here with their status, step and cost.</p>
        </section>
      )}
    </main>
  );
}
