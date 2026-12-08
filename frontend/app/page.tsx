'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, type RunSummary, type World } from '@/lib/api';
import { Badge, Button } from '@/components/ui';

/** Example ideas for a new story, and for continuing the seeded series. */
const NEW_STORY_EXAMPLES = [
  'A shy cloud who is afraid of heights has to deliver the first rain of spring to a desert village.',
  'Two rival food-truck robots must team up when a storm knocks out the night market.',
  "A lighthouse keeper's cat discovers the lamp has been talking to whales.",
];
const SERIES_EXAMPLES = [
  'Pip has to carry an important lantern across the harbour to the lighthouse during a storm.',
  "The Grey Tide steals Grandma Ada's oldest memory and the siblings have to get it back.",
  'Theo hears a lantern at the Fog Market whispering a secret about Captain Wren.',
];
const NEW = '';

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Studio() {
  const router = useRouter();
  const [idea, setIdea] = useState('');
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [worlds, setWorlds] = useState<World[]>([]);
  // '' = a new story with its own world (the default); otherwise continue that world.
  const [world, setWorld] = useState(NEW);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => api<RunSummary[]>('/runs').then(setRuns).catch((e) => setError(`Can't reach the API: ${String(e)}. Is the backend running?`));
    load();
    api<World[]>('/worlds')
      .then((list) => {
        setWorlds(list);
        // "Make another clip in this story" links here with ?world=<id>.
        const fromUrl = new URLSearchParams(window.location.search).get('world');
        if (fromUrl && list.some((w) => w.id === fromUrl)) setWorld(fromUrl);
      })
      .catch(() => {});
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>('/runs', { method: 'POST', body: JSON.stringify({ idea, world: world || null }) });
      router.push(`/runs/${id}`);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const continuing = worlds.find((w) => w.id === world);
  const examples = continuing ? (continuing.id === 'lantern-keepers' ? SERIES_EXAMPLES : []) : NEW_STORY_EXAMPLES;

  return (
    <div className="space-y-12">
      <section aria-labelledby="new-clip" className="max-w-3xl">
        <h1 id="new-clip" className="text-4xl font-bold tracking-tight sm:text-5xl">
          {continuing ? `What happens next in ${continuing.title}?` : 'What should we make?'}
        </h1>
        <p className="mt-3 text-muted">
          Describe the idea. Agents write and check the script, you approve it and the first frames, and only then is the video paid
          for.
        </p>

        <label htmlFor="idea" className="sr-only">
          Idea
        </label>
        <textarea
          id="idea"
          name="idea"
          autoComplete="off"
          className="mt-6 h-36 w-full resize-y rounded-md border border-line bg-panel p-4 text-lg leading-relaxed focus:border-ink"
          placeholder={continuing ? 'Describe the next clip…' : 'A new story: who it is about, where it happens, the style you want…'}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && idea.trim() && !busy) start();
          }}
        />

        {examples.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Try:</span>
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setIdea(ex)}
                className="max-w-full truncate rounded-sm border border-line bg-panel px-2.5 py-1 text-sm text-muted transition-colors hover:border-ink hover:text-fg"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <span className="font-bold">Story</span>
            <select
              name="world"
              className="rounded-md border border-line px-2 py-2"
              value={world}
              onChange={(e) => setWorld(e.target.value)}
            >
              <option value={NEW}>New story</option>
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>
                  Continue {w.title} ({w.episodes} {w.episodes === 1 ? 'clip' : 'clips'})
                </option>
              ))}
            </select>
          </label>
          <Button disabled={!idea.trim() || busy} onClick={start}>
            {busy ? 'Starting…' : continuing ? 'Make the next clip' : 'Start the story'}
          </Button>
          {error && (
            <span role="alert" className="text-sm text-tally">
              {error}
            </span>
          )}
        </div>
      </section>

      <section aria-labelledby="recent">
        <h2 id="recent" className="mb-3 text-xl font-bold">
          Recent clips
        </h2>
        {runs && runs.length === 0 ? (
          <p className="text-muted">Nothing yet. Your first idea will show up here while the agents work on it.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-panel">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-normal">
                    Idea
                  </th>
                  <th scope="col" className="px-4 py-2 font-normal">
                    Story
                  </th>
                  <th scope="col" className="px-4 py-2 font-normal">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 font-normal">
                    Started
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-normal">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody>
                {(runs ?? []).map((r) => (
                  <tr key={r.id} className="border-t border-line first:border-t-0 hover:bg-bg">
                    <td className="max-w-md truncate px-4 py-2.5">
                      <Link href={`/runs/${r.id}`} className="font-bold hover:text-ink">
                        {r.idea}
                      </Link>
                    </td>
                    <td className="max-w-48 truncate px-4 text-muted">{r.world_title ?? (r.status === 'running' ? 'Being created…' : '')}</td>
                    <td className="px-4">
                      <Badge>{r.status}</Badge>
                    </td>
                    <td className="px-4 whitespace-nowrap text-muted tabular-nums">{when.format(new Date(r.created_at))}</td>
                    <td className="px-4 text-right tabular-nums">{money.format(r.cost_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
