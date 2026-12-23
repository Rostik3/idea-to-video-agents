import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { config } from '../../config.js';
import { onDisk } from '../../common/media-path.js';
import type { AgentDeps } from '../deps.js';
import { worldOf, type IdentityCheck, type Shot, type State, type Update } from '../state.js';
import { QcSchema, QcWithIdentitySchema } from '../schemas.js';
import { qcOf } from '../../worlds/worlds.service.js';
import type { CharacterReference } from '../../characters/characters.service.js';

const clamp = (n: number) => Math.max(0, Math.min(10, n));
/** Portraits sent per face check: enough to recognise a face, few enough to keep the call cheap. */
const PORTRAITS_PER_CHECK = 2;
const MEDIA_TYPES: Record<string, 'image/png' | 'image/jpeg' | 'image/webp'> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function portraitBlocks(ref: CharacterReference) {
  const blocks = [];
  for (const path of ref.portraits.slice(0, PORTRAITS_PER_CHECK)) {
    const mediaType = MEDIA_TYPES[extname(path).toLowerCase()];
    if (!mediaType) continue;
    const data = (await readFile(path)).toString('base64');
    blocks.push({ type: 'image' as const, source: { type: 'base64' as const, media_type: mediaType, data } });
  }
  return blocks;
}

/**
 * Automated quality control with a vision-language model: score a key frame of each new clip against its
 * prompt and the character sheet. Low scores trigger iterative regeneration with a refined prompt;
 * after max attempts the shot goes to the producer (shot review). The bar, the number of tries and the
 * optional Soul ID face check are per story world (Settings).
 */
export const qcNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const placeholder = d.media.provider.placeholder;
  const qcSettings = qcOf(await d.worlds.get(worldOf(state).id).catch(() => null));
  const refs = qcSettings.soulCheck ? await d.characters.readyReferences(worldOf(state).id) : new Map<string, CharacterReference>();

  const shots = await Promise.all(
    state.shots.map(async (shot): Promise<Shot> => {
      if (shot.status === 'failed') {
        return shot.attempts < qcSettings.maxAttempts ? { ...shot, status: 'regenerate' } : shot;
      }
      if (shot.status !== 'generated' || !shot.path) return shot;
      // Re-rooted when the run was started on another machine; a truly missing file still fails loudly below.
      const clipFile = onDisk(shot.path) ?? shot.path;

      // The face check covers the first character in the shot with a trained Soul ID and portraits on disk.
      const ref = shot.characters.map((c) => refs.get(c.toLowerCase())).find((r) => r && r.portraits.length);
      const portraits = ref ? await portraitBlocks(ref) : [];
      const checkIdentity = !!ref && portraits.length > 0;

      console.log(`[qc.ts] QC for ${shot.shotId} (attempt ${shot.attempts}): sending key frame to Claude vision${checkIdentity ? ` with ${ref!.name}'s Soul ID portraits` : ''}`);
      const frame = await d.ffmpeg.keyFrame(clipFile, shot.durationSec);
      const frameBlock = { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/png' as const, data: frame.toString('base64') } };
      const system =
        'You are the QC reviewer for generated animation shots. Score the frame against the shot prompt and character sheet. ' +
        (placeholder
          ? 'NOTE: the current video provider is a placeholder that renders the shot description as text on a coloured card. ' +
            'Judge whether the card is legible, the described action is concrete and filmable, and character descriptions match the sheet.'
          : 'Judge prompt adherence, whether characters match their reference descriptions, and technical artifacts.') +
        (checkIdentity
          ? ` Also score identityMatch: is ${ref!.name} in the shot recognisably the same person as in the reference portraits (face, hair, build)? ` +
            '10 = clearly the same person, 5 = similar type but a different face, 0 = not them or not visible.'
          : '');
      const text = `Shot prompt: ${shot.prompt}\n\nCharacter sheet: ${JSON.stringify(state.characterSheet)}`;
      const content = checkIdentity
        ? [{ type: 'text' as const, text: 'The shot to review:' }, frameBlock, { type: 'text' as const, text: `Reference portraits of ${ref!.name}:` }, ...portraits, { type: 'text' as const, text }]
        : [frameBlock, { type: 'text' as const, text }];

      const review = checkIdentity
        ? await d.llm.structured({ name: 'qc_vision', role: 'fast', effort: 'low', maxTokens: 4000, system, content, schema: QcWithIdentitySchema })
        : { ...(await d.llm.structured({ name: 'qc_vision', role: 'fast', effort: 'low', maxTokens: 4000, system, content, schema: QcSchema })), identityMatch: undefined };

      // Vision QC can't hear: just check that a clip which should have sound has an audio track at all.
      const audioIssues: string[] = [];
      if (state.videoSettings.audio && !(await d.ffmpeg.probe(clipFile)).audio) {
        console.log(`[qc.ts] ${shot.shotId}: audio was requested but the clip has no audio track`);
        audioIssues.push('Audio was requested but the clip has no audio track');
      }

      const identity: IdentityCheck | undefined =
        checkIdentity && review.identityMatch != null
          ? { character: ref!.name, score: clamp(review.identityMatch), passed: clamp(review.identityMatch) >= qcSettings.threshold }
          : undefined;
      const identityIssues = identity && !identity.passed ? [`${identity.character} doesn't look like their Soul ID portraits (${identity.score}/10)`] : [];

      const forced = config.qc.forceFirstFail && shot.attempts === 1;
      const score = forced ? 3 : (clamp(review.promptAdherence) + clamp(review.characterConsistency) + clamp(review.technicalQuality)) / 3;
      const issues = [...(forced ? ['Forced failure (QC_FORCE_FIRST_FAIL) to demo regeneration'] : []), ...identityIssues, ...audioIssues, ...review.issues];
      const qc = {
        score: Math.round(score * 10) / 10,
        promptAdherence: clamp(review.promptAdherence),
        characterConsistency: clamp(review.characterConsistency),
        technicalQuality: clamp(review.technicalQuality),
        issues,
        ...(identity && { identity }),
      };
      const history = [...shot.history, { attempt: shot.attempts, prompt: shot.prompt, score: qc.score }];
      const passed = score >= qcSettings.threshold && (!identity || identity.passed);

      console.log(
        `[qc.ts] ${shot.shotId} scored ${qc.score}/10${identity ? `, ${identity.character} identity ${identity.score}/10` : ''} (bar ${qcSettings.threshold})${forced ? ' [forced fail]' : ''}`,
      );
      if (passed) return { ...shot, qc, history, status: 'approved' };
      if (shot.attempts < qcSettings.maxAttempts) {
        console.log(`[qc.ts] ${shot.shotId} -> regenerate with refined prompt (attempt ${shot.attempts + 1}/${qcSettings.maxAttempts})`);
        return { ...shot, qc, history, status: 'regenerate', prompt: review.refinedPrompt || shot.prompt };
      }
      console.log(`[qc.ts] ${shot.shotId} -> out of attempts, waiting for the producer (shot review)`);
      return { ...shot, qc, history, status: 'needs_review', prompt: review.refinedPrompt || shot.prompt };
    }),
  );
  return { shots };
};
