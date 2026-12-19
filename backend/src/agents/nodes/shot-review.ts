import { interrupt } from '@langchain/langgraph';
import { z } from 'zod';
import type { AgentDeps } from '../deps.js';
import type { Shot, State, Update } from '../state.js';

export const ShotDecisionSchema = z.object({
  /** Shots to generate once more, optionally with what to change. Every other shot under review is accepted as it is. */
  retry: z.array(z.object({ shotId: z.string(), note: z.string().max(500).optional() })).default([]),
});
export type ShotDecision = z.infer<typeof ShotDecisionSchema>;

/** Shots QC couldn't pass (or that kept failing to generate) and the producer hasn't decided on yet. */
export const awaitingReview = (s: Shot) => (s.status === 'needs_review' || s.status === 'failed') && !s.accepted;

/**
 * Third human-in-the-loop gate, reached only when QC ran out of tries on some shot: the producer keeps that
 * shot as it is (Accept) or pays for one more generation (Retry, optionally with a note for the prompt).
 * A retried shot goes through QC again and comes back here if it still doesn't pass.
 */
export const shotReviewNode = (_d: AgentDeps) => async (state: State): Promise<Update> => {
  const raw = interrupt({
    kind: 'shots',
    shots: state.shots.filter(awaitingReview).map((s) => ({ shotId: s.shotId, status: s.status, attempts: s.attempts, qc: s.qc })),
  });
  const decision = ShotDecisionSchema.parse(raw);
  const retry = new Map(decision.retry.map((r) => [r.shotId, r.note?.trim()]));

  const shots: Shot[] = state.shots.map((s) => {
    if (!awaitingReview(s)) return s;
    if (!retry.has(s.shotId)) return { ...s, accepted: true };
    const note = retry.get(s.shotId);
    return { ...s, status: 'regenerate', prompt: note ? `${s.prompt}\n\nProducer's note for this take: ${note}` : s.prompt };
  });
  return { shots };
};
