import type { AgentDeps } from '../deps.js';
import { worldOf, type Shot, type State, type Update } from '../state.js';

/**
 * Generates a still first frame for every shot that has none yet or was sent back by the producer.
 * Frames cost cents; the video made from them costs dollars - so they're approved first.
 * Character consistency: a shot featuring a character with a trained Soul ID is drawn as that character
 * (the first such character in the shot - SOUL takes one reference per image); the clip is then animated from it.
 */
export const keyframesNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const todo = state.shots.filter((s) => !s.frame || s.frame.status === 'regenerate' || s.frame.status === 'failed');
  console.log(`[keyframes.ts] Generating ${todo.length} first frame(s): ${todo.map((s) => s.shotId).join(', ')}`);
  const refs = todo.length ? await d.characters.readyReferences(worldOf(state).id) : new Map();
  const characterFor = (s: Shot) => s.characters.map((c) => refs.get(c.toLowerCase())).find(Boolean);

  const results = await Promise.allSettled(
    todo.map((s) => {
      const note = s.frame?.note;
      const character = characterFor(s);
      if (character) console.log(`[keyframes.ts] ${s.shotId}: drawing ${character.name} with Soul ID ${character.referenceId}`);
      return d.frames.generate(state.runId, state.videoSettings, {
        shotId: s.shotId,
        prompt: note ? `${s.prompt} Producer notes for this frame: ${note}` : s.prompt,
        attempt: (s.frame?.attempt ?? 0) + 1,
        seed: s.seed,
        character,
      });
    }),
  );

  const byId = new Map(todo.map((s, i) => [s.shotId, results[i]]));
  const shots: Shot[] = state.shots.map((s) => {
    const r = byId.get(s.shotId);
    if (!r) return s;
    const attempt = (s.frame?.attempt ?? 0) + 1;
    return r.status === 'fulfilled'
      ? { ...s, frame: { attempt, status: 'ready', path: r.value.path, url: r.value.url, remoteUrl: r.value.remoteUrl, character: characterFor(s)?.name } }
      : { ...s, frame: { attempt, status: 'failed', error: (r.reason as Error).message } };
  });

  // Every frame failing means something systemic (credentials, moderation...): fail the step so it's retried/visible.
  if (todo.length > 0 && shots.every((s) => s.frame?.status === 'failed')) {
    throw new Error(`No first frame could be generated: ${shots[0].frame?.error}`);
  }
  return { shots };
};
