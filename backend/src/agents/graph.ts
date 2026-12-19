import { END, isGraphInterrupt, START, StateGraph, type BaseCheckpointSaver } from '@langchain/langgraph';
import { runContext } from '../common/run-context.js';
import { withSpan } from '../tracing.js';
import type { AgentDeps } from './deps.js';
import { EpisodeState, type State, type Update } from './state.js';
import { guardrailNode } from './nodes/guardrail.js';
import { plannerNode } from './nodes/planner.js';
import { worldBuilderNode } from './nodes/world-builder.js';
import { writersRoomNode } from './writers-room/head-writer.js';
import { humanReviewNode } from './nodes/human-review.js';
import { storyboardNode } from './nodes/storyboard.js';
import { videoNode } from './nodes/video.js';
import { qcNode } from './nodes/qc.js';
import { awaitingReview, shotReviewNode } from './nodes/shot-review.js';
import { libraryNode } from './nodes/library.js';
import { keyframesNode } from './nodes/keyframes.js';
import { frameReviewNode } from './nodes/frame-review.js';

/** Human gates: they pause the graph and re-run on resume, so they don't announce a "start". */
const HUMAN_GATES = ['human_review', 'frame_review'];
import { memoryWriterNode } from './nodes/memory-writer.js';

const MAX_NODE_ATTEMPTS = 3;
const summary = (name: string, update: Update): string => {
  switch (name) {
    case 'guardrail': return update.rejected ? `Rejected: ${update.rejected}` : `Accepted (intent: ${update.intent})`;
    case 'world_builder': return `Story world: ${update.world?.title} (${update.world?.style})`;
    case 'planner': return `Plan: ${update.plan?.logline}`;
    case 'writers_room': return `Script "${update.script?.title}" after ${update.rewrites} draft(s)${update.continuityIssues?.length ? `, ${update.continuityIssues.length} open issue(s)` : ''}`;
    case 'human_review': return update.autoApproved ? 'Auto-approved (learned pattern)' : update.approved ? 'Approved by producer' : 'Sent back by producer';
    case 'storyboard': return `${update.shots?.length} shots`;
    case 'keyframes': return `First frames: ${update.shots?.map((s) => `${s.shotId}=${s.frame?.status ?? '-'}`).join(', ')}`;
    case 'frame_review': {
      const redo = update.shots?.filter((s) => s.frame?.status === 'regenerate').map((s) => s.shotId) ?? [];
      return redo.length ? `Producer asked for new frames: ${redo.join(', ')}` : 'First frames approved';
    }
    case 'video': return `${update.shots?.filter((s) => s.status === 'generated').length} clips generated`;
    case 'qc': return `QC: ${update.shots?.map((s) => `${s.shotId}=${s.qc?.score ?? '-'}(${s.status})`).join(', ')}`;
    case 'library': return 'Clips ready to join in the clip library';
    default: return 'done';
  }
};

/**
 * Self-recovery wrapper applied to every node: tracing span, run attribution for cost tracking,
 * retries with exponential backoff, and a live event stream. Interrupts (HITL) pass straight through.
 */
const node =
  (d: AgentDeps, name: string, fn: (s: State) => Promise<Update>) =>
  async (state: State): Promise<Update> =>
    runContext.run({ runId: state.runId, node: name }, () =>
      withSpan(`agent.${name}`, { 'run.id': state.runId }, async () => {
        if (!HUMAN_GATES.includes(name)) await d.events.emit({ runId: state.runId, node: name, type: 'start', message: `${name} started` });
        for (let attempt = 1; ; attempt++) {
          try {
            const update = await fn(state);
            await d.events.emit({ runId: state.runId, node: name, type: 'done', message: summary(name, update), payload: update });
            return update;
          } catch (err) {
            if (isGraphInterrupt(err)) throw err;
            const message = (err as Error).message;
            if (attempt >= MAX_NODE_ATTEMPTS) {
              await d.events.emit({ runId: state.runId, node: name, type: 'error', message });
              throw err;
            }
            await d.events.emit({ runId: state.runId, node: name, type: 'retry', message: `attempt ${attempt} failed: ${message}` });
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          }
        }
      }),
    );

export function buildEpisodeGraph(d: AgentDeps, checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(EpisodeState)
    .addNode('guardrail', node(d, 'guardrail', guardrailNode(d)))
    .addNode('world_builder', node(d, 'world_builder', worldBuilderNode(d)))
    .addNode('planner', node(d, 'planner', plannerNode(d)))
    .addNode('writers_room', node(d, 'writers_room', writersRoomNode(d)))
    .addNode('human_review', node(d, 'human_review', humanReviewNode(d)))
    .addNode('storyboard', node(d, 'storyboard', storyboardNode(d)))
    .addNode('keyframes', node(d, 'keyframes', keyframesNode(d)))
    .addNode('frame_review', node(d, 'frame_review', frameReviewNode(d)))
    .addNode('video', node(d, 'video', videoNode(d)))
    .addNode('qc', node(d, 'qc', qcNode(d)))
    .addNode('shot_review', node(d, 'shot_review', shotReviewNode(d)))
    .addNode('library', node(d, 'library', libraryNode(d)))
    .addNode('memory_writer', node(d, 'memory_writer', memoryWriterNode(d)))
    .addEdge(START, 'guardrail')
    .addConditionalEdges('guardrail', (s) => (s.rejected ? END : 'world_builder'), ['world_builder', END])
    // A new idea gets its own story world (bible -> KB); continuing a world just recalls its memory.
    .addEdge('world_builder', 'planner')
    // Supervisor pattern lives inside this node: the head-writer agent orchestrates researcher/writer/continuity/dialogue agents.
    .addEdge('planner', 'writers_room')
    .addEdge('writers_room', 'human_review')
    .addConditionalEdges('human_review', (s) => (s.approved ? 'storyboard' : 'writers_room'), ['storyboard', 'writers_room'])
    // First frames (cheap stills) are approved before any video is paid for; frames sent back are regenerated.
    .addConditionalEdges('storyboard', (s) => (s.videoSettings.firstFrames ? 'keyframes' : 'video'), ['keyframes', 'video'])
    .addEdge('keyframes', 'frame_review')
    .addConditionalEdges('frame_review', (s) => (s.shots.some((x) => x.frame?.status === 'regenerate') ? 'keyframes' : 'video'), [
      'keyframes',
      'video',
    ])
    .addEdge('video', 'qc')
    // QC loop: regenerate shots that failed quality checks; shots out of tries wait for the producer.
    .addConditionalEdges('qc', (s) => (s.shots.some((x) => x.status === 'regenerate') ? 'video' : s.shots.some(awaitingReview) ? 'shot_review' : 'library'), [
      'video',
      'shot_review',
      'library',
    ])
    .addConditionalEdges('shot_review', (s) => (s.shots.some((x) => x.status === 'regenerate') ? 'video' : 'library'), ['video', 'library'])
    // No automatic montage: clips go to the library and are joined in the UI.
    .addEdge('library', 'memory_writer')
    .addEdge('memory_writer', END)
    .compile({ checkpointer });
}

export type EpisodeGraph = ReturnType<typeof buildEpisodeGraph>;
export const NODE_ORDER = ['guardrail', 'world_builder', 'planner', 'writers_room', 'human_review', 'storyboard', 'keyframes', 'frame_review', 'video', 'qc', 'shot_review', 'library', 'memory_writer'];

/** Script-only pipeline used by evals: same node functions, no checkpointer, no media. */
export async function runScriptPipeline(d: AgentDeps, state: State): Promise<State> {
  let s = state;
  const apply = (u: Update) => (s = { ...s, ...u } as State);
  apply(await guardrailNode(d)(s));
  if (s.rejected) return s;
  apply(await worldBuilderNode(d)(s));
  apply(await plannerNode(d)(s));
  apply(await writersRoomNode(d)(s));
  return s;
}
