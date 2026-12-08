'use client';

import { useEffect, useState } from 'react';
import type { RunEvent } from '@/lib/api';
import { Card } from '@/components/ui';

interface StatusPayload {
  kind: 'video_status';
  shotId: string;
  attempt: number;
  status: 'submitted' | 'queued' | 'in_progress' | 'downloading' | 'completed' | 'failed';
  via?: 'webhook' | 'polling';
  requestId?: string;
  error?: string;
  willRetry?: boolean;
}

const LABEL: Record<StatusPayload['status'], string> = {
  submitted: 'sending to Higgsfield',
  queued: 'queued at Higgsfield',
  in_progress: 'rendering',
  downloading: 'downloading',
  completed: 'done',
  failed: 'failed',
};

const DOT: Record<StatusPayload['status'], string> = {
  submitted: 'bg-ink animate-pulse',
  queued: 'bg-caution animate-pulse',
  in_progress: 'bg-ink animate-pulse',
  downloading: 'bg-ink animate-pulse',
  completed: 'bg-ok',
  failed: 'bg-tally',
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * "Waiting for Higgsfield" panel: one row per shot with its current status, how long it has been in that
 * status, and the total time since it was sent. Built from the video_status events the worker emits.
 */
export function VideoProgress({ events }: { events: RunEvent[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Only the latest video step matters (a QC regeneration starts a new one).
  const lastStart = events.map((e) => e.node === 'video' && e.type === 'start').lastIndexOf(true);
  const updates = events.slice(lastStart + 1).filter((e) => (e.payload as StatusPayload | undefined)?.kind === 'video_status');
  if (updates.length === 0) return null;

  const shots = new Map<string, { latest: StatusPayload; since: number; sentAt: number }>();
  for (const e of updates) {
    const p = e.payload as StatusPayload;
    const at = new Date(e.createdAt).getTime();
    const prev = shots.get(p.shotId);
    const sameAttempt = prev?.latest.attempt === p.attempt;
    shots.set(p.shotId, {
      latest: p,
      sentAt: sameAttempt ? prev!.sentAt : at, // a BullMQ retry restarts the clock
      since: sameAttempt && prev!.latest.status === p.status ? prev!.since : at,
    });
  }

  const rows = [...shots.entries()].sort(([a], [b]) => a.localeCompare(b));
  const done = rows.filter(([, s]) => s.latest.status === 'completed').length;
  const via = rows.find(([, s]) => s.latest.via)?.[1].latest.via;

  return (
    <Card
      title={`Generating on Higgsfield: ${done} of ${rows.length} done`}
      right={via && <span className="text-xs text-muted">updates via {via === 'webhook' ? 'webhook (polling as backup)' : 'polling every 5s'}</span>}
    >
      <ul className="space-y-2 text-sm">
        {rows.map(([shotId, { latest, since, sentAt }]) => {
          const finished = latest.status === 'completed' || (latest.status === 'failed' && !latest.willRetry);
          return (
            <li key={shotId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[latest.status]}`} />
              <span className="w-14 font-medium">{shotId}</span>
              <span className={latest.status === 'failed' ? 'text-tally' : ''}>
                {LABEL[latest.status]}
                {latest.status === 'failed' && (latest.willRetry ? ', retrying' : '')}
                {latest.attempt > 1 && <span className="text-muted"> (attempt {latest.attempt})</span>}
              </span>
              {!finished && <span className="tabular-nums text-xs text-muted tabular-nums">{clock(now - since)} in this state</span>}
              <span className="ml-auto tabular-nums text-xs text-muted tabular-nums">{finished ? 'took' : 'total'} {clock((finished ? since : now) - sentAt)}</span>
              {latest.error && <span className="w-full pl-5 text-xs text-tally">{latest.error}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
