import { join, resolve } from 'node:path';
import { config } from '../../config.js';
import type { AgentDeps } from '../deps.js';
import type { State, Update } from '../state.js';
import { audioPrompt } from '../audio.js';

/** Fans out pending/regenerate shots to the async media queue and waits for all of them. */
export const videoNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const todo = state.shots.filter((s) => s.status === 'pending' || s.status === 'regenerate');
  const dir = resolve(config.media.dir, 'runs', state.runId);
  console.log(`[video.ts] Video step started: ${todo.length} of ${state.shots.length} shots need generation (${todo.map((s) => `${s.shotId}:${s.status}`).join(', ')})`);
  const results = await d.media.generateAll(
    todo.map((s) => ({
      runId: state.runId,
      video: state.videoSettings,
      shotId: s.shotId,
      prompt: s.prompt,
      durationSec: s.durationSec,
      seed: s.seed,
      caption: `${s.shotId} · ${s.camera}`,
      outPath: join(dir, `${s.shotId}-v${s.attempts + 1}.mp4`),
      // Animate the approved first frame (QC regenerations reuse it, so the shot keeps its look).
      imageUrl: s.frame?.status === 'approved' ? s.frame.remoteUrl : undefined,
      // Dialogue + voices + sound, voiced and lip-synced by the model itself (only sent when audio is on).
      audioPrompt: state.videoSettings.audio ? audioPrompt(s, state.voiceSheet ?? {}) : undefined,
    })),
  );
  const byId = new Map(results.map((r) => [r.shotId, r]));
  console.log(`[video.ts] All queue jobs finished: ${results.filter((r) => r.ok).length} ok, ${results.filter((r) => !r.ok).length} failed`);

  const shots = state.shots.map((s) => {
    const r = byId.get(s.shotId);
    if (!r) return s;
    const attempts = s.attempts + 1;
    return r.ok
      ? { ...s, attempts, status: 'generated' as const, path: r.path, videoCosts: [...(s.videoCosts ?? []), r.costUsd] }
      : { ...s, attempts, status: 'failed' as const, history: [...s.history, { attempt: attempts, prompt: s.prompt, error: r.error }] };
  });
  return { shots };
};
