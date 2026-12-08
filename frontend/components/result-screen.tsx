'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { API, api } from '@/lib/api';

interface Clip {
  id: number;
  shot_id: string;
  url: string;
  subtitles_url: string | null;
  qc_status: string;
  qc_score: number | null;
  duration_sec: number;
  width: number;
  height: number;
  encoding: { audio: { codec: string } | null };
}

const QC_NOTE: Record<string, string> = {
  approved: 'Passed quality check',
  needs_review: 'Quality check flagged it: watch before using',
};

/**
 * The finished clip, playing where the run happened. Merging with other clips is optional and lives on the Clips page.
 */
export function ResultScreen({
  runId,
  title,
  poster,
  model,
  costUsd,
  worldId,
}: {
  runId: string;
  title: string;
  /** Approved first frame, shown before the clip plays. */
  poster?: string;
  model?: string;
  costUsd: number;
  worldId?: string;
}) {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    api<Clip[]>(`/clips?runId=${runId}`).then((rows) => setClips([...rows].sort((a, b) => a.shot_id.localeCompare(b.shot_id))));
  }, [runId]);

  if (!clips) return <div className="aspect-video w-full rounded-md bg-screen" aria-busy="true" />;
  if (clips.length === 0) {
    return (
      <p className="rounded-md border border-line bg-panel p-5 text-sm">
        This run finished without a usable clip. Check the shot notes below, then press “Resume from checkpoint” or start a new clip.
      </p>
    );
  }

  const clip = clips[Math.min(current, clips.length - 1)];
  const fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2 });

  return (
    <section aria-label="Your clip" className="overflow-hidden rounded-md bg-screen text-white">
      <div className="flex justify-center bg-screen">
        <video
          key={clip.url}
          src={`${API}${clip.url}`}
          controls
          playsInline
          preload="metadata"
          poster={poster ? `${API}${poster}` : undefined}
          width={clip.width}
          height={clip.height}
          className="max-h-[70vh] w-auto max-w-full"
          crossOrigin="anonymous"
        >
          {clip.subtitles_url && <track kind="captions" src={`${API}${clip.subtitles_url}`} srcLang="en" label="English" />}
        </video>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/10 px-5 py-4">
        <div className="min-w-0">
          <h2 className="sr-only">{title}</h2>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/70">
            <div>
              <dt className="sr-only">Length</dt>
              <dd className="tabular-nums">{Math.round(clip.duration_sec)}&nbsp;s</dd>
            </div>
            <div>
              <dt className="sr-only">Resolution</dt>
              <dd className="tabular-nums">
                {clip.width}×{clip.height}
              </dd>
            </div>
            {model && (
              <div>
                <dt className="sr-only">Model</dt>
                <dd>{model}</dd>
              </div>
            )}
            <div>
              <dt className="sr-only">Sound</dt>
              <dd>{clip.encoding.audio ? 'With sound' : 'Silent'}</dd>
            </div>
            <div>
              <dt className="sr-only">Run cost</dt>
              <dd className="tabular-nums">{fmt.format(costUsd)} total</dd>
            </div>
          </dl>
          {QC_NOTE[clip.qc_status] && (
            <p className={`mt-1 text-sm ${clip.qc_status === 'approved' ? 'text-white/70' : 'text-[#ffcf6b]'}`}>
              {QC_NOTE[clip.qc_status]}
              {clip.qc_score != null && ` (${clip.qc_score}/10)`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`${API}${clip.url}`}
            download
            className="rounded-md bg-white px-3.5 py-2 text-sm font-bold text-screen transition-colors hover:bg-white/85"
          >
            Download
          </a>
          <Link
            href={`/clips?select=${clips.map((c) => c.id).join(',')}`}
            className="rounded-md border border-white/30 px-3.5 py-2 text-sm font-bold transition-colors hover:border-white/70"
          >
            Merge with other clips
          </Link>
          <Link
            href={worldId ? `/?world=${encodeURIComponent(worldId)}` : '/'}
            className="rounded-md border border-white/30 px-3.5 py-2 text-sm font-bold transition-colors hover:border-white/70"
          >
            Make another clip in this story
          </Link>
        </div>
      </div>

      {clips.length > 1 && (
        <div role="tablist" aria-label="Clips from this run" className="flex gap-2 border-t border-white/10 px-5 py-3">
          {clips.map((c, i) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={i === current}
              onClick={() => setCurrent(i)}
              className={`rounded-sm px-2.5 py-1 text-sm transition-colors ${i === current ? 'bg-white text-screen' : 'text-white/70 hover:text-white'}`}
            >
              {c.shot_id}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
