import type { AgentDeps } from '../deps.js';
import { worldOf, type Shot, type State, type StoryWorld, type Update } from '../state.js';
import { StoryboardSchema, VoicesSchema } from '../schemas.js';
import { sceneTimes, WORDS_PER_SECOND, wordCount } from '../audio.js';
import { asData } from '../guardrails.js';
import { planClips, videoModel } from '../../media/video-models.js';

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Storyboard artist. Visual consistency: every character gets one canonical visual descriptor from the KB
 * (the "character sheet"), injected verbatim into every shot prompt, plus a seed derived from the cast.
 */
export const storyboardNode = (d: AgentDeps) => async (state: State): Promise<Update> => {
  const script = state.script!;
  const world = worldOf(state);
  const cast = [...new Set(script.scenes.flatMap((s) => s.characters))];
  // Looks come from this world's KB; the script may use a short name ("Mira") for a canonical entity ("Mira Vance").
  const entities = (await d.knowledge.listEntities(world.id)) as { name: string; description: string; aliases: string[] }[];
  const characterSheet: Record<string, string> = {};
  for (const name of cast) {
    const key = name.toLowerCase();
    const entity = entities.find((e) => e.name.toLowerCase() === key || e.aliases.some((a) => a.toLowerCase() === key));
    characterSheet[name] = entity?.description ?? name;
  }

  // One clip, exactly the length the producer picked.
  const clips = planClips(videoModel(state.videoSettings.model), state.videoSettings.durationSec);

  const board = await d.llm.structured({
    name: 'storyboard',
    effort: 'low',
    system:
      `You are a storyboard artist for "${world.title}". Turn the script into exactly ${clips.length} shot(s) ` +
      `lasting ${clips.join('s, ')}s - one continuous take per shot. Merge or drop beats as needed so the story still reads in that time. ` +
      'Each prompt must be self-contained for a text-to-video model: subject, action, setting, lighting, camera, and the style ' +
      `"${world.style}". Refer to characters by name; their look is appended automatically. ` +
      `Give each shot the script's dialogue lines that happen in it, verbatim or trimmed - at most ${WORDS_PER_SECOND} words per second ` +
      `of shot (this ${clips[0]}s shot fits ~${Math.floor(clips[0] * WORDS_PER_SECOND)} words), so they can be spoken naturally - and describe its ambient sound.`,
    content: [
      asData('script', script),
      `Scene timing in the clip: ${sceneTimes(script.scenes, clips.reduce((x, y) => x + y, 0))
        .map((t, i) => `${script.scenes[i].sceneId} ${t.start}-${t.start + t.durationSec}s`)
        .join(', ')}.`,
    ].join('\n\n'),
    schema: StoryboardSchema,
  });

  const shots: Shot[] = board.shots.slice(0, clips.length).map((s, i) => {
    const looks = s.characters.map((c) => `${c}: ${characterSheet[c] ?? c}`).join(' ');
    const words = wordCount(s);
    if (words > clips[i] * WORDS_PER_SECOND) {
      console.log(`[storyboard.ts] ${s.shotId}: ${words} words of dialogue for ${clips[i]}s - speech may be rushed or cut off`);
    }
    return {
      ...s,
      // Subtitles show exactly what's spoken when there is dialogue.
      subtitle: s.dialogue.length ? s.dialogue.map((d) => `${d.character}: ${d.line}`).join(' ') : s.subtitle,
      durationSec: clips[i],
      prompt: `${s.prompt} ${looks}`.trim(),
      seed: hash([...s.characters].sort().join('|') || s.sceneId),
      status: 'pending',
      attempts: 0,
      history: [],
    };
  });
  const voiceSheet = state.videoSettings.audio ? await voicesFor(d, world, shots, characterSheet) : {};
  return { characterSheet, voiceSheet, shots };
};

/**
 * A fixed voice per speaking character. Saved voices (Characters page) win; missing ones are written once here
 * and saved for KB characters, so the next episode reuses them instead of inventing a new voice.
 */
async function voicesFor(d: AgentDeps, world: StoryWorld, shots: Shot[], characterSheet: Record<string, string>) {
  const speakers = [...new Set(shots.flatMap((s) => (s.dialogue ?? []).map((l) => l.character)))];
  const voices = await d.characters.voices(world.id, speakers);
  const missing = speakers.filter((c) => !voices[c]);
  if (!missing.length) return voices;

  console.log(`[storyboard.ts] Writing voices for ${missing.join(', ')}`);
  const written = await d.llm.structured({
    name: 'voices',
    role: 'fast',
    effort: 'low',
    system: `You are the voice director of "${world.title}" (${world.style}). Describe one distinctive, consistent voice per character.`,
    content: missing.map((c) => `${c}: ${characterSheet[c] ?? 'no description'}`).join('\n'),
    schema: VoicesSchema,
  });
  for (const { name, voice } of written.voices) {
    const speaker = missing.find((c) => c.toLowerCase() === name.toLowerCase());
    if (!speaker) continue;
    voices[speaker] = voice;
    await d.characters.saveVoice(world.id, speaker, voice).catch(() => {}); // not a KB character: used for this run only
  }
  return voices;
}
