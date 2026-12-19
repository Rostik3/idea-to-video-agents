'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type RunSummary } from '@/lib/api';
import { ago, episodeLine, NODE_LABELS } from '@/lib/format';
import { Badge, money } from '@/components/ui';

const STATUS_STEP: Record<string, string> = { completed: 'In library', rejected: 'Guardrail' };

/** A paused run stops after the node before its gate, so keyframes means the frame review is waiting. */
const atFrameGate = (r: RunSummary) => r.current_node === 'keyframes' || r.current_node === 'frame_review';
const atShotGate = (r: RunSummary) => r.current_node === 'qc' || r.current_node === 'shot_review';
export const gateOf = (r: RunSummary) => (atFrameGate(r) ? 'frames' : atShotGate(r) ? 'shots' : 'script');
export const stepOf = (r: RunSummary) =>
  r.status === 'awaiting_approval'
    ? { frames: 'Frame review', shots: 'Shot review', script: 'Script review' }[gateOf(r)]
    : (STATUS_STEP[r.status] ?? NODE_LABELS[r.current_node ?? ''] ?? '—');

/** Resume a failed or cancelled run from its checkpoint, then open it. */
export function useResume() {
  const router = useRouter();
  return async (id: string) => {
    await api(`/runs/${id}/retry`, { method: 'POST' }).catch(() => {});
    router.push(`/runs/${id}`);
  };
}

/** Story · episode, status, step, started, cost and the one next action, per run. */
export function RunsTable({ runs, onEdit, showRunNo }: { runs: RunSummary[]; onEdit?: (r: RunSummary) => void; showRunNo?: boolean }) {
  const resume = useResume();
  return (
    <div className="overflow-x-auto rounded-[18px] border border-line bg-panel">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 [&_td]:border-b [&_td]:border-raised [&_td]:px-4 [&_td]:py-3.5 [&_th]:border-b [&_th]:border-raised [&_th]:px-4 [&_th]:py-3.5 [&_th]:text-left [&_tr:last-child>*]:border-b-0">
        <thead>
          <tr className="text-xs text-muted [&>th]:font-medium">
            {showRunNo && (
              <th scope="col" className="w-[7%]">
                Run
              </th>
            )}
            <th scope="col" className="w-[30%]">
              Story · episode
            </th>
            <th scope="col" className="w-[14%]">
              Status
            </th>
            <th scope="col" className="w-[14%]">
              Step
            </th>
            <th scope="col" className="w-[12%]">
              Started
            </th>
            <th scope="col" className="w-[9%] !text-right">
              Cost
            </th>
            <th scope="col" className="w-[14%] !text-right">
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id}>
              {showRunNo && <td className="text-muted tabular-nums">{r.run_no ? `#${r.run_no}` : '—'}</td>}
              <th scope="row" className="font-medium">
                <div className="flex max-w-[380px] flex-col gap-0.5">
                  <span>{r.world_title ?? (r.status === 'running' ? 'New world · being created' : 'New world')}</span>
                  {r.status !== 'rejected' && (r.world_id || r.title) ? (
                    <span className="truncate text-xs text-muted" title={r.idea}>
                      {episodeLine(r)}
                    </span>
                  ) : (
                    <span className="truncate text-xs text-muted" title={r.idea}>
                      {r.idea}
                    </span>
                  )}
                </div>
              </th>
              <td>
                <Badge>{r.status}</Badge>
              </td>
              <td className="text-soft">{stepOf(r)}</td>
              <td className="text-muted">{ago(r.created_at)}</td>
              <td className="text-right tabular-nums">{money(Number(r.cost_usd))}</td>
              <td className="text-right">
                <RunAction run={r} onResume={resume} onEdit={onEdit} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunAction({ run, onResume, onEdit }: { run: RunSummary; onResume: (id: string) => void; onEdit?: (r: RunSummary) => void }) {
  const link = 'text-[13px] text-fg hover:text-accent';
  if (run.status === 'awaiting_approval') {
    const gate = { frames: 'Review frames', shots: 'Review shots', script: 'Review script' }[gateOf(run)];
    return (
      <Link href={`/runs/${run.id}`} className="rounded-[9px] bg-accent px-3 py-[7px] text-[13px] font-bold text-on-accent hover:brightness-110">
        {gate}
      </Link>
    );
  }
  if (run.status === 'failed' || run.status === 'cancelled')
    return (
      <button type="button" onClick={() => onResume(run.id)} className={link}>
        Resume
      </button>
    );
  if (run.status === 'rejected')
    return onEdit ? (
      <button type="button" onClick={() => onEdit(run)} className={link}>
        Edit idea
      </button>
    ) : (
      <Link href={`/studio?idea=${encodeURIComponent(run.idea)}${run.world_id ? `&world=${encodeURIComponent(run.world_id)}` : ''}`} className={link}>
        Edit idea
      </Link>
    );
  return (
    <Link href={`/runs/${run.id}`} className={link}>
      {run.status === 'completed' ? 'Open clip' : 'View'}
    </Link>
  );
}
