import type { Shot } from './state.js';

/** Comfortable speaking rate; lines beyond this don't fit in the clip and get rushed or cut off. */
export const WORDS_PER_SECOND = 2.5;

/**
 * The audio half of a video prompt. Seedance and Kling generate speech from quoted lines and animate the speaker's
 * mouth to it, so "TTS + lip-sync" is just a well-structured prompt. Voices are injected verbatim every time,
 * because each clip's audio is generated independently - that's the only thing keeping a voice consistent.
 */
export function audioPrompt(shot: Pick<Shot, 'dialogue' | 'sound'>, voices: Record<string, string>) {
  const lines = (shot.dialogue ?? []).filter((d) => d.line.trim());
  const parts: string[] = [];
  if (lines.length) {
    const speakers = [...new Set(lines.map((d) => d.character))];
    parts.push(
      `Audio: spoken English dialogue with accurate lip-sync. Voices: ${speakers.map((c) => `${c} - ${(voices[c] ?? 'a natural voice that fits the character').replace(/[.\s]+$/, '')}`).join('; ')}.`,
      `Lines, in order: ${lines.map((d) => `${d.character} says: "${d.line.trim()}"`).join(' ')}`,
    );
  } else {
    parts.push('Audio: no speech.');
  }
  parts.push(`Sound: ${shot.sound?.trim() || 'quiet ambient sound of the setting'}. No music, no narrator.`);
  return parts.join(' ');
}

export const wordCount = (shot: Pick<Shot, 'dialogue'>) =>
  (shot.dialogue ?? []).reduce((n, d) => n + d.line.split(/\s+/).filter(Boolean).length, 0);

/**
 * How much story fits in one clip of this length: scene count and a dialogue word budget. Used by the planner,
 * head writer and screenwriter so the script is written for the clip, instead of being cut down afterwards.
 */
export function storyBudget(seconds: number) {
  const scenes = seconds <= 10 ? 1 : seconds <= 20 ? 2 : 3;
  return { seconds, scenes, words: Math.floor(seconds * WORDS_PER_SECOND) };
}
