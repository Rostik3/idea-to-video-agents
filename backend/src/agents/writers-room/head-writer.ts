import { z } from 'zod';
import { defineTool } from '../../llm/llm.service.js';
import type { AgentDeps } from '../deps.js';
import { worldOf, type RoomTurn, type State, type Update } from '../state.js';
import type { CanonNote, ContinuityIssue } from '../schemas.js';
import { asData, checkScript, DATA_RULE } from '../guardrails.js';
import { continuityAgent, dialogueEditorAgent, researcherAgent, writerAgent, type RoomContext } from './subagents.js';

export const MAX_DRAFTS = 3;
const MAX_TURNS = 12;

const supervisorPrompt = (seconds: number) => `You are the head writer running a writers room for an episode of an animated series
that becomes ONE continuous video clip of exactly ${seconds} seconds - keep the story small enough to play out in that time.
You never write the script yourself. You delegate to specialists through your tools, read their results critically, and decide what happens next:
- research_canon: the researcher looks up characters, places and world rules in the knowledge base.
- write_draft: the screenwriter writes the full script, or revises the current draft, following your instructions.
- review_continuity: the continuity supervisor checks the current draft against canon.
- polish_dialogue: the dialogue editor improves the spoken lines only.
- submit_final: hand the current draft to the producer for approval.

Work like a real head writer: research first, then draft, then review. If the review finds real problems, send the screenwriter back
with specific, actionable instructions (you have at most ${MAX_DRAFTS} drafts). Polish dialogue only if lines feel flat.
Call one tool at a time. You must run a continuity review on the latest version before you submit.
${DATA_RULE}`;

/**
 * Supervisor pattern: an LLM agent that orchestrates other LLM agents.
 * The graph decides THAT the writers room runs; the head writer decides HOW (order, retries, when it's good enough).
 * Code-level guardrails bound the supervisor: draft budget, mandatory review before submit, turn limit.
 */
export const writersRoomNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const ctx: RoomContext = {
    durationSec: state.videoSettings.durationSec,
    world: worldOf(state).id,
    idea: state.idea,
    plan: state.plan!,
    memories: state.memories,
    research: state.research ? [state.research] : [],
    draft: state.script,
  };
  const transcript: RoomTurn[] = [];
  let issues: ContinuityIssue[] = state.continuityIssues;
  /** Every issue any review raised; the ones the final review no longer reports were fixed by a later draft. */
  const raised: ContinuityIssue[] = [...state.continuityIssues];
  let drafts = 0;
  let reviewedLatest = false;
  let submitted = false;

  const say = async (from: string, to: string, message: string, payload?: unknown) => {
    transcript.push({ from, to, message, payload });
    await d.events.emit({ runId: state.runId, node: 'writers_room', type: 'info', message: `${from} → ${to}: ${message}`, payload });
  };

  const tools = [
    defineTool({
      name: 'research_canon',
      description: 'Ask the researcher to look up canon. Results accumulate and are shared with the screenwriter.',
      schema: z.object({ focus: z.string().describe('What to research, e.g. "Pip\'s abilities and fears"') }),
      run: async ({ focus }) => {
        await say('head_writer', 'researcher', focus);
        const { notes, toolCalls } = await researcherAgent(d, ctx, focus);
        ctx.research.push(notes);
        await say('researcher', 'head_writer', `Notes ready (${toolCalls.length} KB tool calls)`, { notes, toolCalls });
        return { notes };
      },
    }),
    defineTool({
      name: 'write_draft',
      description: 'Ask the screenwriter to write the script, or revise the current draft. Be specific about what to change.',
      schema: z.object({ instructions: z.string() }),
      run: async ({ instructions }) => {
        if (drafts >= MAX_DRAFTS) throw new Error(`Draft budget exhausted (${MAX_DRAFTS}). Polish or submit the current draft.`);
        await say('head_writer', 'screenwriter', instructions);
        ctx.draft = await writerAgent(d, ctx, instructions);
        drafts++;
        reviewedLatest = false;
        const guardrailProblems = checkScript(ctx.draft);
        await say('screenwriter', 'head_writer', `Draft ${drafts}: "${ctx.draft.title}"`, ctx.draft);
        return { draft: ctx.draft, guardrailProblems, draftsLeft: MAX_DRAFTS - drafts };
      },
    }),
    defineTool({
      name: 'review_continuity',
      description: 'Ask the continuity supervisor to check the current draft against canon.',
      schema: z.object({}),
      run: async () => {
        if (!ctx.draft) throw new Error('There is no draft to review yet.');
        await say('head_writer', 'continuity', 'Please review the current draft');
        issues = await continuityAgent(d, ctx);
        raised.push(...issues);
        reviewedLatest = true;
        await say('continuity', 'head_writer', issues.length ? `${issues.length} issue(s) found` : 'Consistent with canon', issues);
        return { consistent: issues.length === 0, issues };
      },
    }),
    defineTool({
      name: 'polish_dialogue',
      description: 'Ask the dialogue editor to improve spoken lines only (action and structure are locked).',
      schema: z.object({ notes: z.string() }),
      run: async ({ notes }) => {
        if (!ctx.draft) throw new Error('There is no draft to polish yet.');
        await say('head_writer', 'dialogue_editor', notes);
        ctx.draft = await dialogueEditorAgent(d, ctx, notes);
        reviewedLatest = false;
        await say('dialogue_editor', 'head_writer', 'Dialogue polished', ctx.draft);
        return { draft: ctx.draft };
      },
    }),
    defineTool({
      name: 'submit_final',
      description: 'Submit the current draft to the producer. Only after a continuity review of the latest version.',
      schema: z.object({ summary: z.string().describe('What the room did and why this draft is ready') }),
      run: async ({ summary }) => {
        if (!ctx.draft) throw new Error('Nothing to submit - write a draft first.');
        if (!reviewedLatest) throw new Error('The latest version has not been reviewed for continuity. Call review_continuity first.');
        submitted = true;
        await say('head_writer', 'producer', summary);
        return { submitted: true };
      },
    }),
  ];

  const brief = [
    `Episode idea: ${state.idea}`,
    asData('plan', state.plan),
    asData('memory', state.memories.length ? state.memories : 'No previous episodes.'),
    ...(state.humanFeedback && state.script
      ? [asData('script', state.script), `The producer sent this draft back with feedback: ${state.humanFeedback}`]
      : []),
  ].join('\n\n');

  try {
    await d.llm.toolLoop({
      system: supervisorPrompt(state.videoSettings.durationSec),
      prompt: brief,
      tools,
      effort: 'medium',
      sequential: true,
      stopAfterTool: 'submit_final',
      maxIterations: MAX_TURNS,
    });
  } catch (err) {
    // Recovery: a supervisor that runs out of turns still leaves usable work behind.
    if (!ctx.draft) throw err;
    await say('system', 'head_writer', `Supervisor stopped early (${(err as Error).message}); using the latest draft`);
  }
  if (!ctx.draft) throw new Error('Head writer finished without producing a draft');
  if (!submitted) await say('system', 'producer', 'Head writer did not submit explicitly; forwarding the latest draft');

  return {
    script: ctx.draft,
    research: ctx.research.join('\n\n'),
    continuityIssues: issues,
    canonNotes: canonNotes(state.canonNotes ?? [], raised, issues, ctx.draft),
    rewrites: drafts,
    humanFeedback: null,
    writersRoom: [...state.writersRoom, ...transcript],
  };
};

/**
 * Problems an earlier review raised that the final review no longer reports, so a later draft fixed them.
 * A scene the final review still flags gets no "fixed" note: its open issue is what the producer needs to see.
 * Notes from an earlier round (before a send-back) are kept while their scene still exists.
 */
export function canonNotes(previous: CanonNote[], raised: ContinuityIssue[], open: ContinuityIssue[], draft: { scenes: { sceneId: string }[] }): CanonNote[] {
  const scenes = new Set(draft.scenes.map((s) => s.sceneId));
  const stillOpen = new Set(open.map((i) => i.sceneId));
  const notes = new Map<string, CanonNote>();
  for (const n of previous) notes.set(`${n.sceneId}|${n.problem}`, n);
  for (const i of raised) notes.set(`${i.sceneId}|${i.problem}`, { sceneId: i.sceneId, fix: i.suggestedFix, problem: i.problem });
  return [...notes.values()].filter((n) => scenes.has(n.sceneId) && !stillOpen.has(n.sceneId)).slice(0, 12);
}
