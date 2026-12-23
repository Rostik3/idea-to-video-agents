import { Body, Controller, Get, Injectable, Post } from '@nestjs/common';
import { config } from '../config.js';
import { HiggsfieldClient } from './higgsfield.client.js';
import { FramesService } from './frames.service.js';
import {
  buildVideoRequest,
  defaultVideoSettings,
  FRAME_MODEL,
  modelOptions,
  planClips,
  unsupportedSettings,
  videoModel,
  VideoSettingsSchema,
  type VideoSettings,
} from './video-models.js';

export interface VideoQuote {
  settings: VideoSettings;
  clips: number[];
  /** Expected cost of the video clips if every clip passes QC on the first try; null when unknown. */
  usd: number | null;
  /** Upper bound if QC regenerates every clip up to the world's tries (QC_MAX_ATTEMPTS by default). */
  maxUsd: number | null;
  /** One first-frame image per clip (when first frames are on); each frame regeneration costs this again per frame. */
  framesUsd: number | null;
  source: 'rate' | 'estimate-api' | 'mock' | 'unavailable';
  problems: string[];
}

/**
 * Prices an episode before any money is spent. Uses the model's published per-second rate when we have one,
 * otherwise asks Higgsfield's free /estimate endpoint once per distinct clip length.
 */
@Injectable()
export class VideoPricingService {
  constructor(
    private readonly higgsfield: HiggsfieldClient,
    private readonly frames: FramesService,
  ) {}

  async quote(settings: VideoSettings, maxAttempts = config.qc.maxAttempts): Promise<VideoQuote> {
    const spec = videoModel(settings.model);
    const clips = planClips(spec, settings.durationSec);
    const problems = unsupportedSettings(spec, settings);
    const framePrice = settings.firstFrames && !problems.length ? await this.frames.pricePerFrame(settings) : 0;
    const result = (usd: number | null, source: VideoQuote['source']): VideoQuote => ({
      settings,
      clips,
      usd: usd === null ? null : round(usd),
      maxUsd: usd === null ? null : round(usd * maxAttempts),
      framesUsd: framePrice === null ? null : round(framePrice * clips.length, 3),
      source,
      problems,
    });

    if (problems.length) return result(null, 'unavailable');
    if (config.media.provider === 'mock') return result(0, 'mock');
    if (spec.pricePerSecond) return result(spec.pricePerSecond(settings) * sum(clips), 'rate');

    const perLength = new Map<number, number | undefined>();
    for (const d of new Set(clips)) {
      // Price the variant that will actually run (image-to-video when starting from first frames).
      const imageUrl = settings.firstFrames ? 'https://example.com/frame.png' : undefined;
      const { endpoint, input } = buildVideoRequest(spec, settings, { prompt: 'price estimate', durationSec: d, imageUrl });
      perLength.set(d, await this.higgsfield.estimate(endpoint, input));
    }
    if ([...perLength.values()].some((v) => v === undefined)) return result(null, 'unavailable');
    return result(sum(clips.map((d) => perLength.get(d)!)), 'estimate-api');
  }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round = (usd: number, digits = 2) => Math.round(usd * 10 ** digits) / 10 ** digits;

@Controller('video')
export class VideoController {
  constructor(private readonly pricing: VideoPricingService) {}

  /** Models, what each one supports, and the default settings - drives the settings form in the UI. */
  @Get('options')
  options() {
    return { provider: config.media.provider, defaults: defaultVideoSettings(), models: modelOptions(), frameModel: { label: FRAME_MODEL.label, aspectRatios: FRAME_MODEL.aspectRatios } };
  }

  @Post('quote')
  quote(@Body() body: unknown) {
    // Optional `maxAttempts`: the story world's QC tries, for the "if QC regenerates" bound.
    const tries = (body as { maxAttempts?: unknown } | null)?.maxAttempts;
    return this.pricing.quote(VideoSettingsSchema.parse(body), typeof tries === 'number' && tries >= 1 && tries <= 4 ? Math.round(tries) : undefined);
  }
}
