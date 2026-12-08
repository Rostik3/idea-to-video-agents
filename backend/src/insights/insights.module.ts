import { Controller, Get, Module } from '@nestjs/common';
import { InsightsService } from './insights.service.js';

@Controller('insights')
class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  patterns() {
    return this.insights.patterns();
  }
}

@Module({ providers: [InsightsService], controllers: [InsightsController], exports: [InsightsService] })
export class InsightsModule {}
