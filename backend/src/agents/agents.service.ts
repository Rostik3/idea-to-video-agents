import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { config } from '../config.js';
import { LlmService } from '../llm/llm.service.js';
import { HybridSearchService } from '../knowledge/hybrid-search.service.js';
import { GraphService } from '../knowledge/graph.service.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { MemoryService } from '../memory/memory.service.js';
import { InsightsService } from '../insights/insights.service.js';
import { MediaQueueService } from '../media/media-queue.service.js';
import { FfmpegService } from '../media/ffmpeg.service.js';
import { RunEventsService } from '../events/run-events.service.js';
import { LibraryService } from '../library/library.service.js';
import { FramesService } from '../media/frames.service.js';
import { CharactersService } from '../characters/characters.service.js';
import { WorldsService } from '../worlds/worlds.service.js';
import type { AgentDeps } from './deps.js';
import { buildEpisodeGraph, type EpisodeGraph } from './graph.js';

@Injectable()
export class AgentsService implements OnModuleInit, OnModuleDestroy {
  readonly deps: AgentDeps;
  graph!: EpisodeGraph;
  private checkpointer = PostgresSaver.fromConnString(config.databaseUrl);

  constructor(
    llm: LlmService,
    search: HybridSearchService,
    graph: GraphService,
    knowledge: KnowledgeService,
    memory: MemoryService,
    insights: InsightsService,
    media: MediaQueueService,
    ffmpeg: FfmpegService,
    events: RunEventsService,
    library: LibraryService,
    frames: FramesService,
    characters: CharactersService,
    worlds: WorldsService,
  ) {
    this.deps = { llm, search, graph, knowledge, memory, insights, media, ffmpeg, events, library, frames, characters, worlds };
  }

  async onModuleInit() {
    await this.checkpointer.setup(); // creates LangGraph checkpoint tables
    this.graph = buildEpisodeGraph(this.deps, this.checkpointer);
  }

  async onModuleDestroy() {
    await this.checkpointer.end();
  }
}
