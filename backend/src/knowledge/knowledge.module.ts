import { Module } from '@nestjs/common';
import { KnowledgeService } from './knowledge.service.js';
import { HybridSearchService } from './hybrid-search.service.js';
import { GraphService } from './graph.service.js';
import { EntityResolutionService } from './entity-resolution.service.js';
import { KnowledgeController } from './knowledge.controller.js';
import { WorldsModule } from '../worlds/worlds.service.js';

@Module({
  imports: [WorldsModule],
  providers: [KnowledgeService, HybridSearchService, GraphService, EntityResolutionService],
  controllers: [KnowledgeController],
  exports: [KnowledgeService, HybridSearchService, GraphService, EntityResolutionService],
})
export class KnowledgeModule {}
