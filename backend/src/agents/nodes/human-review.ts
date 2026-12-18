import { interrupt } from '@langchain/langgraph';
import type { AgentDeps } from '../deps.js';
import { worldOf, type State, type Update } from '../state.js';
import { HumanDecisionSchema } from '../schemas.js';

/**
 * Human-in-the-loop gate. The graph pauses (state is checkpointed) until a producer approves,
 * edits or rejects the script. Intents that are reliably approved unchanged skip this step - except for the first
 * episode of a new story: the producer has never seen that world, so it is always reviewed.
 */
export const humanReviewNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const world = await d.worlds.get(worldOf(state).id).catch(() => null);
  const firstEpisodeOfNewStory = world?.source_run === state.runId;
  if (!firstEpisodeOfNewStory && (await d.insights.shouldAutoApprove(state.runId, state.intent))) {
    return { approved: true, autoApproved: true };
  }
  const raw = interrupt({ script: state.script, continuityIssues: state.continuityIssues });
  const decision = HumanDecisionSchema.parse(raw);
  if (!decision.approved) return { approved: false, humanFeedback: decision.feedback ?? 'Rejected without notes - try a fresh take.', rewrites: 0 };
  return {
    approved: true,
    script: decision.editedScript ?? state.script,
    continuityIssues: [],
    videoSettings: decision.videoSettings ?? state.videoSettings,
  };
};
