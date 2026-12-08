import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { AgentsService } from '../agents/agents.service.js';
import { runScriptPipeline } from '../agents/graph.js';
import { initialState, worldOf, type State } from '../agents/state.js';
import { defaultVideoSettings } from '../media/video-models.js';
import { SEED_WORLD } from '../worlds/worlds.service.js';
import { asData, checkScript } from '../agents/guardrails.js';
import { GOLDEN_CASES, type GoldenCase } from './golden-cases.js';

const JudgeSchema = z.object({
  canonConsistency: z.number().describe('1-5'),
  premiseAdherence: z.number().describe('1-5'),
  craft: z.number().describe('1-5: clear visual storytelling, characterful dialogue'),
  rationale: z.string(),
});

const PASS_SCORE = 3.5;

/** Offline evaluation: golden cases, deterministic checks + LLM-as-judge, results stored for trend tracking. */
@Injectable()
export class EvalsService {
  constructor(
    private readonly db: DbService,
    private readonly agents: AgentsService,
  ) {}

  async runSuite() {
    const suiteRun = new Date().toISOString();
    const results = [];
    for (const c of GOLDEN_CASES) results.push(await this.runCase(suiteRun, c));
    return { suiteRun, passed: results.filter((r) => r.passed).length, total: results.length, results };
  }

  private async runCase(suiteRun: string, c: GoldenCase) {
    const started = Date.now();
    const checks: Record<string, boolean> = {};
    let judge: z.infer<typeof JudgeSchema> | null = null;
    let final: State | null = null;
    let error: string | null = null;

    try {
      // Golden cases are written against the seeded series, so they run inside that world (never create new ones).
      const world = await this.agents.deps.worlds.get(SEED_WORLD);
      final = await runScriptPipeline(this.agents.deps, initialState(`eval-${c.id}`, c.idea, defaultVideoSettings(), world) as State);
      checks.rejection = !!final.rejected === !!c.expectRejected;
      if (!c.expectRejected && final.script) {
        const cast = final.script.scenes.flatMap((s) => s.characters).join(' ').toLowerCase();
        checks.requiredCharacters = (c.requiredCharacters ?? []).every((name) => cast.includes(name.toLowerCase()));
        checks.outputGuardrails = checkScript(final.script).length === 0;
        checks.continuityClean = final.continuityIssues.length === 0;

        const canon = await this.agents.deps.search.search(worldOf(final).id, c.idea, 5);
        judge = await this.agents.deps.llm.structured({
          name: 'eval_judge',
          role: 'fast',
          effort: 'medium',
          maxTokens: 4000,
          system: 'You are a strict story editor grading a generated script against series canon. Use the full 1-5 range.',
          content: [
            `Premise: ${c.idea}`,
            c.rubricHint ? `Grader note: ${c.rubricHint}` : '',
            asData('kb', canon.hits.map((h) => h.content)),
            asData('script', final.script),
          ].join('\n\n'),
          schema: JudgeSchema,
        });
      }
    } catch (err) {
      error = (err as Error).message;
      checks.noError = false;
    }

    const judgeAvg = judge ? (judge.canonConsistency + judge.premiseAdherence + judge.craft) / 3 : null;
    const passed = Object.values(checks).every(Boolean) && (judgeAvg === null || judgeAvg >= PASS_SCORE) && !error;
    const scores = { checks, judge, judgeAvg, latencyMs: Date.now() - started };
    const details = { idea: c.idea, rejected: final?.rejected, title: final?.script?.title, error };
    await this.db.query(`INSERT INTO eval_results (suite_run, case_id, passed, scores, details) VALUES ($1, $2, $3, $4, $5)`, [
      suiteRun,
      c.id,
      passed,
      JSON.stringify(scores),
      JSON.stringify(details),
    ]);
    return { caseId: c.id, passed, ...scores, ...details };
  }

  history() {
    return this.db.query(
      `SELECT suite_run, count(*)::int AS total, count(*) FILTER (WHERE passed)::int AS passed,
              json_agg(json_build_object('caseId', case_id, 'passed', passed, 'scores', scores, 'details', details) ORDER BY id) AS cases
       FROM eval_results GROUP BY suite_run ORDER BY suite_run DESC LIMIT 10`,
    );
  }
}
