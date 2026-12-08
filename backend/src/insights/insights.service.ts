import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { EmbeddingsService } from '../llm/embeddings.service.js';
import { cosine, toVector } from '../common/vector.js';

const CLUSTER_SIMILARITY = 0.55;
const AUTO_APPROVE_MIN_RUNS = 3;
const AUTO_APPROVE_MIN_RATE = 0.8;

/**
 * Analyses what people ask the agents for. Intents whose scripts are consistently approved
 * without edits get automated: the human-review step is skipped for them.
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly db: DbService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  async log(runId: string, text: string, intent: string) {
    await this.db.query(`INSERT INTO user_requests (run_id, text, intent, embedding) VALUES ($1, $2, $3, $4::vector)`, [
      runId,
      text,
      intent,
      toVector(await this.embeddings.embedOne(text)),
    ]);
    await this.db.query(`UPDATE runs SET intent = $2 WHERE id = $1`, [runId, intent]);
  }

  intentStats() {
    return this.db.query<{ intent: string; runs: number; reviewed: number; unchanged_rate: number | null; avg_cost: number }>(
      `SELECT intent, count(*)::int AS runs,
              count(approved_unchanged)::int AS reviewed,
              avg(CASE WHEN approved_unchanged THEN 1.0 WHEN approved_unchanged = false THEN 0.0 END)::float AS unchanged_rate,
              avg(cost_usd)::float AS avg_cost
       FROM runs WHERE intent IS NOT NULL GROUP BY intent ORDER BY runs DESC`,
    );
  }

  async shouldAutoApprove(intent: string) {
    if (intent === 'other') return false;
    const stat = (await this.intentStats()).find((s) => s.intent === intent);
    return !!stat && stat.reviewed >= AUTO_APPROVE_MIN_RUNS && (stat.unchanged_rate ?? 0) >= AUTO_APPROVE_MIN_RATE;
  }

  /** Greedy single-pass clustering of request embeddings -> recurring request patterns. */
  async patterns() {
    const rows = await this.db.query<{ text: string; intent: string; embedding: string }>(
      `SELECT text, intent, embedding::text FROM user_requests ORDER BY id`,
    );
    const clusters: { centroid: number[]; members: { text: string; intent: string }[] }[] = [];
    for (const row of rows) {
      const vec = JSON.parse(row.embedding) as number[];
      const best = clusters
        .map((c) => ({ c, sim: cosine(c.centroid, vec) }))
        .sort((a, b) => b.sim - a.sim)[0];
      if (best && best.sim >= CLUSTER_SIMILARITY) best.c.members.push(row);
      else clusters.push({ centroid: vec, members: [row] });
    }
    const stats = await this.intentStats();
    return {
      intents: stats.map((s) => ({
        ...s,
        automated: s.intent !== 'other' && s.reviewed >= AUTO_APPROVE_MIN_RUNS && (s.unchanged_rate ?? 0) >= AUTO_APPROVE_MIN_RATE,
      })),
      clusters: clusters
        .filter((c) => c.members.length > 1)
        .map((c) => {
          const counts = new Map<string, number>();
          c.members.forEach((m) => counts.set(m.intent, (counts.get(m.intent) ?? 0) + 1));
          const dominantIntent = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
          return { size: c.members.length, dominantIntent, examples: c.members.slice(0, 4).map((m) => m.text) };
        })
        .sort((a, b) => b.size - a.size),
      policy: { minReviewedRuns: AUTO_APPROVE_MIN_RUNS, minUnchangedRate: AUTO_APPROVE_MIN_RATE },
    };
  }
}
