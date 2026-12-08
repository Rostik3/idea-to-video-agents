import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { MemoryModule } from '../memory/memory.module.js';
import { InsightsModule } from '../insights/insights.module.js';
import { MediaModule } from '../media/media.module.js';
import { LibraryModule } from '../library/library.module.js';
import { CharactersModule } from '../characters/characters.module.js';
import { WorldsModule } from '../worlds/worlds.service.js';
import { AgentsService } from './agents.service.js';

@Module({
  imports: [KnowledgeModule, MemoryModule, InsightsModule, MediaModule, LibraryModule, CharactersModule, WorldsModule],
  providers: [AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}
