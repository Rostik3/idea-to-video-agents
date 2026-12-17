'use client';

import { useState } from 'react';
import type { RunDetail, RunEvent } from '@/lib/api';
import { clock, NODE_LABELS } from '@/lib/format';
import { nodeState } from './pipeline';

type Turn = NonNullable<RunDetail['state']['writersRoom']>[number];

const AGENTS = [
  { id: 'head_writer', initials: 'LW', name: 'Lead writer', idle: 'Will shape the scenes and direct the room.' },
  { id: 'researcher', initials: 'RS', name: 'Researcher', idle: 'Will pull canon facts from the knowledge base.' },
  { id: 'screenwriter', initials: 'WR', name: 'Writer', idle: 'Will draft the scenes.' },
  { id: 'continuity', initials: 'CE', name: 'Continuity editor', idle: 'Will check the draft against canon.' },
  { id: 'dialogue_editor', initials: 'DE', name: 'Dialogue editor', idle: 'Will fit every line to subtitle length.' },
];

export const ROLE_NAMES: Record<string, string> = {
  ...Object.fromEntries(AGENTS.map((a) => [a.id, a.name])),
  producer: 'You',
  system: 'System',
};

type AgentStatus = 'working' | 'done' | 'waiting';
const LOOK: Record<AgentStatus, { label: string; dot: string; card: string; avatar: string }> = {
  working: { label: 'Working', dot: 'bg-accent live', card: 'border-lime-line', avatar: 'bg-accent text-on-accent' },
  done: { label: 'Done', dot: 'bg-ok', card: 'border-line', avatar: 'bg-raised text-fg' },
  waiting: { label: 'Waiting', dot: 'bg-muted', card: 'border-line', avatar: 'bg-raised text-muted' },
};

function agentStatus(id: string, turns: Turn[], room: ReturnType<typeof nodeState>): AgentStatus {
  if (room === 'done' || room === 'waiting') return turns.some((t) => t.from === id || t.to === id) ? 'done' : 'waiting';
  if (room !== 'running' && room !== 'retry') return 'waiting';
  const last = turns[turns.length - 1];
  if (!last) return id === 'head_writer' ? 'working' : 'waiting';
  // Whoever was handed work last is working; the head writer works whenever a sub-agent has just reported back.
  if (last.to === id) return 'working';
  if (id === 'head_writer' && last.to === 'head_writer') return 'working';
  return turns.some((t) => t.from === id) ? 'done' : 'waiting';
}

/** Live view of the agents while the script is being written, plus the run's activity feed. */
export function WritersRoomPanel({ turns, events, startedAt }: { turns: Turn[]; events: RunEvent[]; startedAt: string }) {
  const room = nodeState('writers_room', events);
  const t0 = new Date(startedAt).getTime();
  const feed = [...events].reverse().filter((e) => e.type !== 'start' || e.message);

  return (
    <section aria-labelledby="room-h" className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="room-h" className="font-display text-[22px] font-bold tracking-[-0.02em]">
          Writers&apos; room
        </h2>
        <span className="text-[13px] text-muted">Live · updates as agents work</span>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-2.5">
        {AGENTS.map((a) => {
          const st = agentStatus(a.id, turns, room);
          const look = LOOK[st];
          const latest = [...turns].reverse().find((t) => t.from === a.id || (t.to === a.id && t.from === 'head_writer'));
          return (
            <li key={a.id} className={`flex items-start gap-3 rounded-2xl border bg-panel px-4 py-3.5 ${look.card}`}>
              <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] text-xs font-bold ${look.avatar}`}>
                {a.initials}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex justify-between gap-2">
                  <strong className="text-sm">{a.name}</strong>
                  <span className="flex items-center gap-1.5 text-xs text-soft">
                    <span aria-hidden="true" className={`h-[7px] w-[7px] rounded-full ${look.dot}`} />
                    {look.label}
                  </span>
                </div>
                <span className="line-clamp-3 leading-snug text-soft">{latest?.message ?? a.idle}</span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="rounded-[18px] border border-line bg-panel">
        <h3 className="border-b border-raised px-4 py-3.5 text-sm font-semibold">Activity</h3>
        <ol aria-live="polite" className="max-h-[420px] overflow-auto py-1.5">
          {feed.map((e) => (
            <li key={e.id} className="grid grid-cols-[56px_130px_minmax(0,1fr)] gap-3 px-4 py-2 text-[13px]">
              <span className="font-mono text-muted">{clock(new Date(e.createdAt).getTime() - t0)}</span>
              <span className="truncate font-semibold text-soft">{NODE_LABELS[e.node] ?? e.node}</span>
              <span className={`break-words ${e.type === 'error' ? 'text-tally-soft' : e.type === 'retry' ? 'text-caution' : 'text-[#d4dad0]'}`}>{e.message}</span>
            </li>
          ))}
          {feed.length === 0 && <li className="px-4 py-2 text-[13px] text-muted">Starting…</li>}
        </ol>
      </div>
    </section>
  );
}

/** Everything the agents produced, for people who want to look under the hood. */
export function RunDetails({ state }: { state: RunDetail['state'] }) {
  const [open, setOpen] = useState<number | null>(null);
  const turns = state.writersRoom ?? [];
  const sheets = [
    ['Character sheet', state.characterSheet],
    ['Voices', state.voiceSheet],
  ] as const;
  const hasSheets = sheets.some(([, sheet]) => sheet && Object.keys(sheet).length > 0);
  if (!state.plan && turns.length === 0 && !hasSheets) return null;

  return (
    <details className="group rounded-[18px] border border-line bg-panel">
      <summary className="flex items-center justify-between px-4 py-3.5 text-sm font-semibold">
        Run details
        <span aria-hidden="true" className="text-accent group-open:hidden">
          +
        </span>
        <span aria-hidden="true" className="hidden text-accent group-open:inline">
          −
        </span>
      </summary>
      <div className="grid gap-5 border-t border-raised p-4 lg:grid-cols-2">
        {state.plan && (
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Plan</h3>
            <p>
              <span className="text-muted">Logline:</span> {state.plan.logline}
            </p>
            {state.plan.acts.map((a) => (
              <div key={a.act}>
                <div className="font-medium">
                  Act {a.act}: <span className="font-normal text-soft">{a.goal}</span>
                </div>
                <ul className="ml-4 list-disc text-soft">
                  {a.scenes.map((s) => (
                    <li key={s.sceneId}>
                      {s.location}: {s.beat}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {sheets.map(
          ([title, sheet]) =>
            sheet &&
            Object.keys(sheet).length > 0 && (
              <div key={title} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{title}</h3>
                <dl className="flex flex-col gap-2">
                  {Object.entries(sheet).map(([name, text]) => (
                    <div key={name}>
                      <dt className="font-medium">{name}</dt>
                      <dd className="text-soft">{text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ),
        )}
        {turns.length > 0 && (
          <div className="flex flex-col gap-2 lg:col-span-2">
            <h3 className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Writers&apos; room transcript</h3>
            <ol className="flex flex-col gap-2">
              {turns.map((t, i) => (
                <li key={i} className={`border-l-2 py-1 pl-3 ${t.from === 'head_writer' ? 'border-accent' : 'ml-6 border-line'}`}>
                  <button type="button" className="w-full text-left" aria-expanded={t.payload != null ? open === i : undefined} onClick={() => setOpen(open === i ? null : i)}>
                    <span className="text-xs font-bold">{ROLE_NAMES[t.from] ?? t.from}</span>
                    <span className="text-xs text-muted"> to {ROLE_NAMES[t.to] ?? t.to}</span>
                    <p className="mt-0.5 text-soft">{t.message}</p>
                  </button>
                  {open === i && t.payload != null && (
                    <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-bg p-2 font-mono text-xs whitespace-pre-wrap">
                      {typeof t.payload === 'string' ? t.payload : JSON.stringify(t.payload, null, 2)}
                    </pre>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </details>
  );
}
