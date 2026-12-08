import type { AgentDeps } from '../deps.js';
import { worldOf, type State, type Update } from '../state.js';
import { MemoryExtractionSchema } from '../schemas.js';
import { asData } from '../guardrails.js';

/** Writes what the episode established back into long-term memory and the knowledge graph. */
export const memoryWriterNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const script = state.script!;
  const world = worldOf(state).id;
  const extraction = await d.llm.structured({
    name: 'memory_writer',
    role: 'fast',
    effort: 'low',
    system:
      'Extract what this produced episode adds to the story canon: new facts (events that happened, relationships that changed), ' +
      'and the entities/relations involved. Use canonical names where possible.',
    content: asData('script', script),
    schema: MemoryExtractionSchema,
  });
  for (const fact of extraction.facts) await d.memory.remember(world, `[${script.title}] ${fact}`, 'episode_fact', state.runId);
  await d.knowledge.applyExtraction(world, extraction, (name) => d.graph.linkToEpisode(world, name, state.runId, script.title), `episode:${state.runId}`);
  return {};
};
