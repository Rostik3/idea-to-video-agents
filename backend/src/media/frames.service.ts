import { Injectable } from '@nestjs/common';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config } from '../config.js';
import { DbService } from '../db/db.service.js';
import { RunEventsService } from '../events/run-events.service.js';
import { FfmpegService } from './ffmpeg.service.js';
import { HiggsfieldClient } from './higgsfield.client.js';
import { downloadImage, mediaUrl as urlFor } from './images.js';
import { buildFrameInput, FRAME_MODEL, type VideoSettings } from './video-models.js';

export interface GeneratedFrame {
  /** Local file, shown in the UI via `url`. */
  path: string;
  url: string;
  /** Higgsfield-hosted image URL - the image-to-video request points at it (kept 7 days by Higgsfield). */
  remoteUrl?: string;
  costUsd: number;
}

export interface FrameShot {
  shotId: string;
  prompt: string;
  attempt: number;
  seed: number;
  character?: { name: string; referenceId: string };
}

const PALETTE = ['0x1e3a5f', '0x4a1e5f', '0x1e5f3a', '0x5f3a1e', '0x5f1e2e', '0x2e2e5f'];

/**
 * First frames: one still image per shot, approved by the producer before any (expensive) video is generated.
 * Uses SOUL V2 on Higgsfield, or FFmpeg placeholder cards when VIDEO_PROVIDER=mock.
 */
@Injectable()
export class FramesService {
  private readonly priceCache = new Map<string, number>();

  constructor(
    private readonly higgsfield: HiggsfieldClient,
    private readonly ffmpeg: FfmpegService,
    private readonly db: DbService,
    private readonly runEvents: RunEventsService,
  ) {}

  /** `character`: a trained Soul ID the frame is drawn as (one per image - SOUL takes a single reference). */
  async generate(runId: string, settings: VideoSettings, shot: FrameShot): Promise<GeneratedFrame> {
    const base = resolve(config.media.dir, 'runs', runId, `${shot.shotId}-frame-v${shot.attempt}`);
    await mkdir(dirname(base), { recursive: true });
    const frame = config.media.provider === 'mock' ? await this.mockFrame(base, settings, shot) : await this.higgsfieldFrame(runId, base, settings, shot);

    if (frame.costUsd) await this.db.query(`UPDATE runs SET cost_usd = cost_usd + $2, updated_at = now() WHERE id = $1`, [runId, frame.costUsd]);
    await this.runEvents.emit({
      runId,
      node: 'keyframes',
      type: 'info',
      message: `${shot.shotId}: first frame ready (attempt ${shot.attempt})${shot.character ? ` as Soul ID ${shot.character.name}` : ''}`,
      payload: { kind: 'frame_status', shotId: shot.shotId, url: frame.url },
    });
    return frame;
  }

  /** Price of one frame at these settings (used by the quote shown before approval). */
  async pricePerFrame(settings: VideoSettings) {
    if (config.media.provider === 'mock') return 0;
    const resolution = FRAME_MODEL.resolutionFor(settings);
    if (!this.priceCache.has(resolution)) {
      const usd = await this.higgsfield.estimate(FRAME_MODEL.endpoint, buildFrameInput(settings, 'price estimate'));
      if (usd !== undefined) this.priceCache.set(resolution, usd);
    }
    return this.priceCache.get(resolution) ?? null;
  }

  private async higgsfieldFrame(runId: string, base: string, settings: VideoSettings, shot: FrameShot) {
    const input = buildFrameInput(settings, `${shot.prompt} Still image: the opening frame of this shot.`, shot.character?.referenceId);
    const ticketPath = `${base}.request.json`;
    const label = `${shot.shotId} first frame`;
    const requestId = await this.higgsfield.submit(FRAME_MODEL.endpoint, input, { ticketPath, idempotencyKey: `${runId}-${base.split('/').pop()}`, label });
    const result = await this.higgsfield.waitForCompletion(requestId, { ticketPath, label });
    const remoteUrl = result.images?.[0]?.url;
    if (!remoteUrl) throw new Error(`Higgsfield request ${requestId} completed without an image`);

    const path = await downloadImage(remoteUrl, base);
    return { path, url: urlFor(path), remoteUrl, costUsd: (await this.pricePerFrame(settings)) ?? 0 };
  }

  private async mockFrame(base: string, settings: VideoSettings, shot: FrameShot) {
    const path = await this.ffmpeg.stillCard(`${base}.png`, {
      color: PALETTE[shot.seed % PALETTE.length],
      heading: `${shot.shotId} · first frame${shot.character ? ` · Soul ID ${shot.character.name}` : ''}`,
      body: shot.prompt,
      aspectRatio: settings.aspectRatio,
    });
    return { path, url: urlFor(path), costUsd: 0 };
  }
}

