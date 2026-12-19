import type { RunEvent } from '@/lib/api';
import { NODE_LABELS } from '@/lib/format';

/** The steps that wait for the producer (shot review only when QC runs out of tries). */
export const GATES = ['human_review', 'frame_review', 'shot_review'];

export type NodeState = 'idle' | 'running' | 'done' | 'retry' | 'error' | 'waiting';

export function nodeState(node: string, events: RunEvent[]): NodeState {
  const last = [...events].reverse().find((e) => e.node === node && e.type !== 'info');
  if (!last) return 'idle';
  return ({ start: 'running', done: 'done', retry: 'retry', error: 'error', interrupt: 'waiting', status: 'done', info: 'running' } as const)[last.type];
}

const BAR: Record<NodeState, string> = {
  idle: 'bg-line',
  done: 'bg-accent',
  running: 'sweep',
  retry: 'bg-caution',
  waiting: 'bg-caution',
  error: 'bg-tally',
};
const TEXT: Record<NodeState, string> = {
  idle: 'text-muted',
  done: 'text-soft font-medium',
  running: 'text-accent font-bold',
  retry: 'text-caution font-bold',
  waiting: 'text-caution font-bold',
  error: 'text-tally font-bold',
};
const SAY: Record<NodeState, string> = {
  idle: 'not started',
  done: 'done',
  running: 'running',
  retry: 'retrying',
  waiting: 'waiting for you',
  error: 'failed',
};

/** One bar per step. The memory step runs after the clip is saved and isn't shown; shot review only once a run reaches it. */
export function Pipeline({ nodes, events, failedAt }: { nodes: string[]; events: RunEvent[]; failedAt?: string | null }) {
  const steps = nodes.filter((n) => n !== 'memory_writer' && (n !== 'shot_review' || events.some((e) => e.node === 'shot_review')));
  const states = steps.map((n) => (n === failedAt ? 'error' : nodeState(n, events)));
  const current = states.findIndex((s) => s === 'running' || s === 'waiting' || s === 'error' || s === 'retry');
  const summary =
    current < 0
      ? states.every((s) => s === 'done')
        ? 'Pipeline complete'
        : 'Pipeline'
      : `Pipeline: step ${current + 1} of ${steps.length}, ${NODE_LABELS[steps[current]]}, ${SAY[states[current]]}`;

  return (
    <ol
      aria-label={summary}
      className="grid gap-1 py-3.5 max-md:!grid-cols-6"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((n, i) => {
        const st = states[i];
        return (
          <li key={n} aria-current={i === current ? 'step' : undefined} className="flex min-w-0 flex-col gap-2">
            <span aria-hidden="true" className={`block h-2 rounded ${BAR[st]}`} />
            <span className={`truncate text-[11px] leading-tight ${TEXT[st]}`}>
              {NODE_LABELS[n] ?? n}
              {GATES.includes(n) && ' · you'}
              <span className="sr-only">: {SAY[st]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
