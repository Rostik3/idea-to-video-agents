import type { LlmService } from '../llm/llm.service.js';
import type { HybridSearchService } from '../knowledge/hybrid-search.service.js';
import type { GraphService } from '../knowledge/graph.service.js';
import type { KnowledgeService } from '../knowledge/knowledge.service.js';
import type { MemoryService } from '../memory/memory.service.js';
import type { InsightsService } from '../insights/insights.service.js';
import type { MediaQueueService } from '../media/media-queue.service.js';
import type { FfmpegService } from '../media/ffmpeg.service.js';
import type { RunEventsService } from '../events/run-events.service.js';
import type { LibraryService } from '../library/library.service.js';
import type { FramesService } from '../media/frames.service.js';
import type { CharactersService } from '../characters/characters.service.js';
import type { WorldsService } from '../worlds/worlds.service.js';

export interface AgentDeps {
  llm: LlmService;
  search: HybridSearchService;
  graph: GraphService;
  knowledge: KnowledgeService;
  memory: MemoryService;
  insights: InsightsService;
  media: MediaQueueService;
  ffmpeg: FfmpegService;
  events: RunEventsService;
  library: LibraryService;
  frames: FramesService;
  characters: CharactersService;
  worlds: WorldsService;
}
