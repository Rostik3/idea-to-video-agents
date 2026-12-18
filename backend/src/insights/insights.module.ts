import { Controller, Get, Module } from '@nestjs/common';
import { InsightsService } from './insights.service.js';
import { CurrentUser, type User } from '../auth/auth.js';

@Controller('insights')
class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  patterns(@CurrentUser() user: User) {
    return this.insights.patterns(user.id);
  }
}

@Module({ providers: [InsightsService], controllers: [InsightsController], exports: [InsightsService] })
export class InsightsModule {}
