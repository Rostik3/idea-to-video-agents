import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { EmbeddingsService } from '../llm/embeddings.service.js';
import { toVector } from '../common/vector.js';
import { withSpan } from '../tracing.js';
import { GraphService, type GraphFact } from './graph.service.js';
import { EntityResolutionService } from './entity-resolution.service.js';

export interface SearchHit {
  chunkId: number;
  title: string;
  department: string;
  content: string;
  score: number;
  via: string[];
}

export interface SearchResult {
  hits: SearchHit[];
  entities: string[];
  graphFacts: GraphFact[];
}

const RRF_K = 60;

/**
 * Hybrid RAG: dense vectors + BM25-style keyword search, fused with RRF, then expanded through the knowledge graph.
 * Always within one story world.
 */
@Injectable()
export class HybridSearchService {
  constructor(
    private readonly db: DbService,
    private readonly embeddings: EmbeddingsService,
    private readonly graph: GraphService,
    private readonly resolver: EntityResolutionService,
  ) {}

  search(world: string, query: string, k = 5): Promise<SearchResult> {
    return withSpan('kb.hybrid_search', { world, query, k }, async () => {
      const embedding = await this.embeddings.embedOne(query);
      type Row = { id: number; title: string; department: string; content: string };
      const [dense, sparse] = await Promise.all([
        this.db.query<Row>(
          `SELECT c.id, d.title, d.department, c.content FROM chunks c JOIN documents d ON d.id = c.document_id
           WHERE d.world_id = $2 ORDER BY c.embedding <=> $1::vector LIMIT 20`,
          [toVector(embedding), world],
        ),
        this.db.query<Row>(
          `SELECT c.id, d.title, d.department, c.content FROM chunks c JOIN documents d ON d.id = c.document_id
           WHERE d.world_id = $2 AND c.tsv @@ websearch_to_tsquery('english', $1)
           ORDER BY ts_rank_cd(c.tsv, websearch_to_tsquery('english', $1)) DESC LIMIT 20`,
          [query, world],
        ),
      ]);

      const fused = new Map<number, SearchHit>();
      const add = (rows: Row[], via: string) =>
        rows.forEach((row, rank) => {
          const hit = fused.get(row.id) ?? { chunkId: row.id, title: row.title, department: row.department, content: row.content, score: 0, via: [] };
          hit.score += 1 / (RRF_K + rank + 1);
          hit.via.push(via);
          fused.set(row.id, hit);
        });
      add(dense, 'vector');
      add(sparse, 'keyword');
      const hits = [...fused.values()].sort((a, b) => b.score - a.score).slice(0, k);

      // Graph expansion: entities in the query or the retrieved chunks pull in their relations.
      const entities = await this.resolver.mentionedIn(world, [query, ...hits.map((h) => h.content)].join('\n'));
      const graphFacts = await this.graph.neighbourhood(world, entities);
      return { hits, entities, graphFacts };
    });
  }
}
