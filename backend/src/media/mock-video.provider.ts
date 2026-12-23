import { Injectable } from '@nestjs/common';
import { config } from '../config.js';
import { FfmpegService } from './ffmpeg.service.js';
import type { VideoProvider, VideoRequest, VideoStatusUpdate } from './video-provider.js';

const PALETTE = ['0x1e3a5f', '0x4a1e5f', '0x1e5f3a', '0x5f3a1e', '0x5f1e2e', '0x2e2e5f'];

/** Free, offline development provider (VIDEO_PROVIDER=mock): renders the shot description as a title card. Randomly fails to exercise retries. */
@Injectable()
export class MockVideoProvider implements VideoProvider {
  readonly name = 'mock';
  readonly placeholder = true;

  constructor(private readonly ffmpeg: FfmpegService) {}

  async generate(req: VideoRequest, onStatus: (update: VideoStatusUpdate) => void = () => {}) {
    console.log(`[mock-video.provider.ts] Generating ${req.shotId}: ${req.durationSec}s, seed ${req.seed}, prompt "${req.prompt.slice(0, 80)}..."`);
    if (req.video.audio && req.audioPrompt) console.log(`[mock-video.provider.ts] ${req.shotId} audio: ${req.audioPrompt}`);
    // Same status sequence as Higgsfield, with short pauses, so the waiting indicator can be tried for free.
    const pause = () => new Promise((r) => setTimeout(r, 1500));
    onStatus({ status: 'submitted', via: 'polling' });
    await pause();
    onStatus({ status: 'queued', via: 'polling' });
    await pause();
    onStatus({ status: 'in_progress', via: 'polling' });
    if (Math.random() < config.media.mockFailureRate) {
      console.log(`[mock-video.provider.ts] Simulated failure for ${req.shotId} (MOCK_FAILURE_RATE=${config.media.mockFailureRate})`);
      throw new Error('Mock provider: transient GPU timeout');
    }
    await this.ffmpeg.titleCard(req.outPath, {
      color: PALETTE[req.seed % PALETTE.length],
      heading: req.caption,
      body: req.prompt,
      durationSec: req.durationSec,
      audio: req.video.audio,
    });
    onStatus({ status: 'completed', via: 'polling' });
    return { path: req.outPath };
  }
}
