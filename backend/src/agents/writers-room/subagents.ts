import type { AgentDeps } from '../deps.js';
import { ContinuitySchema, ScriptSchema, WriterScriptSchema, type ContinuityIssue, type Plan, type Script } from '../schemas.js';
import { asData, DATA_RULE } from '../guardrails.js';
import { kbTools } from '../tools/kb-tools.js';
import { storyBudget } from '../audio.js';

/**
 * Specialist sub-agents of the writers' room. Each one is an independent Claude call with its own
 * system prompt and only the context it needs (context isolation) - the head writer sees their
 * results, never their prompts or intermediate tool traffic.
 */
export interface RoomContext {
  /** Length of the single clip this script becomes. */
  durationSec: number;
  /** Story world id: research and continuity only ever look at this world's canon. */
  world: string;
  idea: string;
  plan: Plan;
  memories: string[];
  research: string[];
  draft: Script | null;
}

/** Researcher: a nested agent with its own tools (KB search, graph lookup, memory recall). */
export async function researcherAgent(d: AgentDeps, ctx: RoomContext, focus: string) {
  const result = await d.llm.toolLoop({
    effort: 'low',
    system:
      'You are the researcher of a writers room. Use the tools to look up canon, then reply with concise notes: ' +
      'canonical names, visual traits, personalities, relationships, abilities, fears and world rules. ' +
      DATA_RULE,
    prompt: `Research focus from the head writer: ${focus}\n\n${asData('plan', ctx.plan)}`,
    tools: kbTools(ctx.world, d.search, d.graph, d.memory),
  });
  return { notes: result.text, toolCalls: result.calls };
}

/** Screenwriter: writes or revises the full script as structured output. */
export async function writerAgent(d: AgentDeps, ctx: RoomContext, instructions: string) {
  return d.llm.structured({
    name: 'writer',
    effort: 'medium',
    system:
      'You are the screenwriter in a writers room for a short animated series. Write the script for the planned scenes: ' +
      `vivid visual action and short, characterful dialogue. It becomes ONE video clip of exactly ${ctx.durationSec} seconds, so all ` +
      `dialogue together must be at most ${storyBudget(ctx.durationSec).words} words (spoken at ~2.5 words per second); fewer is fine. ` +
      `Give every scene its length in whole seconds; together they add up to exactly ${ctx.durationSec} seconds, and a scene with dialogue lasts long enough to speak it. ` +
      'Stay faithful to canon in the research notes and follow the head writer instructions exactly. ' +
      DATA_RULE,
    content: [
      asData('plan', ctx.plan),
      asData('research', ctx.research.join('\n\n') || 'No research yet.'),
      ...(ctx.draft ? [asData('script', ctx.draft), 'Revise the script above.'] : []),
      `Head writer instructions: ${instructions}`,
    ].join('\n\n'),
    schema: WriterScriptSchema,
  });
}

/** Continuity supervisor: GraphRAG check of the current draft against canon. */
export async function continuityAgent(d: AgentDeps, ctx: RoomContext): Promise<ContinuityIssue[]> {
  const draft = ctx.draft!;
  const subjects = [...new Set(draft.scenes.flatMap((s) => [...s.characters, s.location]))];
  const evidence = await d.search.search(ctx.world, `${subjects.join(', ')}. ${draft.logline}`, 6);
  const review = await d.llm.structured({
    name: 'continuity',
    effort: 'medium',
    system:
      'You are the continuity supervisor. Compare the script with canon. Report only real contradictions ' +
      '(wrong traits, relationships, abilities, world rules, locations, or characters acting against established personality). ' +
      'Do not report stylistic preferences. ' +
      DATA_RULE,
    content: [
      asData('script', draft),
      asData('kb', { passages: evidence.hits.map((h) => h.content), graphFacts: evidence.graphFacts }),
      asData('memory', ctx.memories),
    ].join('\n\n'),
    schema: ContinuitySchema,
  });
  return review.consistent ? [] : review.issues;
}

/**
 * Dialogue editor: rewrites spoken lines only. Its scope is enforced in code, not just in the prompt -
 * anything else it changes is discarded.
 */
export async function dialogueEditorAgent(d: AgentDeps, ctx: RoomContext, notes: string): Promise<Script> {
  const draft = ctx.draft!;
  const edited = await d.llm.structured({
    name: 'dialogue_editor',
    role: 'fast',
    effort: 'medium',
    system:
      'You are the dialogue editor. Improve only the spoken lines: voice, rhythm, humour, subtext. Keep each line under 120 characters. ' +
      'Return the full script with every other field unchanged. ' +
      DATA_RULE,
    content: `${asData('script', draft)}\n\nHead writer notes: ${notes}\n\n${asData('research', ctx.research.join('\n\n'))}`,
    schema: ScriptSchema,
  });
  return {
    ...draft,
    scenes: draft.scenes.map((scene) => {
      const match = edited.scenes.find((s) => s.sceneId === scene.sceneId);
      return match ? { ...scene, dialogue: match.dialogue } : scene;
    }),
  };
}
