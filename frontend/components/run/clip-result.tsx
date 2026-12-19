'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { API, api, type Script, type Shot } from '@/lib/api';
import type { VideoSettings } from '@/lib/video';
import { aspect, sceneTimes, timecode } from '@/lib/format';
import { ExportDialog } from './export-dialog';
import { Arrow, Chip, ErrorCard, Skeleton } from '@/components/ui';

interface Clip {
  id: number;
  shot_id: string;
  url: string;
  subtitles_url: string | null;
  subtitle: string;
  qc_status: string;
  qc_score: number | null;
  duration_sec: number;
  width: number;
  height: number;
  encoding: { audio: { codec: string } | null };
}

/** The finished clip, its quality check and scenes, and where to go next. */
export function ClipResult({
  runId,
  shots,
  script,
  videoSettings,
  worldId,
  worldTitle,
}: {
  runId: string;
  shots: Shot[];
  script?: Script | null;
  videoSettings?: VideoSettings;
  worldId?: string;
  worldTitle?: string;
}) {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);
  const [exporting, setExporting] = useState(false);

  const load = () => {
    setFailed(false);
    api<Clip[]>(`/clips?runId=${runId}`)
      .then((rows) => setClips([...rows].sort((a, b) => a.shot_id.localeCompare(b.shot_id))))
      .catch(() => setFailed(true));
  };
  useEffect(load, [runId]);

  if (failed)
    return (
      <ErrorCard
        title="This clip couldn't be loaded."
        action={
          <button type="button" onClick={load} className="self-start rounded-[10px] bg-fg px-4 py-2.5 font-bold text-on-accent">
            Try again
          </button>
        }
      >
        The file is safe in your library. Check that the API is running, then try again.
      </ErrorCard>
    );

  if (!clips)
    return (
      <div aria-busy="true" aria-label="Loading clip" className="flex flex-wrap gap-8">
        <Skeleton className="aspect-9/16 w-[360px] max-w-full rounded-[22px]" />
        <div className="flex flex-[1_1_320px] flex-col gap-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );

  if (clips.length === 0)
    return (
      <ErrorCard title="This run finished without a usable clip.">
        Check the shot notes in the run details, then resume from the checkpoint or start a new clip.
      </ErrorCard>
    );

  const clip = clips[Math.min(current, clips.length - 1)];
  const scored = shots.filter((s) => s.qc);
  const avg = (k: 'promptAdherence' | 'characterConsistency' | 'technicalQuality') =>
    scored.length ? (scored.reduce((n, s) => n + s.qc![k], 0) / scored.length).toFixed(1) : '—';
  const flagged = shots.filter((s) => s.status === 'needs_review').length;
  const audioOk = !videoSettings?.audio ? null : !scored.some((s) => s.qc!.issues.some((x) => /audio/i.test(x)));
  // One clip usually plays every scene: place them in it by the script's scene lengths. Several clips: one row each.
  const total = clips.reduce((n, c) => n + Number(c.duration_sec), 0);
  let t = 0;
  const scenes =
    script && script.scenes.length > 1 && clips.length === 1
      ? sceneTimes(script.scenes, Math.round(total)).map((x, i) => ({ at: x.start, label: script.scenes[i].location, key: script.scenes[i].sceneId }))
      : shots.map((s) => {
          const at = t;
          t += s.durationSec;
          return { at, label: script?.scenes.find((x) => x.sceneId === s.sceneId)?.location ?? s.camera, key: s.shotId };
        });
  const sampleLine =
    shots.flatMap((s) => s.dialogue ?? []).find((d) => d.line.trim())?.line ?? (clips.find((c) => c.subtitle?.trim())?.subtitle.trim() || null);

  return (
    <div className="flex flex-wrap items-start gap-8">
      <figure className="m-0 flex w-[360px] max-w-full shrink-0 flex-col gap-2.5">
        <div className="relative overflow-hidden rounded-[22px] border border-line bg-screen" style={{ aspectRatio: aspect(videoSettings?.aspectRatio) }}>
          <video
            key={clip.url}
            src={`${API}${clip.url}`}
            controls
            playsInline
            preload="metadata"
            poster={shots[0]?.frame?.url ? `${API}${shots[0].frame.url}` : undefined}
            crossOrigin="anonymous"
            className="absolute inset-0 h-full w-full object-contain"
          >
            {clip.subtitles_url && <track kind="captions" src={`${API}${clip.subtitles_url}`} srcLang="en" label="English" default />}
          </video>
        </div>
        <figcaption className="text-[13px] text-muted">
          {clip.subtitles_url ? 'Subtitles are a track in the player. Turn them on or off with CC.' : 'This clip has no dialogue, so no subtitles.'}
        </figcaption>
        {clips.length > 1 && (
          <div role="tablist" aria-label="Clips from this run" className="flex flex-wrap gap-1.5">
            {clips.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={i === current}
                onClick={() => setCurrent(i)}
                className={`rounded-lg px-2.5 py-1 text-[13px] font-semibold ${i === current ? 'bg-fg text-on-accent' : 'bg-raised text-soft'}`}
              >
                {c.shot_id}
              </button>
            ))}
          </div>
        )}
      </figure>

      <div className="flex max-w-[640px] min-w-0 flex-[1_1_380px] flex-col gap-3.5">
        <section aria-labelledby="qc-h" className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-4.5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="qc-h" className="text-[15px] font-semibold">
              Quality check
            </h2>
            {flagged ? (
              <Chip tone="review">
                {flagged} {flagged === 1 ? 'shot needs' : 'shots need'} a look
              </Chip>
            ) : (
              <Chip tone="ok">
                All {shots.length} {shots.length === 1 ? 'shot' : 'shots'} passed
              </Chip>
            )}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2 tabular-nums">
            {[
              ['Prompt match', avg('promptAdherence')],
              ['Character', avg('characterConsistency')],
              ['Technical', avg('technicalQuality')],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 rounded-xl bg-raised p-3">
                <span className="text-xs text-muted">{k}</span>
                <strong className="text-[22px]">
                  {v}
                  <span className="text-xs font-normal text-muted"> /10</span>
                </strong>
              </div>
            ))}
            <div className="flex flex-col gap-0.5 rounded-xl bg-raised p-3">
              <span className="text-xs text-muted">Audio</span>
              <strong className={`text-[22px] ${audioOk === null ? 'text-muted' : audioOk ? 'text-ok' : 'text-tally-soft'}`}>
                {audioOk === null ? 'Off' : audioOk ? 'Pass' : 'Fail'}
              </strong>
            </div>
          </div>
          {flagged > 0 && <p className="text-[13px] text-caution">Shots flagged after their last try are kept in the clip. Watch them before you use it.</p>}
        </section>

        <section aria-labelledby="sc-h" className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-panel p-4.5">
          <h2 id="sc-h" className="text-[15px] font-semibold">
            Scenes
          </h2>
          <ol className="flex flex-col">
            {scenes.map((s, i) => (
              <li key={s.key} className={`grid grid-cols-[52px_minmax(0,1fr)] gap-2.5 py-2 ${i < scenes.length - 1 ? 'border-b border-raised' : ''}`}>
                <span className="font-mono text-xs text-muted">{timecode(s.at)}</span>
                <span>{s.label}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setExporting(true)} className="flex items-center gap-2 rounded-xl bg-fg px-4 py-3 font-bold text-on-accent hover:bg-soft">
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            Export
          </button>
          <Link href={`/clips?select=${clips.map((c) => c.id).join(',')}`} className="rounded-xl bg-raised px-4 py-3 font-semibold hover:text-accent">
            Add to stitch
          </Link>
        </div>

        <ExportDialog
          open={exporting}
          onClose={() => setExporting(false)}
          runId={runId}
          title={script?.title ?? 'episode'}
          sampleLine={sampleLine}
          posterUrl={shots[0]?.frame?.url ?? clip.url}
          aspectRatio={videoSettings?.aspectRatio}
        />

        {worldId && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-lime-line bg-lime-wash p-4.5">
            <div className="flex flex-col gap-1">
              <strong className="text-[15px]">What happens next in {worldTitle ?? 'this story'}?</strong>
              <span className="text-[#d4dad0]">The next episode starts from everything canon knows after this one.</span>
            </div>
            <Link href={`/studio?world=${encodeURIComponent(worldId)}`} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-3 font-bold text-on-accent hover:brightness-110">
              Continue story
              <Arrow />
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
