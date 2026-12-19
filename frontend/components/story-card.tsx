'use client';

import Link from 'next/link';
import { API, type RunSummary, type World } from '@/lib/api';
import { ago, epLabel, NODE_LABELS } from '@/lib/format';
import { Arrow } from '@/components/ui';
import { useResume } from '@/components/runs-table';

/**
 * A story on Home and All stories: poster, episode count, the last episode, its cast and the one next step
 * (write the next episode, watch the run in progress, or resume the one that stopped).
 */
export function StoryCard({
  world,
  last,
  posterUrl,
  cast,
  onWrite,
  premise,
}: {
  world: World;
  /** The world's newest run. */
  last?: RunSummary;
  posterUrl?: string;
  cast: string[];
  /** Without it, "Write episode N" links to Home with the world picked. */
  onWrite?: (worldId: string) => void;
  /** Show the world's premise (All stories). */
  premise?: boolean;
}) {
  const resume = useResume();
  const live = last && (last.status === 'running' || last.status === 'awaiting_approval');
  const failed = last && (last.status === 'failed' || last.status === 'cancelled');
  const next = world.episodes + 1;
  const ep = epLabel(world.episodes);

  let line: string;
  if (failed) line = `${epLabel(last.episode) ?? 'Last run'} stopped at ${NODE_LABELS[last.current_node ?? ''] ?? 'a step'}`;
  else if (live) line = `${epLabel(last.episode) ?? 'A run'} is ${last.status === 'running' ? 'generating' : 'waiting for you'}`;
  else if (world.last_title) line = `last: ${world.last_title}${world.last_episode_at ? ` · ${ago(world.last_episode_at)}` : ''}`;
  else line = 'No finished episodes yet';

  const write = 'inline-flex items-center gap-2 rounded-xl bg-accent px-3.5 py-2.5 font-bold text-on-accent hover:brightness-110';
  return (
    <article className="flex gap-4 rounded-[20px] border border-line bg-panel p-3.5">
      <div className="relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-xl bg-[#22301c]">
        {posterUrl && (
          <video src={`${API}${posterUrl}#t=0.5`} muted playsInline preload="metadata" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
        )}
        {ep && <span className="absolute top-1.5 left-1.5 rounded-md bg-bg/85 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-fg">{ep}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-xs text-muted">What happens next in</span>
        <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">{world.title}</h2>
        <span className={`text-[13px] ${failed ? 'text-tally-soft' : 'text-soft'}`}>
          {world.episodes} {world.episodes === 1 ? 'episode' : 'episodes'} · {line}
        </span>
        {premise && world.premise && <p className="line-clamp-3 text-[13px] leading-snug text-muted">{world.premise}</p>}
        {cast.length > 0 && (
          <div className="mt-0.5 flex flex-wrap gap-1.5">
            {cast.slice(0, 2).map((n) => (
              <span key={n} className="rounded-md bg-raised px-2 py-0.5 text-xs">
                {n}
              </span>
            ))}
            {cast.length > 2 && <span className="rounded-md bg-raised px-2 py-0.5 text-xs text-muted">+{cast.length - 2}</span>}
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {live ? (
            <Link href={`/runs/${last.id}`} className="inline-flex items-center gap-2 rounded-xl bg-raised px-3.5 py-2.5 font-semibold hover:text-accent">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
              View run
            </Link>
          ) : failed ? (
            <button type="button" onClick={() => resume(last.id)} className="rounded-xl bg-raised px-3.5 py-2.5 font-semibold hover:text-accent">
              Resume from checkpoint
            </button>
          ) : onWrite ? (
            <button type="button" onClick={() => onWrite(world.id)} className={write}>
              Write episode {next}
              <Arrow />
            </button>
          ) : (
            <Link href={`/studio?world=${encodeURIComponent(world.id)}`} className={write}>
              Write episode {next}
              <Arrow />
            </Link>
          )}
          {premise && (
            <Link href={`/runs?world=${encodeURIComponent(world.id)}`} className="px-1.5 text-[13px] text-soft hover:text-accent">
              {world.runs} {world.runs === 1 ? 'run' : 'runs'}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
