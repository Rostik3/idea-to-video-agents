import { z } from 'zod';
import { defineTool, type AgentTool } from '../../llm/llm.service.js';
import type { HybridSearchService } from '../../knowledge/hybrid-search.service.js';
import type { GraphService } from '../../knowledge/graph.service.js';
import type { MemoryService } from '../../memory/memory.service.js';

/**
 * The same KB capabilities are exposed to agents (here), to humans (REST) and to external clients (MCP).
 * The world is bound in code, not passed by the model: an agent can't wander into another story's canon.
 */
export const kbTools = (world: string, search: HybridSearchService, graph: GraphService, memory: MemoryService): AgentTool[] => [
  defineTool({
    name: 'search_kb',
    description: "Hybrid semantic + keyword search over this story's bible and production docs, expanded with knowledge-graph facts.",
    schema: z.object({ query: z.string() }),
    run: async ({ query }) => {
      const res = await search.search(world, query, 4);
      return { passages: res.hits.map((h) => ({ source: h.title, text: h.content })), graphFacts: res.graphFacts };
    },
  }),
  defineTool({
    name: 'get_entity',
    description: 'Get the canonical description of a character/location/object and its relations from the knowledge graph.',
    schema: z.object({ name: z.string().describe('Canonical name as written in the bible') }),
    run: async ({ name }) => (await graph.entity(world, name)) ?? { error: `No entity named ${name}` },
  }),
  defineTool({
    name: 'recall_memory',
    description: 'Recall canon facts established by previously produced episodes.',
    schema: z.object({ query: z.string() }),
    run: async ({ query }) => (await memory.recall(world, query, 5)).map((m) => m.content),
  }),
];
