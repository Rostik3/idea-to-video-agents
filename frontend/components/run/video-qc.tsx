'use client';

import { useEffect, useState } from 'react';
import { API, api, type QcSettings, type RunEvent, type Script, type Shot } from '@/lib/api';
import type { Quote, VideoSettings } from '@/lib/video';
import { clock } from '@/lib/format';
import { Button, Chip, money, type Tone } from '@/components/ui';

interface VideoStatus {
  kind: 'video_status';
  shotId: string;
  attempt: number;
  status: 'submitted' | 'queued' | 'in_progress' | 'downloading' | 'completed' | 'failed';
  via?: 'webhook' | 'polling';
  error?: string;
  willRetry?: boolean;
}

const PROVIDER: Record<VideoStatus['status'], { label: string; progress: number }> = {
  submitted: { label: 'Sending', progress: 10 },
  queued: { label: 'Queued at Higgsfield', progress: 20 },
  in_progress: { label: 'Generating', progress: 55 },
  downloading: { label: 'Downloading', progress: 80 },
  completed: { label: 'Checking quality', progress: 90 },
  failed: { label: 'Failed', progress: 100 },
};

/** Latest provider status per shot, from the worker's video_status events since the last video step started. */
function providerStatus(events: RunEvent[]) {
  const lastStart = events.map((e) => e.node === 'video' && e.type === 'start').lastIndexOf(true);
  const map = new Map<string, { latest: VideoStatus; since: number }>();
  for (const e of events.slice(lastStart + 1)) {
    const p = e.payload as VideoStatus | undefined;
    if (p?.kind !== 'video_status') continue;
    const at = new Date(e.createdAt).getTime();
    const prev = map.get(p.shotId);
    map.set(p.shotId, { latest: p, since: prev && prev.latest.status === p.status && prev.latest.attempt === p.attempt ? prev.since : at });
  }
  return map;
}

export function shotRow(shot: Shot, provider?: { latest: VideoStatus; since: number }): { label: string; tone: Tone; progress: number; bar: string } {
  switch (shot.status) {
    case 'approved':
      return { label: 'Passed', tone: 'ok', progress: 100, bar: 'bg-ok' };
    case 'needs_review':
      return shot.accepted
        ? { label: 'Kept by you', tone: 'review', progress: 100, bar: 'bg-caution' }
        : { label: `Needs review · ${shot.attempts} ${shot.attempts === 1 ? 'try' : 'tries'}`, tone: 'review', progress: 100, bar: 'bg-caution' };
    case 'failed':
      return { label: shot.accepted ? 'Failed · skipped' : 'Failed', tone: 'bad', progress: 100, bar: 'bg-tally' };
    case 'regenerate':
      return { label: `Regenerating · try ${shot.attempts + 1}`, tone: 'running', progress: 35, bar: 'bg-accent' };
    case 'generated':
      return { label: 'Checking quality', tone: 'running', progress: 90, bar: 'bg-accent' };
    default: {
      const p = provider?.latest;
      if (!p) return { label: 'Queued', tone: 'queued', progress: 4, bar: 'bg-line-strong' };
      if (p.status === 'failed') return { label: p.willRetry ? 'Failed · retrying' : 'Failed', tone: p.willRetry ? 'review' : 'bad', progress: 100, bar: 'bg-tally' };
      return { label: PROVIDER[p.status].label, tone: 'running', progress: PROVIDER[p.status].progress, bar: 'bg-accent' };
    }
  }
}

const score = (n?: number) => (n == null ? '—' : n.toFixed(1));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Shots waiting for the producer at shot review. */
const needsDecision = (s: Shot) => (s.status === 'needs_review' || s.status === 'failed') && !s.accepted;

/** What one more generation of each shot length costs (the shot keeps its approved first frame). */
function useRetryPrices(shots: Shot[], videoSettings: VideoSettings | undefined, active: boolean) {
  const [prices, setPrices] = useState<Record<number, number | null>>({});
  const lengths = [...new Set(shots.filter(needsDecision).map((s) => s.durationSec))].join(',');
  useEffect(() => {
    if (!active || !videoSettings || !lengths) return;
    for (const d of lengths.split(',').map(Number)) {
      api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify({ ...videoSettings, durationSec: d }) })
        .then((q) => setPrices((p) => ({ ...p, [d]: q.usd })))
        .catch(() => setPrices((p) => ({ ...p, [d]: null })));
    }
  }, [active, videoSettings, lengths]);
  return prices;
}

/**
 * Video generation and automatic quality control, one row per shot. At shot review (`review`), each shot QC
 * couldn't pass gets Accept or Retry, and the producer's choices are sent together.
 */
export function VideoQC({
  runId,
  shots,
  script,
  events,
  videoSettings,
  videoUsd,
  qc,
  review = false,
  worldId,
  onDone,
}: {
  runId: string;
  shots: Shot[];
  script?: Script | null;
  events: RunEvent[];
  videoSettings?: VideoSettings;
  videoUsd?: number | null;
  qc?: QcSettings;
  review?: boolean;
  worldId?: string;
  onDone?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const [choices, setChoices] = useState<Record<string, 'accept' | 'retry'>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prices = useRetryPrices(shots, videoSettings, review);

  const provider = providerStatus(events);
  const via = [...provider.values()].find((p) => p.latest.via)?.latest.via;
  const location = (s: Shot) => script?.scenes.find((x) => x.sceneId === s.sceneId)?.location ?? s.camera;
  const shotUsd = (s: Shot) => (s.videoCosts?.length ? sum(s.videoCosts) : null);
  const spent = sum(shots.flatMap((s) => s.videoCosts ?? []));
  const regenCosts = shots.flatMap((s) => (s.videoCosts ?? []).slice(1));
  const regenerations = shots.reduce((n, s) => n + Math.max(0, (s.videoCosts?.length ?? s.attempts) - 1), 0);

  const pending = review ? shots.filter(needsDecision) : [];
  const decided = pending.every((s) => choices[s.shotId]);
  const retries = pending.filter((s) => choices[s.shotId] === 'retry');
  const retryUsd = retries.reduce<number | null>((t, s) => (t == null || prices[s.durationSec] == null ? null : t + prices[s.durationSec]!), 0);
  const index = (s: Shot) => shots.indexOf(s) + 1;

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      const retry = retries.map((s) => ({ shotId: s.shotId, note: notes[s.shotId]?.trim() || undefined }));
      await api(`/runs/${runId}/decision`, { method: 'POST', body: JSON.stringify({ retry }) });
      onDone?.();
    } catch (err) {
      setError((err as Error).message.match(/"message":"([^"]+)"/)?.[1] ?? "Couldn't send your decision. Try again.");
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {review && pending.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#5a4410] bg-[#2a1f05] px-4.5 py-4">
          <div className="flex flex-col gap-0.5">
            <strong className="text-[15px]">
              {pending.length === 1 ? `Shot ${index(pending[0])} needs your review` : `${pending.length} shots need your review`}
            </strong>
            <span className="leading-snug text-[#e8d3a6]">
              {qc ? `After ${qc.maxAttempts} ${qc.maxAttempts === 1 ? 'try' : 'tries'} ${pending.length === 1 ? "it's" : "they're"} still below the ${qc.threshold}/10 bar. ` : ''}
              Keep {pending.length === 1 ? 'it' : 'each one'} as it is, or pay for one more take. The other shots are done; the clip waits for your call.
            </span>
          </div>
          <Button onClick={() => void submit()} disabled={!decided || sending} className="px-4 py-2.5">
            {sending
              ? 'Sending…'
              : !decided
                ? `Choose for ${pending.filter((s) => !choices[s.shotId]).length} more`
                : retries.length
                  ? `Retry ${retries.length}${retryUsd != null ? ` · ${money(retryUsd)}` : ''}`
                  : 'Keep and finish'}
          </Button>
          {error && <span className="basis-full text-sm text-tally-soft">{error}</span>}
        </div>
      )}
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Shots" className="min-w-0 flex-[999_1_680px] overflow-x-auto rounded-[18px] border border-line bg-panel">
        <table className="w-full min-w-[940px] border-separate border-spacing-0 [&_td]:border-b [&_td]:border-raised [&_td]:p-3.5 [&_th]:border-b [&_th]:border-raised [&_th]:p-3.5 [&_th]:text-left [&_tr:last-child>*]:border-b-0">
          <thead>
            <tr className="text-xs text-muted [&>th]:font-medium">
              <th scope="col" className="w-[22%]">
                Shot
              </th>
              <th scope="col" className="w-[20%]">
                Status
              </th>
              <th scope="col" className="w-[10%] !text-right">
                Prompt match
              </th>
              <th scope="col" className="w-[10%] !text-right">
                Character
              </th>
              <th scope="col" className="w-[10%] !text-right">
                Technical
              </th>
              <th scope="col" className="w-[7%] !text-right">
                Audio
              </th>
              <th scope="col" className="w-[7%] !text-right">
                Cost
              </th>
              <th scope="col" className="w-[14%] !text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shots.map((s, i) => {
              const p = provider.get(s.shotId);
              const row = shotRow(s, p);
              const qc = s.qc;
              const weak = (s.status === 'needs_review' || s.status === 'regenerate') && qc ? Math.min(qc.promptAdherence, qc.characterConsistency, qc.technicalQuality) : null;
              const cell = (v?: number) => (weak != null && v === weak ? 'font-bold text-caution' : '');
              const audioFail = qc?.issues.some((x) => /audio/i.test(x));
              const audio = !videoSettings?.audio ? 'Off' : !qc ? '—' : audioFail ? 'Fail' : 'Pass';
              const bg = needsDecision(s) ? 'bg-[#1f1a0c]' : '';
              const identity = qc?.identity;
              const choice = choices[s.shotId];
              const price = prices[s.durationSec];
              const file = s.path?.split('/').pop();
              return (
                <tr key={s.shotId} id={`shot-${i + 1}`} className={bg}>
                  <th scope="row" className="font-medium">
                    <div className="flex items-center gap-3">
                      <span className="block h-[52px] w-[30px] shrink-0 overflow-hidden rounded-md bg-raised">
                        {s.frame?.url && <img src={`${API}${s.frame.url}`} alt="" className="h-full w-full object-cover" />}
                      </span>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span>Shot {i + 1}</span>
                        <span className="truncate text-xs text-muted">{location(s)}</span>
                      </div>
                    </div>
                  </th>
                  <td>
                    <div className="flex flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <Chip tone={row.tone}>{row.label}</Chip>
                        {p && !['approved', 'needs_review', 'failed'].includes(s.status) && p.latest.status !== 'completed' && (
                          <span className="font-mono text-[11px] text-muted">{clock(now - p.since)}</span>
                        )}
                      </span>
                      <span aria-hidden="true" className="block h-1 rounded bg-line">
                        <span className={`block h-1 rounded ${row.bar}`} style={{ width: `${row.progress}%` }} />
                      </span>
                      {p?.latest.error && <span className="text-xs text-tally-soft">{p.latest.error}</span>}
                    </div>
                  </td>
                  <td className={`text-right tabular-nums ${cell(qc?.promptAdherence)}`}>{score(qc?.promptAdherence)}</td>
                  <td className={`text-right tabular-nums ${cell(qc?.characterConsistency)}`}>
                    <span className="inline-flex items-center justify-end gap-1.5">
                      {identity && (
                        <span
                          role="img"
                          aria-label={`${identity.character}: Soul ID ${identity.passed ? 'matches' : "doesn't match"} (${identity.score}/10)`}
                          title={`${identity.character}: Soul ID ${identity.passed ? 'matches' : "doesn't match"} (${identity.score}/10)`}
                          className={`h-2 w-2 rounded-full ${identity.passed ? 'bg-ok' : 'bg-caution'}`}
                        />
                      )}
                      {score(qc?.characterConsistency)}
                    </span>
                  </td>
                  <td className={`text-right tabular-nums ${cell(qc?.technicalQuality)}`}>{score(qc?.technicalQuality)}</td>
                  <td className={`text-right ${audio === 'Fail' ? 'font-bold text-tally-soft' : audio === 'Pass' ? 'text-ok' : 'text-muted'}`}>{audio}</td>
                  <td className="text-right text-[13px] text-soft tabular-nums">{money(shotUsd(s))}</td>
                  <td className="text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {review && needsDecision(s) && (
                        <>
                          <button
                            type="button"
                            aria-pressed={choice === 'accept'}
                            onClick={() => setChoices((c) => ({ ...c, [s.shotId]: 'accept' }))}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${choice === 'accept' ? 'bg-fg text-on-accent' : 'bg-line text-fg hover:bg-line-strong'}`}
                          >
                            {s.status === 'failed' ? 'Skip' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            aria-pressed={choice === 'retry'}
                            onClick={() => setChoices((c) => ({ ...c, [s.shotId]: 'retry' }))}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${choice === 'retry' ? 'bg-accent text-on-accent' : 'bg-line text-fg hover:bg-line-strong'}`}
                          >
                            Retry{price != null ? ` · ${money(price)}` : ''}
                          </button>
                        </>
                      )}
                      {file && (
                        <a href={`${API}/media/runs/${runId}/${file}`} target="_blank" rel="noreferrer" className="text-[13px] hover:text-accent">
                          Preview
                        </a>
                      )}
                    </div>
                    {review && choice === 'retry' && (
                      <input
                        aria-label={`What to change in shot ${i + 1} (optional)`}
                        value={notes[s.shotId] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [s.shotId]: e.target.value }))}
                        maxLength={500}
                        placeholder="What to change (optional)"
                        className="mt-2 w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-fg"
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shots.some((s) => s.qc?.issues.length) && (
          <ul className="flex flex-col gap-1 border-t border-raised px-4 py-3 text-xs text-caution">
            {shots.flatMap((s, i) => (s.qc?.issues ?? []).map((issue) => <li key={`${s.shotId}-${issue}`}>Shot {i + 1}: {issue}</li>))}
          </ul>
        )}
      </section>
      <aside className="flex max-w-[360px] flex-[1_1_300px] flex-col gap-3.5">
        <div className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-panel p-4.5 tabular-nums">
          <span className="text-xs text-muted">Video spend</span>
          <span className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em]">
            {money(spent)}
            {videoUsd != null && <span className="font-sans text-lg font-medium tracking-normal text-muted"> of {money(videoUsd)} est.</span>}
          </span>
          <div className="flex justify-between text-[13px] text-soft">
            <span>Regenerations</span>
            <span>
              {regenerations}
              {regenCosts.length > 0 && ` · ${money(sum(regenCosts))}`}
            </span>
          </div>
          {via && (
            <div className="flex justify-between text-[13px] text-muted">
              <span>Status updates</span>
              <span>{via === 'webhook' ? 'Webhook' : 'Polling every 5 s'}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-panel p-4.5 text-[13px] leading-normal text-soft">
          <strong className="text-sm text-fg">How QC works</strong>
          Claude scores a key frame of every shot from 0 to 10 on prompt match, character consistency and technical quality, and checks that a clip which should
          have sound has an audio track.{' '}
          {qc
            ? `Shots under ${qc.threshold}/10 are regenerated automatically with a refined prompt, up to ${qc.maxAttempts} ${qc.maxAttempts === 1 ? 'try' : 'tries'} in all. After that, you decide.`
            : 'Shots below the bar are regenerated automatically with a refined prompt. When the tries run out, you decide.'}
          {qc?.soulCheck && ' Faces are also compared with the characters’ Soul ID portraits (green dot: match).'}
          <a href={`/settings${worldId ? `?world=${worldId}` : ''}#quality`} className="ml-1 font-semibold text-fg underline">
            Change for this world
          </a>
        </div>
      </aside>
    </div>
    </div>
  );
}
