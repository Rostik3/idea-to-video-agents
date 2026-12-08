import type { AgentDeps } from '../deps.js';
import type { State, Update } from '../state.js';

/**
 * Last media step: no automatic montage. Every finished clip goes into the clip library with its encoding,
 * and the producer joins clips (from this or any other run) in the UI.
 */
export const libraryNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const finished = state.shots.filter((s) => s.status === 'approved' || s.status === 'needs_review');
  console.log(`[library.ts] Registering ${finished.length} finished clips: ${finished.map((s) => `${s.shotId}(${s.status})`).join(', ')}`);
  const clips = await d.library.registerClips(state.runId, finished);
  await d.events.emit({
    runId: state.runId,
    node: 'library',
    type: 'info',
    message: `${clips.length} clip(s) added to the library: ${clips.map((c) => `${c.shotId} ${c.width}x${c.height} ${c.fps}fps`).join(', ')}`,
    payload: clips,
  });
  return {};
};
