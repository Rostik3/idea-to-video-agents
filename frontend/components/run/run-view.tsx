'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { API, api, streamUrl, type RunDetail, type RunEvent } from '@/lib/api';
import type { Quote } from '@/lib/video';
import { NODE_LABELS } from '@/lib/format';
import { Button, Chip, ErrorCard, Skeleton, money } from '@/components/ui';
import { Pipeline } from './pipeline';
import { RunHeader } from './run-header';
import { RunDetails, WritersRoomPanel } from './writers-room';
import { ScriptReview } from './script-review';
import { FrameReview } from './frame-review';
import { VideoQC, shotRow } from './video-qc';
import { ClipResult } from './clip-result';

type View = 'writing' | 'frames-drawing' | 'script' | 'frames' | 'video' | 'shots' | 'done' | 'rejected' | 'failed' | 'cancelled';

const AFTER_SCRIPT = ['storyboard', 'keyframes'];
const VIDEO_NODES = ['video', 'qc', 'library', 'memory_writer'];

function viewOf(d: RunDetail): View {
  const { run, next, state } = d;
  if (run.status === 'rejected') return 'rejected';
  if (run.status === 'failed') return 'failed';
  if (run.status === 'cancelled') return 'cancelled';
  if (run.status === 'completed') return 'done';
  if (run.status === 'awaiting_approval') return next[0] === 'frame_review' ? 'frames' : next[0] === 'shot_review' ? 'shots' : 'script';
  if (VIDEO_NODES.includes(run.current_node ?? '') || state.shots?.some((s) => s.status !== 'pending' || s.path)) return 'video';
  if (AFTER_SCRIPT.includes(run.current_node ?? '')) return 'frames-drawing';
  return 'writing';
}

const TITLES: Record<View, string> = {
  writing: 'Writing the script',
  'frames-drawing': 'Drawing first frames',
  script: 'Review the script',
  frames: 'Review the first frames',
  video: 'Making the video',
  shots: 'Shots need you',
  done: 'Your clip',
  rejected: 'Idea not accepted',
  failed: 'Run stopped',
  cancelled: 'Run cancelled',
};

export default function RunView() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState<'retry' | 'cancel' | 'review-script' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const refresh = useCallback(
    () =>
      api<RunDetail>(`/runs/${id}`)
        .then((d) => {
          setDetail(d);
          setLoadError(false);
        })
        .catch(() => setLoadError(true)),
    [id],
  );

  useEffect(() => {
    refresh();
    // The token is checked when the stream opens; on any drop, reconnect with a fresh one (EventSource's own
    // retry would reuse the old URL and its token, which expires after an hour).
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const connect = async () => {
      const url = await streamUrl(`/runs/${id}/events`);
      if (closed) return;
      source = new EventSource(url);
      source.onmessage = (msg) => {
        const event = JSON.parse(msg.data) as RunEvent;
        setEvents((prev) => (prev.some((e) => e.id === event.id) ? prev : [...prev, event]));
        if (event.type !== 'start') refresh();
      };
      source.onerror = () => {
        source?.close();
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    void connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      source?.close();
    };
  }, [id, refresh]);

  const vs = detail?.state.videoSettings;
  const view = detail ? viewOf(detail) : null;
  const needsQuote = view === 'video' || view === 'shots' || view === 'failed';
  const maxAttempts = detail?.qc.maxAttempts;
  useEffect(() => {
    if (!vs || !needsQuote) return;
    api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify({ ...vs, maxAttempts }) })
      .then(setQuote)
      .catch(() => {});
  }, [vs, needsQuote, maxAttempts]);

  if (!detail || !view) {
    return (
      <>
        <RunHeader crumbs={[{ label: 'Home', href: '/studio' }]} title={loadError ? 'Run unavailable' : 'Loading run…'} live={false}>
          <div className="h-[58px]" />
        </RunHeader>
        <main className="px-7 pt-6 pb-12">
          {loadError ? (
            <ErrorCard
              title="This run didn't load."
              action={
                <button type="button" onClick={refresh} className="self-start rounded-[10px] bg-fg px-4 py-2.5 font-bold text-on-accent">
                  Try again
                </button>
              }
            >
              If it was running, it keeps going in the background. Check that the API is running at {API}, then try again.
            </ErrorCard>
          ) : (
            <div aria-busy="true" aria-label="Loading run" className="flex flex-wrap gap-6">
              <div className="grid flex-[999_1_560px] grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-2.5">
                <Skeleton className="h-[92px] rounded-2xl" />
                <Skeleton className="h-[92px] rounded-2xl" />
                <Skeleton className="h-[92px] rounded-2xl" />
                <Skeleton className="h-[92px] rounded-2xl" />
              </div>
              <Skeleton className="h-[300px] flex-[1_1_320px]" />
            </div>
          )}
        </main>
      </>
    );
  }

  const { run, state } = detail;
  const live = run.status === 'running';
  const allEvents = events.length ? events : detail.events;
  const act = async (path: 'retry' | 'cancel' | 'review-script', failure: string) => {
    setBusy(path);
    setActionError(null);
    try {
      await api(`/runs/${id}/${path}`, { method: 'POST' });
    } catch (err) {
      const reason = (err as Error).message.match(/"message":"([^"]+)"/)?.[1];
      setActionError(reason ? `${failure} ${reason}` : failure);
    }
    await refresh();
    setBusy(null);
    setConfirmCancel(false);
  };
  const resume = () => act('retry', "Couldn't resume the run.");
  const resuming = busy === 'retry';
  const cancellable = run.status === 'running' || run.status === 'awaiting_approval';
  const cancelActions = cancellable && (
    <div className="flex items-center gap-2">
      {confirmCancel ? (
        <>
          <span className="text-[13px] text-soft">Stop this run?</span>
          <Button variant="ghost" onClick={() => setConfirmCancel(false)} disabled={busy === 'cancel'} className="px-3.5 py-2.5">
            Keep going
          </Button>
          <Button variant="danger" onClick={() => void act('cancel', "Couldn't cancel the run.")} disabled={busy === 'cancel'} className="px-3.5 py-2.5">
            {busy === 'cancel' ? 'Cancelling…' : 'Yes, cancel'}
          </Button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmCancel(true)}
          className="rounded-xl border border-line px-3.5 py-2.5 font-semibold text-fg hover:border-line-strong"
        >
          Cancel run
        </button>
      )}
    </div>
  );

  const crumbs = [
    state.world ? { label: state.world.title, href: `/runs?world=${encodeURIComponent(state.world.id)}` } : { label: 'New world' },
    { label: run.episode ? `Episode ${run.episode}${state.script?.title && view !== 'done' ? ` · ${state.script.title}` : ''}` : (state.script?.title ?? 'New episode') },
    { label: run.run_no ? `Run #${run.run_no}` : `Run ${id.slice(0, 8)}` },
  ];
  const title = view === 'done' ? (state.script?.title ?? TITLES.done) : TITLES[view];

  return (
    <>
      <RunHeader crumbs={crumbs} title={title} startedAt={run.created_at} endedAt={run.updated_at} live={live} costUsd={Number(run.cost_usd)} actions={cancelActions}>
        <Pipeline nodes={detail.nodes} events={allEvents} failedAt={view === 'failed' ? run.current_node : view === 'rejected' ? 'guardrail' : null} />
      </RunHeader>

      <main className="flex flex-col gap-5 px-7 pt-6 pb-12">
        {actionError && (
          <div role="alert" className="rounded-xl bg-tally-wash px-4 py-3 text-sm text-[#ffc2cd]">
            {actionError}
          </div>
        )}
        {state.autoApproved && view !== 'rejected' && view !== 'cancelled' && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-lime-line bg-lime-wash px-4.5 py-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-accent">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0A0B0C" strokeWidth="2.6" strokeLinecap="round">
                  <path d="M13 3L5 14h6l-1 7 8-11h-6z" />
                </svg>
              </span>
              <div className="flex flex-col gap-0.5">
                <strong className="text-[15px]">Script approved automatically by Insights</strong>
                <span className="leading-snug text-[#d4dad0]">
                  You approved scripts like this one unchanged often enough that this run didn&apos;t wait for you. You still review the first frames.
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {detail.canReviewScript && (
                <button
                  type="button"
                  onClick={() => void act('review-script', "Couldn't reopen the script.")}
                  disabled={busy === 'review-script'}
                  className="rounded-[10px] bg-accent px-3.5 py-2.5 font-bold text-on-accent hover:brightness-110 disabled:opacity-60"
                >
                  {busy === 'review-script' ? 'Pausing…' : 'Pause and review script'}
                </button>
              )}
              <Link href="/settings" className="rounded-[10px] bg-lime-deep px-3.5 py-2.5 font-semibold text-[#e6f5b8]">
                Auto-approve settings
              </Link>
            </div>
          </div>
        )}

        {view === 'cancelled' && (
          <section role="status" className="flex max-w-[720px] flex-col gap-3.5 rounded-3xl border border-line bg-panel p-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <Chip tone="queued">Cancelled</Chip>
              <span className="text-[13px] text-muted">at {NODE_LABELS[run.current_node ?? '']?.toLowerCase() ?? 'an early step'}</span>
            </div>
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.03em]">You stopped this run.</h2>
            <p className="leading-relaxed text-soft">
              Everything finished before you cancelled is saved, so resuming picks up from there. Shots that hadn&apos;t started weren&apos;t paid for.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button onClick={resume} disabled={resuming} className="px-4.5 py-3">
                {resuming ? 'Resuming…' : 'Resume run'}
              </Button>
              <Link href="/studio" className="rounded-xl bg-raised px-4.5 py-3 font-semibold">
                Back to Home
              </Link>
              <span className="text-[13px] text-muted tabular-nums">Spent: {money(Number(run.cost_usd))}</span>
            </div>
          </section>
        )}

        {view === 'rejected' && (
          <section role="alert" className="flex max-w-[720px] flex-col gap-3.5 rounded-3xl border border-tally-line bg-panel p-7">
            <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-[14px] bg-tally-wash">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FF6B85" strokeWidth="2.2" strokeLinecap="round">
                <path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" />
                <path d="M12 8v5M12 16v.5" />
              </svg>
            </span>
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.03em]">This idea can&apos;t be made.</h2>
            <p className="text-base leading-relaxed text-soft">
              The guardrail stopped it before writing started{run.error ? <>: <span className="text-fg">{run.error}</span></> : '.'} No video was paid for.
            </p>
            <blockquote className="rounded-[14px] border border-line bg-bg px-4 py-3.5 leading-normal text-soft">Your idea: “{run.idea}”</blockquote>
            <div className="flex flex-wrap gap-2.5">
              <Link href={`/studio?idea=${encodeURIComponent(run.idea)}${run.world_id ? `&world=${run.world_id}` : ''}`} className="rounded-xl bg-accent px-4.5 py-3 font-bold text-on-accent">
                Edit idea
              </Link>
              <Link href="/studio" className="rounded-xl bg-raised px-4.5 py-3 font-semibold">
                Back to Home
              </Link>
            </div>
          </section>
        )}

        {view === 'failed' && (
          <section role="alert" className="flex max-w-[760px] flex-col gap-4 rounded-3xl border border-tally-line bg-panel p-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <Chip tone="bad">Failed</Chip>
              <span className="text-[13px] text-muted">
                {NODE_LABELS[run.current_node ?? ''] ?? 'Unknown step'}
                {vs && ` · ${vs.model}`}
              </span>
            </div>
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Stopped at {NODE_LABELS[run.current_node ?? '']?.toLowerCase() ?? 'a step'}.</h2>
            {run.error && <p className="text-base leading-relaxed text-soft">{run.error}</p>}
            <p className="leading-relaxed text-soft">Every step that finished is saved, so resuming only runs what&apos;s left.</p>
            {state.shots && state.shots.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2 text-xs">
                {state.shots.map((s, i) => {
                  const row = shotRow(s);
                  const look = { ok: 'bg-ok-wash text-ok', bad: 'bg-tally-wash text-tally-soft', review: 'bg-caution-wash text-caution', running: 'bg-raised text-soft', queued: 'bg-raised text-soft' }[row.tone];
                  return (
                    <span key={s.shotId} className={`rounded-xl p-2.5 font-semibold ${look}`}>
                      Shot {i + 1} · {row.tone === 'running' || row.tone === 'queued' ? 'not finished' : row.label.toLowerCase()}
                    </span>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <Button onClick={resume} disabled={resuming} className="px-4.5 py-3">
                {resuming ? 'Resuming…' : 'Resume from checkpoint'}
              </Button>
              <span className="text-[13px] text-muted tabular-nums">Already spent: {money(Number(run.cost_usd))}</span>
            </div>
          </section>
        )}

        {view === 'script' && state.script && <ScriptReview runId={id} script={state.script} issues={state.continuityIssues ?? []} canonNotes={state.canonNotes} maxAttempts={detail.qc.maxAttempts} onDone={refresh} />}

        {view === 'frames' && state.shots && vs && <FrameReview runId={id} shots={state.shots} script={state.script} videoSettings={vs} onDone={refresh} />}

        {(view === 'video' || view === 'shots') && state.shots && (
          <VideoQC
            runId={id}
            shots={state.shots}
            script={state.script}
            events={allEvents}
            videoSettings={vs}
            videoUsd={quote?.usd}
            qc={detail.qc}
            review={view === 'shots'}
            worldId={state.world?.id}
            onDone={refresh}
          />
        )}

        {view === 'done' && (
          <ClipResult runId={id} shots={state.shots ?? []} script={state.script} videoSettings={vs} worldId={state.world?.id} worldTitle={state.world?.title} />
        )}

        {(view === 'writing' || view === 'frames-drawing') && (
          <div className="flex flex-wrap items-start gap-6">
            <WritersRoomPanel turns={state.writersRoom ?? []} events={allEvents} startedAt={run.created_at} />
            <aside className="flex max-w-[400px] flex-[1_1_320px] flex-col gap-3.5">
              <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-panel p-4.5">
                <span className="text-xs text-muted">Your idea</span>
                <p className="text-[15px] leading-normal">{run.idea}</p>
              </div>
              {state.world && (
                <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-panel p-4.5">
                  <span className="text-xs text-muted">World</span>
                  <Link href={`/knowledge?world=${state.world.id}`} className="font-semibold hover:text-accent">
                    {state.world.title}
                  </Link>
                  <span className="text-[13px] leading-snug text-soft">{state.world.style}</span>
                  <Link href={`/characters?world=${state.world.id}`} className="text-[13px] text-soft hover:text-accent">
                    Characters
                  </Link>
                </div>
              )}
              {vs && view === 'frames-drawing' && (
                <div className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-panel p-4.5">
                  <span className="text-xs text-muted">Settings</span>
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
                    <span className="text-muted">Model</span>
                    <span>{vs.model}</span>
                    <span className="text-muted">Format</span>
                    <span>
                      {vs.aspectRatio} · {vs.resolution} · {vs.durationSec} s
                    </span>
                    <span className="text-muted">Audio</span>
                    <span>{vs.audio ? 'On · voices from the world bible' : 'Off'}</span>
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2.5 rounded-[18px] border border-lime-line bg-lime-wash p-4.5">
                <strong className="text-[15px]">{view === 'writing' ? 'Next: you review the script' : 'Next: you review the first frames'}</strong>
                <span className="leading-normal text-[#d4dad0]">
                  {view === 'writing'
                    ? 'Nothing paid runs until you approve it. You can leave this page; the run waits for you.'
                    : 'Video is only paid for after you approve the frames. You can leave this page; the run waits for you.'}
                </span>
              </div>
            </aside>
          </div>
        )}

        {view !== 'writing' && <RunDetails state={state} />}
      </main>
    </>
  );
}
