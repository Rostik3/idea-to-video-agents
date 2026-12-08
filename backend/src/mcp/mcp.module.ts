import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { MemoryModule } from '../memory/memory.module.js';
import { RunsModule } from '../runs/runs.module.js';
import { McpController } from './mcp.controller.js';
import { WorldsModule } from '../worlds/worlds.service.js';

@Module({ imports: [KnowledgeModule, MemoryModule, RunsModule, WorldsModule], controllers: [McpController] })
export class McpModule {}
