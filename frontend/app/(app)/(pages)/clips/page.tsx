'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { API, api } from '@/lib/api';
import { Badge, Button, Card, PageTitle } from '@/components/ui';

interface Clip {
  id: number;
  run_id: string;
  idea: string;
  world_title: string | null;
  shot_id: string;
  attempt: number;
  url: string;
  subtitle: string;
  qc_status: string;
  qc_score: number | null;
  duration_sec: number;
  width: number;
  height: number;
  encoding: { video: { codec: string; fps: string }; audio: { codec: string } | null };
}

interface Check {
  compatible: boolean;
  problems: string[];
  warnings: string[];
  durationSec: number;
}

interface Join {
  id: number;
  title: string;
  clip_ids: number[];
  subtitles: boolean;
  url: string;
  subtitles_url: string | null;
  duration_sec: number;
  created_at: string;
}

/** Clip library: clips from every run; pick some, order them, and join them losslessly. */
export default function ClipsPage() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [joins, setJoins] = useState<Join[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  const [title, setTitle] = useState('');
  const [subtitles, setSubtitles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    api<Clip[]>('/clips').then(setClips);
    api<Join[]>('/joins').then(setJoins);
  };
  useEffect(load, []);

  // "Merge with other clips" on a finished run links here with its clips preselected (?select=12,13).
  useEffect(() => {
    const ids = (new URLSearchParams(window.location.search).get('select') ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length) setSelected(ids);
  }, []);

  useEffect(() => {
    if (selected.length === 0) return setCheck(null);
    api<Check>('/joins/check', { method: 'POST', body: JSON.stringify({ clipIds: selected }) }).then(setCheck);
  }, [selected]);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const move = (index: number, delta: number) =>
    setSelected((s) => {
      const next = [...s];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/joins', { method: 'POST', body: JSON.stringify({ clipIds: selected, title, subtitles }) });
      setSelected([]);
      setTitle('');
      load();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const byId = new Map(clips.map((c) => [c.id, c]));
  const runs = [...new Map(clips.map((c) => [c.run_id, c.world_title ? `${c.world_title}: ${c.idea}` : c.idea])).entries()];

  return (
    <>
      <PageTitle sub="Every clip, grouped by story. Pick some, order them, and stitch them into one video.">Clips</PageTitle>
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        {runs.length === 0 && (
          <Card>
            <p className="text-sm text-muted">No clips yet. They appear here once a run finishes video generation and QC.</p>
          </Card>
        )}
        {runs.map(([runId, idea]) => (
          <Card
            key={runId}
            title={idea.length > 80 ? `${idea.slice(0, 80)}…` : idea}
            right={
              <Link href={`/runs/${runId}`} className="text-sm text-ink hover:underline">
                Open run
              </Link>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {clips
                .filter((c) => c.run_id === runId)
                .map((c) => {
                  const position = selected.indexOf(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`cursor-pointer rounded-lg border p-2 text-sm transition ${position >= 0 ? 'border-accent bg-accent/5' : 'border-line'}`}
                    >
                      <video src={`${API}${c.url}`} muted loop playsInline onMouseEnter={(e) => e.currentTarget.play()} onMouseLeave={(e) => e.currentTarget.pause()} className="mb-2 w-full rounded" />
                      <div className="flex items-center gap-2">
                        <input type="checkbox" checked={position >= 0} onChange={() => toggle(c.id)} />
                        <span className="font-medium">
                          {c.shot_id} <span className="text-muted">#{c.id}</span>
                        </span>
                        {position >= 0 && <Badge tone="video">{`Position ${position + 1}`}</Badge>}
                        <span className="ml-auto">
                          <Badge tone={c.qc_status}>{c.qc_status === 'approved' ? `Quality ${c.qc_score ?? ''}/10` : c.qc_status}</Badge>
                        </span>
                      </div>
                      <div className="mt-1 tabular-nums text-xs text-muted">
                        {c.duration_sec.toFixed(1)}&nbsp;s, {c.width}×{c.height}, {c.encoding.video.fps}&nbsp;fps {c.encoding.video.codec},{' '}
                        {c.encoding.audio ? `${c.encoding.audio.codec} sound` : 'silent'}
                      </div>
                      {c.subtitle && <div className="mt-1 truncate text-xs italic text-muted">“{c.subtitle}”</div>}
                    </label>
                  );
                })}
            </div>
          </Card>
        ))}
      </div>

      <div className="space-y-5">
        <Card title="Merge clips" right={<span className="text-sm text-muted">{selected.length} selected</span>}>
          {selected.length === 0 ? (
            <p className="text-sm text-muted">Tick clips on the left. They’re joined in the order you pick them; reorder here.</p>
          ) : (
            <ol className="space-y-1 text-sm">
              {selected.map((id, i) => (
                <li key={id} className="flex items-center gap-2">
                  <span className="w-5 text-muted">{i + 1}.</span>
                  <span className="flex-1 truncate">
                    {byId.get(id)?.shot_id} <span className="text-muted">#{id}</span>
                  </span>
                  <button className="text-muted hover:text-fg disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button className="text-muted hover:text-fg disabled:opacity-30" disabled={i === selected.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button className="text-muted hover:text-tally" onClick={() => toggle(id)}>
                    ✕
                  </button>
                </li>
              ))}
            </ol>
          )}

          {check && (
            <div className="mt-3 space-y-1 text-xs">
              {check.problems.map((p) => (
                <p key={p} className="text-tally">
                  Can&apos;t merge: {p}
                </p>
              ))}
              {check.warnings.map((w) => (
                <p key={w} className="text-caution">
                  Heads up: {w}
                </p>
              ))}
              {check.compatible && (
                <p className="text-ok">
                  Ready to merge without re-encoding, {check.durationSec}&nbsp;s in total.
                </p>
              )}
            </div>
          )}

          <input
            className="mt-3 w-full rounded-lg border border-line px-3 py-1.5 text-sm"
            placeholder="Title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={subtitles} onChange={(e) => setSubtitles(e.target.checked)} />
            Add subtitles as a separate track
          </label>
          <Button className="mt-3" disabled={!check?.compatible || busy} onClick={join}>
            {busy ? 'Joining…' : 'Join'}
          </Button>
          {error && <p className="mt-2 text-xs text-tally">{error}</p>}
        </Card>

        <Card title="Joined videos">
          {joins.length === 0 && <p className="text-sm text-muted">Nothing joined yet.</p>}
          <div className="space-y-4">
            {joins.map((j) => (
              <div key={j.id} className="text-sm">
                <video controls className="w-full rounded" crossOrigin="anonymous" src={`${API}${j.url}`}>
                  {j.subtitles_url && <track kind="subtitles" srcLang="en" label="English" src={`${API}${j.subtitles_url}`} default />}
                </video>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-medium">{j.title}</span>
                  {j.subtitles && <Badge tone="video">subtitles</Badge>}
                  <a href={`${API}${j.url}`} download className="ml-auto text-sm text-ink hover:underline">
                    Download
                  </a>
                </div>
                <div className="text-xs text-muted">
                  {j.duration_sec.toFixed(1)}&nbsp;s from clips {j.clip_ids.map((id) => `#${id}`).join(', ')}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
    </>
  );
}
