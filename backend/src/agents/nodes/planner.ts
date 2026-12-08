import type { AgentDeps } from '../deps.js';
import { worldOf, type State, type Update } from '../state.js';
import { PlanSchema } from '../schemas.js';
import { asData, DATA_RULE } from '../guardrails.js';
import { storyBudget } from '../audio.js';

/** Showrunner: hierarchical planning - episode goal -> acts -> scene beats. */
export const plannerNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const world = worldOf(state);
  const budget = storyBudget(state.videoSettings.durationSec);
  const kb = await d.search.search(world.id, state.idea, 4);
  const plan = await d.llm.structured({
    name: 'planner',
    effort: 'medium',
    system:
      `You are the showrunner of "${world.title}", a short animated story. Break an episode idea into a hierarchical plan: ` +
      'an overall logline and theme, then acts with goals, then scenes with one beat each. ' +
      `The episode is ONE continuous video clip of exactly ${budget.seconds} seconds: use 1-${Math.min(2, budget.scenes)} act(s) and ` +
      `${budget.scenes === 1 ? 'exactly 1 scene' : `at most ${budget.scenes} scenes`} in total - one clear, small moment, not a whole adventure. ` +
      'Use only established characters and locations unless the idea requires a new one. ' +
      DATA_RULE,
    content: [
      `Episode idea: ${state.idea}`,
      asData('kb', { passages: kb.hits.map((h) => h.content), graphFacts: kb.graphFacts }),
      asData('memory', state.memories.length ? state.memories : 'No previous episodes.'),
    ].join('\n\n'),
    schema: PlanSchema,
  });
  return { plan };
};
