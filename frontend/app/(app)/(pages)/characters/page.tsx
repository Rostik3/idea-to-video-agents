'use client';

import { useCallback, useEffect, useState } from 'react';
import { API, api } from '@/lib/api';
import { Badge, Button, Card } from '@/components/ui';
import { useWorld, WorldSelect } from '@/components/world-select';

interface Character {
  name: string;
  description: string;
  aliases: string[];
  status: 'none' | 'generating' | 'portraits' | 'training' | 'ready' | 'failed';
  portraits: { url: string }[];
  referenceId: string | null;
  thumbnailUrl: string | null;
  error: string | null;
  costUsd: number;
  voice: string | null;
}

interface Prices {
  portraitsUsd: number | null;
  trainingUsd: number | null;
}

const usd = (n: number | null, digits = 2) => (n == null ? '' : ` (≈ $${n.toFixed(digits)})`);
const src = (url: string) => (url.startsWith('/') ? `${API}${url}` : url);

/**
 * Soul ID characters: train a series character once from reference portraits; every first frame
 * featuring them is then drawn with that Soul ID, so they look the same across shots and episodes.
 */
export default function CharactersPage() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [prices, setPrices] = useState<Prices | null>(null);
  const { worlds, world, select } = useWorld();

  // Characters (and their Soul IDs and voices) belong to one story world.
  const load = useCallback(() => {
    if (!world) return Promise.resolve();
    return api<{ characters: Character[]; prices: Prices }>(`/characters?world=${encodeURIComponent(world)}`).then((r) => {
      setCharacters(r.characters);
      setPrices(r.prices);
    });
  }, [world]);
  useEffect(() => {
    load();
  }, [load]);

  // Portraits and training run in the background: poll while anything is in progress.
  const busy = characters.some((c) => c.status === 'generating' || c.status === 'training');
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-display text-[44px] leading-none font-extrabold tracking-[-0.04em]">Characters</h1>
          <WorldSelect worlds={worlds} world={world} onSelect={select} />
        </div>
        <p className="text-sm text-muted">
          Train a Soul ID once per character: generate reference portraits from the knowledge base, keep the good ones, train. Every first
          frame featuring that character is then drawn with it, and the clip is animated from that frame. Works best on human characters;
          a shot can use one Soul ID (its first trained character).
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {characters.map((c) => (
          <CharacterCard key={`${world}/${c.name}`} c={c} world={world!} prices={prices} onChange={load} />
        ))}
        {world && characters.length === 0 && <p className="text-sm text-muted">No characters in this world&apos;s knowledge base yet.</p>}
      </div>
    </div>
  );
}

function CharacterCard({ c, world, prices, onChange }: { c: Character; world: string; prices: Prices | null; onChange: () => void }) {
  const [keep, setKeep] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // New portraits -> keep all of them by default.
  const portraitsKey = c.portraits.map((p) => p.url).join();
  useEffect(() => setKeep(c.portraits.map((_, i) => i)), [portraitsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (path: string, body?: unknown) => {
    setSending(true);
    setError(null);
    try {
      await api(`/characters/${encodeURIComponent(c.name)}/${path}?world=${encodeURIComponent(world)}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
      onChange();
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  };

  const working = sending || c.status === 'generating' || c.status === 'training';
  const canTrain = c.portraits.length > 0 && keep.length > 0;

  return (
    <Card
      title={c.name}
      right={
        <div className="flex items-center gap-2">
          {c.costUsd > 0 && <span className="text-xs text-muted">spent ${c.costUsd.toFixed(3)}</span>}
          <Badge tone={c.status}>{c.status === 'ready' ? 'Soul ID ready' : c.status}</Badge>
        </div>
      }
    >
      <div className="flex gap-3">
        {c.thumbnailUrl && <img src={src(c.thumbnailUrl)} alt={`${c.name} Soul ID`} className="h-20 w-16 rounded object-cover" />}
        <div className="text-sm">
          <p>{c.description}</p>
          {c.aliases.length > 0 && <p className="mt-1 text-xs text-muted">also: {c.aliases.join(', ')}</p>}
        </div>
      </div>

      <VoiceField c={c} world={world} onChange={onChange} />

      {c.portraits.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs text-muted">Reference portraits: untick the ones that don&apos;t look right before training</div>
          <div className="grid grid-cols-4 gap-2">
            {c.portraits.map((p, i) => (
              <label key={p.url} className={`cursor-pointer rounded border p-1 ${keep.includes(i) ? 'border-ok' : 'border-line opacity-50'}`}>
                <img src={src(p.url)} alt={`${c.name} reference ${i + 1}`} className="w-full rounded" />
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={keep.includes(i)}
                  onChange={(e) => setKeep((k) => (e.target.checked ? [...k, i].sort() : k.filter((x) => x !== i)))}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {c.status === 'generating' && <p className="mt-2 text-sm text-ink">Generating portraits on Higgsfield…</p>}
      {c.status === 'training' && <p className="mt-2 text-sm text-ink">Training Soul ID on Higgsfield (usually a few minutes)…</p>}
      {c.status === 'ready' && <p className="mt-2 text-sm text-ok">Used automatically for first frames featuring {c.name}.</p>}
      {(c.error || error) && <p className="mt-2 text-sm text-tally">{error ?? c.error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" disabled={working} onClick={() => post('portraits')}>
          {c.portraits.length ? 'New portraits' : 'Generate portraits'}
          {usd(prices?.portraitsUsd ?? null, 3)}
        </Button>
        <Button disabled={working || !canTrain} onClick={() => post('train', { keep })}>
          {c.status === 'ready' ? 'Retrain Soul ID' : 'Train Soul ID'} on {keep.length} portrait(s){usd(prices?.trainingUsd ?? null)}
        </Button>
      </div>
    </Card>
  );
}

/** The one voice every clip uses for this character when built-in audio is on (free to change). */
function VoiceField({ c, world, onChange }: { c: Character; world: string; onChange: () => void }) {
  const [voice, setVoice] = useState(c.voice ?? '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setVoice(c.voice ?? ''), [c.voice]);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/characters/${encodeURIComponent(c.name)}/voice?world=${encodeURIComponent(world)}`, { method: 'POST', body: JSON.stringify({ voice }) });
      onChange();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3">
      <div className="mb-1 text-xs text-muted">Voice (written into every clip with audio; left empty, the storyboard writes one on first use)</div>
      <div className="flex gap-2">
        <input
          className="w-full rounded border border-line bg-panel px-2 py-1 text-sm"
          placeholder="e.g. a bright, quick-talking girl of 12 with a light northern English accent"
          value={voice}
          onChange={(e) => setVoice(e.target.value)}
        />
        <Button variant="ghost" disabled={saving || voice === (c.voice ?? '')} onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
}
