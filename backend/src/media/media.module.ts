import { Module } from '@nestjs/common';
import { config } from '../config.js';
import { FfmpegService } from './ffmpeg.service.js';
import { MockVideoProvider } from './mock-video.provider.js';
import { HiggsfieldVideoProvider } from './higgsfield-video.provider.js';
import { MediaQueueService } from './media-queue.service.js';
import { VIDEO_PROVIDER } from './video-provider.js';
import { VideoController, VideoPricingService } from './video-pricing.service.js';
import { HiggsfieldWebhookController } from './higgsfield-webhook.controller.js';
import { HiggsfieldClient } from './higgsfield.client.js';
import { FramesService } from './frames.service.js';

@Module({
  providers: [
    FfmpegService,
    HiggsfieldClient,
    FramesService,
    MockVideoProvider,
    HiggsfieldVideoProvider,
    {
      provide: VIDEO_PROVIDER,
      inject: [MockVideoProvider, HiggsfieldVideoProvider],
      // VIDEO_PROVIDER=mock keeps a free, offline mode for development.
      useFactory: (mock: MockVideoProvider, higgsfield: HiggsfieldVideoProvider) => (config.media.provider === 'mock' ? mock : higgsfield),
    },
    MediaQueueService,
    VideoPricingService,
  ],
  controllers: [VideoController, HiggsfieldWebhookController],
  exports: [FfmpegService, MediaQueueService, VideoPricingService, FramesService, HiggsfieldClient],
})
export class MediaModule {}
