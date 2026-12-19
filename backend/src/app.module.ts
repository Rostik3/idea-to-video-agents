import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module.js';
import { LlmModule } from './llm/llm.module.js';
import { EventsModule } from './events/run-events.service.js';
import { KnowledgeModule } from './knowledge/knowledge.module.js';
import { MemoryModule } from './memory/memory.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { RunsModule } from './runs/runs.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { EvalsModule } from './evals/evals.module.js';
import { AuthModule } from './auth/auth.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { AccessModule } from './access/access.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [DbModule, LlmModule, EventsModule, KnowledgeModule, MemoryModule, InsightsModule, RunsModule, McpModule, EvalsModule, AccessModule, AuthModule, SettingsModule],
  controllers: [HealthController],
})
export class AppModule {}
