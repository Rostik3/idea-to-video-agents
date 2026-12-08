import { interrupt } from '@langchain/langgraph';
import { z } from 'zod';
import type { AgentDeps } from '../deps.js';
import type { Shot, State, Update } from '../state.js';

export const FrameDecisionSchema = z.object({
  /** Shots whose frame should be generated again, optionally with what to change. Empty = approve all. */
  regenerate: z.array(z.object({ shotId: z.string(), note: z.string().optional() })).default([]),
});
export type FrameDecision = z.infer<typeof FrameDecisionSchema>;

/**
 * Second human-in-the-loop gate: the producer sees every first frame before any video is paid for,
 * and either approves them or sends specific frames back (with notes) for another take.
 */
export const frameReviewNode = (_d: AgentDeps) => async (state: State): Promise<Update> => {
  const raw = interrupt({
    kind: 'frames',
    frames: state.shots.map((s) => ({ shotId: s.shotId, url: s.frame?.url, status: s.frame?.status, attempt: s.frame?.attempt })),
  });
  const decision = FrameDecisionSchema.parse(raw);
  const redo = new Map(decision.regenerate.map((r) => [r.shotId, r.note]));

  const shots: Shot[] = state.shots.map((s) => {
    if (!s.frame) return s;
    if (redo.has(s.shotId) || s.frame.status === 'failed') {
      return { ...s, frame: { ...s.frame, status: 'regenerate', note: redo.get(s.shotId) ?? s.frame.note } };
    }
    return { ...s, frame: { ...s.frame, status: 'approved' } };
  });
  return { shots };
};
