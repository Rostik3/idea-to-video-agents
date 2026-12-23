import type { VideoSettings } from './video-models.js';

export interface VideoRequest {
  runId: string;
  /** Episode-wide model + output shape; identical for every shot so clips stay joinable. */
  video: VideoSettings;
  shotId: string;
  prompt: string;
  durationSec: number;
  /** Fixed per character set, so re-generations stay visually consistent. */
  seed: number;
  outPath: string;
  caption: string;
  /** Approved first frame (public URL): the shot is animated from it with the model's image-to-video endpoint. */
  imageUrl?: string;
  /** Dialogue + sound for the model's built-in audio (used only when video.audio is on). */
  audioPrompt?: string;
}

/** Progress of one shot while it's generated - drives the "waiting for Higgsfield" indicator. */
export interface VideoStatusUpdate {
  status: 'submitted' | 'queued' | 'in_progress' | 'downloading' | 'completed';
  requestId?: string;
  /** How we learn about progress: a webhook call from Higgsfield, or our own status polling. */
  via?: 'webhook' | 'polling';
}

/**
 * Adapter every video model implements. Integrating a newly released model
 * (Veo, Kling, Runway, a self-hosted one...) = one new class + one VIDEO_PROVIDER value.
 */
export interface VideoProvider {
  readonly name: string;
  /** Placeholder providers render the description instead of a real scene; QC adapts its rubric. */
  readonly placeholder: boolean;
  generate(req: VideoRequest, onStatus?: (update: VideoStatusUpdate) => void): Promise<{ path: string; costUsd?: number }>;
}

/** Thrown when retrying cannot help (content moderation, invalid input, missing credentials). */
export class NonRetryableError extends Error {}

export const VIDEO_PROVIDER = Symbol('VIDEO_PROVIDER');
