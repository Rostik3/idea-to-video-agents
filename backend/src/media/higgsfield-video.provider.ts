import { Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import type { VideoProvider, VideoRequest, VideoStatusUpdate } from './video-provider.js';
import { buildVideoRequest, videoModel } from './video-models.js';
import { HiggsfieldClient, webhooksEnabled } from './higgsfield.client.js';

/**
 * Higgsfield video generation for every model in VIDEO_MODELS: text-to-video, or image-to-video from an approved
 * first frame. The clip is saved exactly as Higgsfield rendered it (no resizing or re-encoding).
 */
@Injectable()
export class HiggsfieldVideoProvider implements VideoProvider {
  readonly name = 'higgsfield';
  readonly placeholder = false;

  constructor(private readonly higgsfield: HiggsfieldClient) {}

  async generate(req: VideoRequest, onStatus: (update: VideoStatusUpdate) => void = () => {}) {
    const spec = videoModel(req.video.model);
    const { endpoint, input } = buildVideoRequest(spec, req.video, req);
    const ticketPath = `${req.outPath}.request.json`;
    const label = `${req.shotId}${req.imageUrl ? ' (from first frame)' : ''}`;
    const via = webhooksEnabled() ? 'webhook' : 'polling';
    await mkdir(dirname(req.outPath), { recursive: true });

    const requestId = await this.higgsfield.submit(endpoint, input, { ticketPath, idempotencyKey: `${req.runId}-${basename(req.outPath)}`, label });
    onStatus({ status: 'submitted', requestId, via });
    const result = await this.higgsfield.waitForCompletion(requestId, {
      ticketPath,
      label,
      onChange: (status) => onStatus({ status, requestId, via }),
    });
    if (!result.video?.url) throw new Error(`Higgsfield request ${requestId} completed without a video`);

    console.log(`[higgsfield-video.provider.ts] ${req.shotId}: completed, downloading ${result.video.url}`);
    onStatus({ status: 'downloading', requestId, via });
    const download = await fetch(result.video.url);
    if (!download.ok) throw new Error(`Download failed: HTTP ${download.status}`);
    await writeFile(req.outPath, Buffer.from(await download.arrayBuffer()));
    onStatus({ status: 'completed', requestId, via });

    const costUsd = spec.pricePerSecond ? spec.pricePerSecond(req.video) * Number(input.duration) : await this.higgsfield.estimate(endpoint, input);
    return { path: req.outPath, costUsd };
  }
}
