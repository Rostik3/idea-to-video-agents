import { z } from 'zod';
import { config } from '../config.js';

/**
 * Higgsfield video models. Every model shares the same transport (POST /<endpoint> -> poll -> video.url),
 * but each one accepts different input fields and value ranges, and some reject unknown fields.
 * So a model is described as data here, and one generic builder turns a shot into that model's request body.
 *
 * Adding a model = one entry below (values from its page under docs.higgsfield.ai/docs/models).
 */
export interface VideoModelSpec {
  endpoint: string;
  label: string;
  /** Per-clip duration: inclusive range, or the only values the model accepts. */
  duration: { min: number; max: number } | { allowed: number[] };
  /** Omitted when the model has a fixed output shape. */
  aspectRatios?: string[];
  /** Omitted when the model has no resolution option. */
  resolutions?: string[];
  promptMaxLength?: number;
  /**
   * How this model spells "generate sound" (field names differ per model). The model voices the dialogue written in
   * the prompt and moves the speakers' lips to it - there is no separate TTS or lip-sync endpoint on Higgsfield.
   */
  audio?: (enabled: boolean) => Record<string, unknown>;
  /** Shown next to the audio checkbox. */
  audioPriceNote?: string;
  /**
   * Standard self-serve USD rate per output second, from the model's /estimate pricing description.
   * Omitted when Higgsfield's /estimate returns an exact price for the request instead.
   */
  pricePerSecond?: (s: VideoSettings) => number;
  /** Same model animating an approved first frame (`image_url`); framing then follows the image, so no aspect_ratio. */
  imageToVideoEndpoint?: string;
}

/**
 * First frames are made with SOUL V2 text-to-image (~$0.004 per image) - the same family Soul ID characters
 * plug into later. Its aspect ratios limit which video shapes can start from a frame.
 */
export const FRAME_MODEL = {
  endpoint: 'higgsfield-ai/soul/v2/standard',
  label: 'SOUL V2',
  aspectRatios: ['16:9', '9:16', '4:3', '3:4', '1:1', '2:3', '3:2'],
  /** Frames match the video: 1080p frames for 1080p video, otherwise 720p. */
  resolutionFor: (s: VideoSettings) => (s.resolution === '1080p' ? '1080p' : '720p'),
};

/**
 * Soul ID: a character trained once (~$2.50) from reference portraits and reused by every run. It only works with
 * SOUL image models, so it reaches the video through the first frame: Soul ID -> SOUL V2 first frame -> image-to-video.
 */
export const SOUL_ID = {
  /** Must match the frame model's family (SOUL V2). */
  modelVersion: 'v2' as const,
  /** Catalog id for the free price check (POST /estimate/soul-id). */
  estimateEndpoint: 'soul-id',
  /** Reference portraits are generated as one SOUL V2 batch (1 or 4 images per request). */
  portraits: 4,
  portraitAspectRatio: '3:4',
  /** Higgsfield keeps generated images for 7 days; training needs them reachable. */
  portraitTtlMs: 6 * 24 * 60 * 60 * 1000,
};

export const VIDEO_MODELS = {
  'seedance-2.5': {
    endpoint: 'bytedance/seedance-2.5/text-to-video',
    label: 'Seedance 2.5',
    duration: { min: 4, max: 30 },
    aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
    resolutions: ['480p', '720p', '1080p'],
    audio: (enabled) => ({ generate_audio: enabled }),
    audioPriceNote: 'included in the price',
    pricePerSecond: (s) => ({ '480p': 0.1177, '720p': 0.2647, '1080p': 0.6518 })[s.resolution] ?? 0.6518,
    imageToVideoEndpoint: 'bytedance/seedance-2.5/image-to-video',
  },
  'kling-3.0-pro': {
    endpoint: 'kling-video/v3.0/pro/text-to-video',
    label: 'Kling 3.0 Pro (1080p)',
    duration: { min: 3, max: 15 },
    aspectRatios: ['16:9', '9:16', '1:1'],
    promptMaxLength: 2500,
    audio: (enabled) => ({ sound: enabled ? 'on' : 'off' }),
    audioPriceNote: '+50% ($0.1443/s instead of $0.0962/s)',
    pricePerSecond: (s) => (s.audio ? 0.1443 : 0.0962),
    imageToVideoEndpoint: 'kling-video/v3.0/pro/image-to-video',
  },
  'hailuo-2.3': {
    endpoint: 'minimax/hailuo-2.3/standard/text-to-video',
    label: 'Hailuo 2.3 Standard (768p)',
    duration: { allowed: [6, 10] },
    imageToVideoEndpoint: 'minimax/hailuo-2.3/standard/image-to-video',
  },
} satisfies Record<string, VideoModelSpec>;

export type VideoModelId = keyof typeof VIDEO_MODELS;

/** Output settings for a whole episode: every shot uses the same model and shape, so clips can be joined losslessly. */
export const VideoSettingsSchema = z.object({
  model: z.string(),
  aspectRatio: z.string(),
  resolution: z.string(),
  /** Length of the clip, exactly as the producer picked it (one generation; longer stories = more clips, merged later). */
  durationSec: z.number().int().positive(),
  audio: z.boolean(),
  /** Generate a still first frame per shot, have it approved, then animate it (image-to-video). */
  firstFrames: z.boolean(),
});
export type VideoSettings = z.infer<typeof VideoSettingsSchema>;

export function videoModel(id: string): VideoModelSpec {
  const spec = (VIDEO_MODELS as Record<string, VideoModelSpec>)[id];
  if (!spec) throw new Error(`Unknown VIDEO_MODEL "${id}". Available: ${Object.keys(VIDEO_MODELS).join(', ')}`);
  return spec;
}

export const defaultVideoSettings = (): VideoSettings => ({
  model: config.video.model,
  aspectRatio: config.video.aspectRatio,
  resolution: config.video.resolution,
  durationSec: config.video.durationSec,
  audio: config.video.audio && !!videoModel(config.video.model).audio,
  firstFrames: config.video.firstFrames,
});

const clipRange = (spec: VideoModelSpec) =>
  'allowed' in spec.duration
    ? { min: Math.min(...spec.duration.allowed), max: Math.max(...spec.duration.allowed) }
    : spec.duration;

/** Whether the model can render a clip of exactly this many seconds (e.g. Hailuo only does 6s or 10s). */
export function supportsDuration(spec: VideoModelSpec, seconds: number): boolean {
  if (!Number.isInteger(seconds)) return false;
  if ('allowed' in spec.duration) return spec.duration.allowed.includes(seconds);
  return seconds >= spec.duration.min && seconds <= spec.duration.max;
}

/** Closest duration the model accepts - only used to clamp values in requests, never to change what the producer picked. */
export function snapDuration(spec: VideoModelSpec, seconds: number): number {
  if ('allowed' in spec.duration) {
    return spec.duration.allowed.reduce((best, d) => (Math.abs(d - seconds) < Math.abs(best - seconds) ? d : best));
  }
  return Math.min(spec.duration.max, Math.max(spec.duration.min, Math.round(seconds)));
}

/**
 * The clips one run generates: a single clip of exactly the length the producer picked. A continuation or another
 * angle is a new run (or regeneration), and clips are merged on the Clips page - nothing is split behind your back.
 * Kept as a list so pricing and the storyboard don't care how many clips there are.
 */
export function planClips(spec: VideoModelSpec, seconds: number): number[] {
  return [supportsDuration(spec, seconds) ? seconds : snapDuration(spec, seconds)];
}

/** Settings this model can't honour, e.g. 21:9 on Kling or a 90s episode. Empty = all good. */
export function unsupportedSettings(spec: VideoModelSpec, s: VideoSettings): string[] {
  const problems: string[] = [];
  if (spec.aspectRatios && !spec.aspectRatios.includes(s.aspectRatio)) {
    problems.push(`aspect ratio ${s.aspectRatio} (supports ${spec.aspectRatios.join(', ')})`);
  }
  if (spec.resolutions && !spec.resolutions.includes(s.resolution)) {
    problems.push(`resolution ${s.resolution} (supports ${spec.resolutions.join(', ')})`);
  }
  if (!supportsDuration(spec, s.durationSec)) {
    const accepted = 'allowed' in spec.duration ? spec.duration.allowed.map((d) => `${d}s`).join(' or ') : `${spec.duration.min}-${spec.duration.max}s`;
    problems.push(`a ${s.durationSec}s clip (supports ${accepted})`);
  }
  if (s.audio && !spec.audio) problems.push('built-in audio');
  if (s.firstFrames && !spec.imageToVideoEndpoint) problems.push('starting from approved first frames');
  if (s.firstFrames && !FRAME_MODEL.aspectRatios.includes(s.aspectRatio)) {
    problems.push(`first frames at ${s.aspectRatio} (${FRAME_MODEL.label} supports ${FRAME_MODEL.aspectRatios.join(', ')})`);
  }
  return problems;
}

/** Request body for one first-frame image, optionally drawn as a trained Soul ID character. */
export function buildFrameInput(s: VideoSettings, prompt: string, characterReferenceId?: string) {
  return {
    prompt,
    aspect_ratio: s.aspectRatio,
    resolution: FRAME_MODEL.resolutionFor(s),
    batch_size: 1,
    ...(characterReferenceId && { custom_reference_id: characterReferenceId, custom_reference_strength: 1 }),
  };
}

/** Request body for a character's reference portraits (one batch, Soul ID trains on the ones the producer keeps). */
export function buildPortraitInput(description: string, style: string) {
  return {
    prompt:
      `Character portrait for a reference sheet: ${description} ` +
      `Single character, face and upper body clearly visible, plain soft background, ${style} style.`,
    aspect_ratio: SOUL_ID.portraitAspectRatio,
    resolution: '720p',
    batch_size: SOUL_ID.portraits,
  };
}

/** What the UI needs to render the settings form for each model. */
export function modelOptions() {
  return Object.entries(VIDEO_MODELS as Record<string, VideoModelSpec>).map(([id, m]) => {
    const { min, max } = clipRange(m);
    return {
      id,
      label: m.label,
      aspectRatios: m.aspectRatios ?? null,
      resolutions: m.resolutions ?? null,
      durationSec: { min, max, allowed: 'allowed' in m.duration ? m.duration.allowed : null },
      audio: m.audio ? { priceNote: m.audioPriceNote ?? null } : null,
    };
  });
}

/**
 * Endpoint + request body for one shot: only fields this model knows, with values in its ranges.
 * With an approved first frame it uses the model's image-to-video endpoint, and framing follows the image.
 */
export function buildVideoRequest(
  spec: VideoModelSpec,
  s: VideoSettings,
  shot: { prompt: string; durationSec: number; imageUrl?: string; audioPrompt?: string },
) {
  const fromImage = !!(shot.imageUrl && spec.imageToVideoEndpoint);
  // The audio part (dialogue + sound) goes last, and the visual part is shortened instead if the model has a length limit.
  const audio = s.audio && spec.audio && shot.audioPrompt ? ` ${shot.audioPrompt}` : '';
  const visual = spec.promptMaxLength ? shot.prompt.slice(0, Math.max(0, spec.promptMaxLength - audio.length)) : shot.prompt;
  return {
    endpoint: fromImage ? spec.imageToVideoEndpoint! : spec.endpoint,
    input: {
      ...(fromImage && { image_url: shot.imageUrl }),
      prompt: (visual + audio).trim(),
      duration: snapDuration(spec, shot.durationSec),
      ...(spec.aspectRatios && !fromImage && { aspect_ratio: s.aspectRatio }),
      ...(spec.resolutions && { resolution: s.resolution }),
      ...spec.audio?.(s.audio),
    },
  };
}
