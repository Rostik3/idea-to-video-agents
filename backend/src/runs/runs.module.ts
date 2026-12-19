import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { RunsService } from './runs.service.js';
import { RunsController } from './runs.controller.js';
import { WorldsModule } from '../worlds/worlds.service.js';
import { MediaModule } from '../media/media.module.js';

@Module({ imports: [AgentsModule, WorldsModule, MediaModule], providers: [RunsService], controllers: [RunsController], exports: [RunsService] })
export class RunsModule {}
