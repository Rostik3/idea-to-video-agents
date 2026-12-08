import { config } from '../../config.js';
import type { AgentDeps } from '../deps.js';
import type { Shot, State, Update } from '../state.js';
import { QcSchema } from '../schemas.js';

const clamp = (n: number) => Math.max(0, Math.min(10, n));

/**
 * Automated quality control with a vision-language model: score a key frame of each new clip against its
 * prompt and the character sheet. Low scores trigger iterative regeneration with a refined prompt;
 * after max attempts the shot is kept but flagged for human review.
 */
export const qcNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const placeholder = d.media.provider.placeholder;
  const shots = await Promise.all(
    state.shots.map(async (shot): Promise<Shot> => {
      if (shot.status === 'failed') {
        return shot.attempts < config.qc.maxAttempts ? { ...shot, status: 'regenerate' } : shot;
      }
      if (shot.status !== 'generated' || !shot.path) return shot;

      console.log(`[qc.ts] QC for ${shot.shotId} (attempt ${shot.attempts}): sending key frame to Claude vision`);
      const frame = await d.ffmpeg.keyFrame(shot.path, shot.durationSec);
      const review = await d.llm.structured({
        name: 'qc_vision',
        role: 'fast',
        effort: 'low',
        maxTokens: 4000,
        system:
          'You are the QC reviewer for generated animation shots. Score the frame against the shot prompt and character sheet. ' +
          (placeholder
            ? 'NOTE: the current video provider is a placeholder that renders the shot description as text on a coloured card. ' +
              'Judge whether the card is legible, the described action is concrete and filmable, and character descriptions match the sheet.'
            : 'Judge prompt adherence, whether characters match their reference descriptions, and technical artifacts.'),
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: frame.toString('base64') } },
          { type: 'text', text: `Shot prompt: ${shot.prompt}\n\nCharacter sheet: ${JSON.stringify(state.characterSheet)}` },
        ],
        schema: QcSchema,
      });

      // Vision QC can't hear: just check that a clip which should have sound has an audio track at all.
      const audioIssues: string[] = [];
      if (state.videoSettings.audio && !(await d.ffmpeg.probe(shot.path)).audio) {
        console.log(`[qc.ts] ${shot.shotId}: audio was requested but the clip has no audio track`);
        audioIssues.push('Audio was requested but the clip has no audio track');
      }

      const forced = config.qc.forceFirstFail && shot.attempts === 1;
      const score = forced ? 3 : (clamp(review.promptAdherence) + clamp(review.characterConsistency) + clamp(review.technicalQuality)) / 3;
      const issues = [...(forced ? ['Forced failure (QC_FORCE_FIRST_FAIL) to demo regeneration'] : []), ...audioIssues, ...review.issues];
      const qc = {
        score: Math.round(score * 10) / 10,
        promptAdherence: clamp(review.promptAdherence),
        characterConsistency: clamp(review.characterConsistency),
        technicalQuality: clamp(review.technicalQuality),
        issues,
      };
      const history = [...shot.history, { attempt: shot.attempts, prompt: shot.prompt, score: qc.score }];

      console.log(`[qc.ts] ${shot.shotId} scored ${qc.score}/10 (threshold ${config.qc.threshold})${forced ? ' [forced fail]' : ''}`);
      if (score >= config.qc.threshold) return { ...shot, qc, history, status: 'approved' };
      if (shot.attempts < config.qc.maxAttempts) {
        console.log(`[qc.ts] ${shot.shotId} -> regenerate with refined prompt (attempt ${shot.attempts + 1}/${config.qc.maxAttempts})`);
        return { ...shot, qc, history, status: 'regenerate', prompt: review.refinedPrompt || shot.prompt };
      }
      console.log(`[qc.ts] ${shot.shotId} -> out of attempts, keeping it but flagging needs_review`);
      return { ...shot, qc, history, status: 'needs_review' };
    }),
  );
  return { shots };
};
