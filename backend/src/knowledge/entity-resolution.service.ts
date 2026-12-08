import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { EmbeddingsService } from '../llm/embeddings.service.js';
import { LlmService } from '../llm/llm.service.js';
import { toVector } from '../common/vector.js';

export interface EntityCandidate {
  name: string;
  type: string;
  description: string;
  aliases: string[];
}

const normalise = (s: string) =>
  s.toLowerCase().replace(/\b(the|dr|mr|mrs|ms|captain|capt|professor|prof|grandma|grandpa|granny|aunt|uncle)\b\.?/g, '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

const AUTO_MERGE = 0.9;
const ASK_LLM = 0.72;

const tokens = (s: string) => new Set(normalise(s).split(' ').filter(Boolean));
/** "Theo" vs "Theo Vance": every token of the shorter name appears in the longer one. */
const partialNameMatch = (a: string, b: string) => {
  const [short, long] = [tokens(a), tokens(b)].sort((x, y) => x.size - y.size);
  return short.size > 0 && [...short].every((t) => long.has(t));
};

/**
 * Entity resolution in tiers, cheapest first (always within one story world - "Max" in two stories is two entities):
 *  1. normalised name / alias exact match
 *  2. embedding similarity of "name: description" (auto-merge above AUTO_MERGE)
 *  3. ambiguous cases -> a small LLM judges whether both mentions are the same entity.
 *     Ambiguous = similarity in the grey band, or a partial name match ("Theo" vs "Theo Vance").
 */
@Injectable()
export class EntityResolutionService {
  constructor(
    private readonly db: DbService,
    private readonly embeddings: EmbeddingsService,
    private readonly llm: LlmService,
  ) {}

  async resolve(world: string, candidate: EntityCandidate): Promise<{ canonicalName: string; merged: boolean; method: string }> {
    const keys = [candidate.name, ...candidate.aliases].map(normalise).filter(Boolean);
    const all = await this.db.query<{ canonical_name: string; aliases: string[] }>(
      `SELECT canonical_name, aliases FROM entities WHERE world_id = $1 AND type = $2`,
      [world, candidate.type],
    );
    const exact = all.find((e) => [e.canonical_name, ...e.aliases].map(normalise).some((k) => keys.includes(k)));
    if (exact) return this.merge(world, exact.canonical_name, candidate, 'exact');

    const embedding = await this.embeddings.embedOne(`${candidate.name}: ${candidate.description}`);
    const nearest = await this.db.one<{ canonical_name: string; description: string; similarity: number }>(
      `SELECT canonical_name, description, 1 - (embedding <=> $1::vector) AS similarity
       FROM entities WHERE world_id = $3 AND type = $2 ORDER BY embedding <=> $1::vector LIMIT 1`,
      [toVector(embedding), candidate.type, world],
    );

    if (nearest && nearest.similarity >= AUTO_MERGE) return this.merge(world, nearest.canonical_name, candidate, 'embedding');

    const partial = all.find((e) => [e.canonical_name, ...e.aliases].some((n) => partialNameMatch(n, candidate.name)));
    const suspects = new Set<string>();
    if (partial) suspects.add(partial.canonical_name);
    if (nearest && nearest.similarity >= ASK_LLM) suspects.add(nearest.canonical_name);

    for (const suspect of suspects) {
      const existing = await this.db.one<{ description: string }>(`SELECT description FROM entities WHERE world_id = $1 AND canonical_name = $2`, [world, suspect]);
      const verdict = await this.llm.structured({
        name: 'entity_resolution',
        role: 'fast',
        effort: 'low',
        maxTokens: 2000,
        system: 'You decide whether two knowledge-base mentions refer to the same real entity in a fictional series.',
        content: `A: ${suspect} - ${existing?.description}\nB: ${candidate.name} (aliases: ${candidate.aliases.join(', ') || 'none'}) - ${candidate.description}`,
        schema: z.object({ same: z.boolean(), reason: z.string() }),
      });
      if (verdict.same) return this.merge(world, suspect, candidate, 'llm');
    }

    await this.db.query(
      `INSERT INTO entities (world_id, canonical_name, type, description, aliases, embedding) VALUES ($1, $2, $3, $4, $5, $6::vector)
       ON CONFLICT (world_id, canonical_name) DO NOTHING`,
      [world, candidate.name, candidate.type, candidate.description, candidate.aliases, toVector(embedding)],
    );
    return { canonicalName: candidate.name, merged: false, method: 'new' };
  }

  private async merge(world: string, canonicalName: string, candidate: EntityCandidate, method: string) {
    const newAliases = [candidate.name, ...candidate.aliases].filter((a) => a !== canonicalName);
    await this.db.query(
      `UPDATE entities SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || $2::text[])),
         description = CASE WHEN length($3) > length(description) THEN $3 ELSE description END
       WHERE world_id = $4 AND canonical_name = $1`,
      [canonicalName, newAliases, candidate.description, world],
    );
    return { canonicalName, merged: true, method };
  }

  /** Find canonical entities mentioned in free text (by name or alias). */
  async mentionedIn(world: string, text: string): Promise<string[]> {
    const haystack = ` ${normalise(text)} `;
    const all = await this.db.query<{ canonical_name: string; aliases: string[] }>(`SELECT canonical_name, aliases FROM entities WHERE world_id = $1`, [world]);
    return all
      .filter((e) => [e.canonical_name, ...e.aliases].some((n) => normalise(n) && haystack.includes(` ${normalise(n)} `)))
      .map((e) => e.canonical_name);
  }
}
