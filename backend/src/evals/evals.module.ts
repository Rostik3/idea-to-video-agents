import { Controller, Get, Module, Post } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { EvalsService } from './evals.service.js';

@Controller('evals')
class EvalsController {
  constructor(private readonly evals: EvalsService) {}

  @Get()
  history() {
    return this.evals.history();
  }

  @Post('run')
  run() {
    return this.evals.runSuite();
  }
}

@Module({ imports: [AgentsModule], providers: [EvalsService], controllers: [EvalsController], exports: [EvalsService] })
export class EvalsModule {}
