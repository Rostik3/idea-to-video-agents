'use client';

import { useEffect, useState } from 'react';
import { API, api, type Script, type Shot } from '@/lib/api';
import type { Quote, VideoSettings } from '@/lib/video';
import { aspect, two } from '@/lib/format';
import { Check, money } from '@/components/ui';

type Mark = { kind: 'approved' } | { kind: 'redo'; note: string; open: boolean };

/**
 * Tallest a frame may be: the viewport minus the header and the frame's caption and buttons, so a whole card
 * fits on screen (svh: the mobile browser bar doesn't count), but never smaller than a readable 240px.
 */
const FRAME_MAX_H = 'max(240px, 100svh - 300px)';
/** Width of a card whose frame is exactly FRAME_MAX_H tall, for an aspect ratio like "9:16". */
const cardMaxWidth = (ratio?: string) => {
  const [w, h] = (ratio ?? '9:16').split(':').map(Number);
  return `calc(${FRAME_MAX_H} * ${w > 0 && h > 0 ? +(w / h).toFixed(4) : 0.5625})`;
};

/**
 * Gate 2: every first frame is shown before any video is paid for. Approve frames one by one or all at once,
 * or send some back with a note that is added to that frame's prompt.
 */
export function FrameReview({
  runId,
  shots,
  script,
  videoSettings,
  onDone,
}: {
  runId: string;
  shots: Shot[];
  script?: Script | null;
  videoSettings: VideoSettings;
  onDone: () => void;
}) {
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify(videoSettings) })
      .then(setQuote)
      .catch(() => {});
  }, [videoSettings]);

  const location = (s: Shot) => script?.scenes.find((x) => x.sceneId === s.sceneId)?.location ?? s.camera;
  const perFrame = quote?.framesUsd != null && quote.clips.length ? quote.framesUsd / quote.clips.length : null;
  const failed = shots.filter((s) => s.frame?.status === 'failed' || !s.frame?.url);
  const redo = Object.entries(marks).filter(([, m]) => m.kind === 'redo') as [string, Extract<Mark, { kind: 'redo' }>][];
  const approved = shots.filter((s) => marks[s.shotId]?.kind === 'approved').length;
  const regenCount = redo.length + failed.length;
  const maxWidth = cardMaxWidth(videoSettings.aspectRatio);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const regenerate = redo.map(([shotId, m]) => ({ shotId, note: m.note.trim() || undefined }));
      await api(`/runs/${runId}/decision`, { method: 'POST', body: JSON.stringify({ regenerate }) });
      onDone();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const set = (shotId: string, mark: Mark | null) =>
    setMarks((m) => {
      const next = { ...m };
      if (mark) next[shotId] = mark;
      else delete next[shotId];
      return next;
    });

  return (
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="First frames" className="grid min-w-0 flex-[999_1_640px] grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3.5">
        {shots.map((s, i) => {
          const mark = marks[s.shotId];
          const isFailed = s.frame?.status === 'failed' || !s.frame?.url;
          const ring = mark?.kind === 'approved' ? 'outline-2 outline-offset-2 outline-accent' : mark?.kind === 'redo' || isFailed ? 'outline-2 outline-offset-2 outline-caution' : 'border border-line';
          return (
            <article key={s.shotId} className="flex w-full flex-col gap-2.5" style={{ maxWidth }}>
              <div className={`relative overflow-hidden rounded-[18px] bg-[#16231a] ${ring}`} style={{ aspectRatio: aspect(videoSettings.aspectRatio) }}>
                {s.frame?.url ? (
                  <img src={`${API}${s.frame.url}`} alt={`First frame of shot ${i + 1}: ${location(s)}`} className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <div className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-caution">
                    This frame failed{s.frame?.error ? `: ${s.frame.error}` : ''}. It is generated again when you continue.
                  </div>
                )}
                <span className="absolute top-2.5 left-2.5 rounded-lg bg-bg/80 px-2 py-1 text-xs font-bold">{two(i + 1)}</span>
                {mark?.kind === 'approved' && (
                  <span className="absolute top-2.5 right-2.5 grid h-[26px] w-[26px] place-items-center rounded-lg bg-accent text-on-accent">
                    <Check stroke={3.2} />
                    <span className="sr-only">Approved</span>
                  </span>
                )}
                {s.frame?.character && (
                  <span className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-bg/85 px-2 py-1 text-xs font-semibold">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ok" />
                    Soul ID · {s.frame.character}
                  </span>
                )}
                {s.frame && s.frame.attempt > 1 && (
                  <span className="absolute right-2.5 bottom-2.5 rounded-lg bg-bg/85 px-2 py-1 text-xs text-soft">v{s.frame.attempt}</span>
                )}
              </div>
              <div className="flex justify-between gap-2 text-[13px]">
                <span className="truncate text-soft">{location(s)}</span>
                <span className="shrink-0 text-muted tabular-nums">{perFrame != null ? money(perFrame, 3) : ''}</span>
              </div>
              {mark?.kind === 'redo' && mark.open ? (
                <div className="flex flex-col gap-1.5 rounded-xl border border-caution bg-panel p-2.5">
                  <label htmlFor={`fr-${s.shotId}`} className="text-xs font-bold text-caution">
                    Regenerate with a comment
                  </label>
                  <textarea
                    id={`fr-${s.shotId}`}
                    rows={2}
                    autoFocus
                    value={mark.note}
                    placeholder="e.g. Darker storm, beam lower over the water."
                    onChange={(e) => set(s.shotId, { ...mark, note: e.target.value })}
                    className="resize-none rounded-lg border border-line bg-bg p-2 text-[13px]"
                  />
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => set(s.shotId, { ...mark, open: false })} className="flex-1 rounded-lg bg-caution py-2 font-bold text-on-accent">
                      Mark for redo{perFrame != null && ` · ${money(perFrame, 3)}`}
                    </button>
                    <button type="button" onClick={() => set(s.shotId, null)} className="rounded-lg bg-raised px-2.5 py-2 font-semibold">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : mark?.kind === 'redo' ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-caution">Will regenerate{mark.note ? `: “${mark.note}”` : ''}</span>
                  <button type="button" onClick={() => set(s.shotId, null)} className="rounded-[10px] bg-raised py-2 font-semibold">
                    Keep this frame
                  </button>
                </div>
              ) : (
                !isFailed && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      aria-pressed={mark?.kind === 'approved'}
                      onClick={() => set(s.shotId, mark?.kind === 'approved' ? null : { kind: 'approved' })}
                      className={`flex-1 rounded-[10px] py-2 font-bold ${mark?.kind === 'approved' ? 'bg-ok-wash text-ok' : 'bg-accent text-on-accent'}`}
                    >
                      {mark?.kind === 'approved' ? 'Approved' : 'Approve'}
                    </button>
                    <button type="button" onClick={() => set(s.shotId, { kind: 'redo', note: '', open: true })} className="rounded-[10px] bg-raised px-3 py-2 font-semibold">
                      Regenerate
                    </button>
                  </div>
                )
              )}
            </article>
          );
        })}
      </section>

      <aside aria-labelledby="fr-sum" className="flex max-w-[360px] flex-[1_1_300px] flex-col gap-4 rounded-[20px] border border-line bg-panel p-5">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold tracking-[0.08em] text-caution uppercase">Gate 2 of 2</span>
          <h2 id="fr-sum" className="font-display text-[26px] font-extrabold tracking-[-0.02em]">
            {approved} of {shots.length} approved
          </h2>
        </div>
        <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${shots.length}, minmax(0, 1fr))` }}>
          {shots.map((s) => {
            const m = marks[s.shotId];
            const failedFrame = s.frame?.status === 'failed' || !s.frame?.url;
            return <span key={s.shotId} className={`h-1.5 rounded ${m?.kind === 'approved' ? 'bg-ok' : m?.kind === 'redo' || failedFrame ? 'bg-caution' : 'bg-line'}`} />;
          })}
        </div>
        <p className="leading-normal text-soft">
          Each frame becomes the first frame of its shot. Characters with a Soul ID are drawn with it, so they look the same in every shot.
        </p>
        <div className="flex flex-col gap-2 rounded-2xl bg-bg p-4 tabular-nums">
          <div className="flex justify-between text-[13px] text-soft">
            <span>First frames</span>
            <span>{money(quote?.framesUsd, 3)}</span>
          </div>
          <div className="flex justify-between text-[13px] text-soft">
            <span>Regenerations</span>
            <span>{perFrame != null ? money(perFrame * regenCount, 3) : '—'}</span>
          </div>
          <span className="mt-0.5 border-t border-line pt-2.5 text-xs text-muted">
            Video · {shots.length} {shots.length === 1 ? 'shot' : 'shots'} · {videoSettings.durationSec} s · {videoSettings.aspectRatio}
          </span>
          <span className="font-display text-5xl leading-none font-extrabold tracking-[-0.03em]">{money(quote?.usd)}</span>
        </div>
        {error && (
          <span role="alert" className="text-xs text-tally-soft">
            {error}
          </span>
        )}
        {regenCount > 0 ? (
          <button type="button" disabled={busy} onClick={send} className="rounded-[14px] bg-caution p-[15px] text-[15px] font-bold text-on-accent disabled:opacity-40">
            Regenerate {regenCount} {regenCount === 1 ? 'frame' : 'frames'}
            {perFrame != null && ` · ${money(perFrame * regenCount, 3)}`}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={send} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-on-accent hover:brightness-110 disabled:opacity-40">
            Approve all and generate video
          </button>
        )}
        <span className="text-xs leading-snug text-muted">
          {regenCount > 0
            ? 'The marked frames are drawn again; you review them here before any video is made.'
            : approved < shots.length
              ? `Approving all also approves the ${shots.length - approved} frame${shots.length - approved === 1 ? '' : 's'} you haven't marked.`
              : 'Every frame is approved.'}
        </span>
      </aside>
    </div>
  );
}
