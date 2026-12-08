import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { EmbeddingsService } from '../llm/embeddings.service.js';
import { toVector } from '../common/vector.js';

const DUPLICATE_SIMILARITY = 0.93;

/** Long-term agent memory: canon facts established by past episodes of a story world, recalled semantically. */
@Injectable()
export class MemoryService {
  constructor(
    private readonly db: DbService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  async remember(world: string, content: string, kind: string, runId?: string) {
    const embedding = toVector(await this.embeddings.embedOne(content));
    const dup = await this.db.one<{ similarity: number }>(
      `SELECT 1 - (embedding <=> $1::vector) AS similarity FROM memories WHERE world_id = $2 ORDER BY embedding <=> $1::vector LIMIT 1`,
      [embedding, world],
    );
    if (dup && dup.similarity >= DUPLICATE_SIMILARITY) return { stored: false };
    await this.db.query(`INSERT INTO memories (world_id, kind, content, source_run, embedding) VALUES ($5, $1, $2, $3, $4::vector)`, [
      kind,
      content,
      runId ?? null,
      embedding,
      world,
    ]);
    return { stored: true };
  }

  async recall(world: string, query: string, k = 5) {
    return this.db.query<{ kind: string; content: string; similarity: number }>(
      `SELECT kind, content, 1 - (embedding <=> $1::vector) AS similarity FROM memories WHERE world_id = $3
       ORDER BY embedding <=> $1::vector LIMIT $2`,
      [toVector(await this.embeddings.embedOne(query)), k, world],
    );
  }

  list(world: string) {
    return this.db.query(
      `SELECT id, kind, content, source_run, created_at FROM memories WHERE world_id = $1 ORDER BY id DESC LIMIT 100`,
      [world],
    );
  }
}
