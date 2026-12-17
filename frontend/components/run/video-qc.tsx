'use client';

import { useEffect, useState } from 'react';
import { API, type RunEvent, type Script, type Shot } from '@/lib/api';
import type { VideoSettings } from '@/lib/video';
import { clock } from '@/lib/format';
import { Chip, money, type Tone } from '@/components/ui';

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
      return { label: `Needs review · ${shot.attempts} tries`, tone: 'review', progress: 100, bar: 'bg-caution' };
    case 'failed':
      return { label: 'Failed', tone: 'bad', progress: 100, bar: 'bg-tally' };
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

/** Video generation and automatic quality control, one row per shot. */
export function VideoQC({
  runId,
  shots,
  script,
  events,
  videoSettings,
  videoUsd,
}: {
  runId: string;
  shots: Shot[];
  script?: Script | null;
  events: RunEvent[];
  videoSettings?: VideoSettings;
  videoUsd?: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const provider = providerStatus(events);
  const via = [...provider.values()].find((p) => p.latest.via)?.latest.via;
  const regenerations = shots.reduce((n, s) => n + Math.max(0, s.attempts - 1), 0);
  const location = (s: Shot) => script?.scenes.find((x) => x.sceneId === s.sceneId)?.location ?? s.camera;

  return (
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Shots" className="min-w-0 flex-[999_1_680px] overflow-x-auto rounded-[18px] border border-line bg-panel">
        <table className="w-full min-w-[860px] border-separate border-spacing-0 [&_td]:border-b [&_td]:border-raised [&_td]:p-3.5 [&_th]:border-b [&_th]:border-raised [&_th]:p-3.5 [&_th]:text-left [&_tr:last-child>*]:border-b-0">
          <thead>
            <tr className="text-xs text-muted [&>th]:font-medium">
              <th scope="col" className="w-[24%]">
                Shot
              </th>
              <th scope="col" className="w-[22%]">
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
              <th scope="col" className="w-[9%] !text-right">
                Audio
              </th>
              <th scope="col" className="w-[15%] !text-right">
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
              const bg = s.status === 'needs_review' ? 'bg-[#1f1a0c]' : '';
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
                  <td className={`text-right tabular-nums ${cell(qc?.characterConsistency)}`}>{score(qc?.characterConsistency)}</td>
                  <td className={`text-right tabular-nums ${cell(qc?.technicalQuality)}`}>{score(qc?.technicalQuality)}</td>
                  <td className={`text-right ${audio === 'Fail' ? 'font-bold text-tally-soft' : audio === 'Pass' ? 'text-ok' : 'text-muted'}`}>{audio}</td>
                  <td className="text-right">
                    {file && (
                      <a href={`${API}/media/runs/${runId}/${file}`} target="_blank" rel="noreferrer" className="text-[13px] hover:text-accent">
                        Preview
                      </a>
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
          <span className="text-xs text-muted">Video estimate</span>
          <span className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em]">{money(videoUsd)}</span>
          <div className="flex justify-between text-[13px] text-soft">
            <span>Automatic regenerations</span>
            <span>{regenerations}</span>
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
          have sound has an audio track. Shots below the bar are regenerated automatically with a refined prompt. When the tries run out, the shot is kept and
          flagged for you.
        </div>
      </aside>
    </div>
  );
}
