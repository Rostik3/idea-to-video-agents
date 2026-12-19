import { All, Controller, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { HybridSearchService } from '../knowledge/hybrid-search.service.js';
import { GraphService } from '../knowledge/graph.service.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { MemoryService } from '../memory/memory.service.js';
import { RunsService } from '../runs/runs.service.js';
import { WorldsService } from '../worlds/worlds.service.js';
import { AllowApiToken, type User } from '../auth/auth.js';

const json = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });

/**
 * MCP server (Streamable HTTP, stateless) exposing the shared Knowledge Base and the pipeline,
 * so people's own AI clients (Claude Desktop, Claude Code, IDEs) and other teams' agents use the same KB.
 */
@AllowApiToken()
@Controller('mcp')
export class McpController {
  constructor(
    private readonly search: HybridSearchService,
    private readonly graph: GraphService,
    private readonly knowledge: KnowledgeService,
    private readonly memory: MemoryService,
    private readonly runs: RunsService,
    private readonly worlds: WorldsService,
  ) {}

  /** One server per request, acting for the signed-in user: every tool sees only that user's worlds and runs. */
  private server(user: User) {
    const own = async (id: string) => (await this.worlds.require(id, user.id)).id;
    const server = new McpServer({ name: 'imastudio', version: '0.1.0' });
    const world = z.string().describe('Story world id (see list_worlds)');
    server.registerTool(
      'list_worlds',
      { description: 'Story worlds (each story has its own knowledge base, graph, memory and characters).', inputSchema: {} },
      async () => json(await this.worlds.list(user.id)),
    );
    server.registerTool(
      'search_kb',
      {
        description: "Hybrid (vector + keyword + knowledge graph) search over one story world's bible and docs.",
        inputSchema: { world, query: z.string(), k: z.number().optional() },
      },
      async (a) => json(await this.search.search(await own(a.world), a.query, a.k ?? 5)),
    );
    server.registerTool(
      'get_entity',
      { description: 'Canonical description and relations of a character, location or object.', inputSchema: { world, name: z.string() } },
      async (a) => json(await this.graph.entity(await own(a.world), a.name)),
    );
    server.registerTool(
      'add_document',
      {
        description: "Add a document to a story world's knowledge base (it is chunked, embedded and graph-extracted).",
        inputSchema: { world, title: z.string(), content: z.string(), department: z.string().optional() },
      },
      async (a) => json(await this.knowledge.ingest(await own(a.world), a.title, a.content, a.department)),
    );
    server.registerTool(
      'recall_memory',
      { description: 'Canon facts established by previously produced episodes of a story world.', inputSchema: { world, query: z.string() } },
      async (a) => json(await this.memory.recall(await own(a.world), a.query)),
    );
    server.registerTool(
      'start_episode',
      {
        description: 'Start the idea-to-episode pipeline. Without `world` the idea becomes a new story with its own world. Returns a run id.',
        inputSchema: { idea: z.string(), world: z.string().optional().describe('Existing world id to continue') },
      },
      async (a) => json(await this.runs.start(user.id, a.idea, a.world)),
    );
    server.registerTool(
      'get_run',
      { description: 'Status, script, shots and events of a pipeline run.', inputSchema: { runId: z.string() } },
      async ({ runId }) => json(await this.runs.detail(user.id, runId)),
    );
    return server;
  }

  @Post()
  async handle(@Req() req: Request & { user: User }, @Res() res: Response) {
    const server = this.server(req.user);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }

  @All()
  notAllowed(@Res() res: Response) {
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed (stateless server)' }, id: null });
  }
}
