import { Controller, Get } from '@nestjs/common';
import { config } from './config.js';
import { VIDEO_MODELS } from './media/video-models.js';

@Controller('health')
export class HealthController {
  @Get()
  health() {
    return {
      ok: true,
      models: config.models,
      videoProvider: config.media.provider,
      video: config.video,
      availableVideoModels: Object.fromEntries(Object.entries(VIDEO_MODELS).map(([id, m]) => [id, m.label])),
    };
  }
}
