import { BadRequestException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { Command } from '@langchain/langgraph';
import { DbService } from '../db/db.service.js';
import { AgentsService } from '../agents/agents.service.js';
import { RunEventsService } from '../events/run-events.service.js';
import { initialState } from '../agents/state.js';
import { NODE_ORDER } from '../agents/graph.js';
import { HumanDecisionSchema, type HumanDecision } from '../agents/schemas.js';
import { FrameDecisionSchema } from '../agents/nodes/frame-review.js';
import { logger } from '../common/logger.js';
import { config } from '../config.js';
import { defaultVideoSettings, unsupportedSettings, videoModel, type VideoSettings } from '../media/video-models.js';
import { WorldsService } from '../worlds/worlds.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rejects (HTTP 400) a model/shape/length combination the video model can't produce. */
function assertVideoSettings(video: VideoSettings) {
  if (config.media.provider === 'mock') return;
  let problem: string | null;
  try {
    const spec = videoModel(video.model);
    const unsupported = unsupportedSettings(spec, video);
    problem = unsupported.length ? `${spec.label} does not support ${unsupported.join('; ')}` : null;
  } catch (err) {
    problem = (err as Error).message; // unknown model id
  }
  if (problem) throw new BadRequestException(problem);
}

@Injectable()
export class RunsService implements OnApplicationBootstrap {
  constructor(
    private readonly db: DbService,
    private readonly agents: AgentsService,
    private readonly events: RunEventsService,
    private readonly worlds: WorldsService,
  ) {}

  /** Self-recovery after a crash/deploy: runs that were mid-flight resume from their last checkpoint. */
  async onApplicationBootstrap() {
    const stuck = await this.db.query<{ id: string }>(`SELECT id FROM runs WHERE status = 'running'`);
    for (const { id } of stuck) {
      logger.info({ runId: id }, 'resuming interrupted run from checkpoint');
      void this.execute(id, null);
    }
  }

  /**
   * Starts a run. Without `worldId` the idea is a new story: the world builder creates its own world.
   * With `worldId` the episode continues that world (its characters, canon and memory).
   */
  async start(ownerId: string, idea: string, worldId?: string | null) {
    if (typeof idea !== 'string' || !idea.trim()) throw new BadRequestException('Describe the episode idea');
    // Fail before any LLM spend if the configured model can't produce the configured shape.
    const video = defaultVideoSettings();
    assertVideoSettings(video);
    const world = worldId ? await this.worlds.require(worldId, ownerId) : null;
    const run = await this.db.one<{ id: string }>(`INSERT INTO runs (idea, world_id, owner_id) VALUES ($1, $2, $3) RETURNING id`, [
      idea,
      world?.id ?? null,
      ownerId,
    ]);
    const storyWorld = world && { id: world.id, title: world.title, premise: world.premise, style: world.style };
    void this.execute(run!.id, initialState(run!.id, idea, video, storyWorld));
    return { id: run!.id, world: world?.id ?? null };
  }

  /** Resumes a paused run. The body depends on which gate it's paused at: script review or first-frame review. */
  async decide(ownerId: string, runId: string, body: unknown) {
    const run = await this.owned(runId, ownerId);
    if (run.status !== 'awaiting_approval') throw new NotFoundException('Run is not awaiting approval');
    const gate = (await this.agents.graph.getState({ configurable: { thread_id: runId } })).next[0];

    if (gate === 'frame_review') {
      void this.execute(runId, new Command({ resume: FrameDecisionSchema.parse(body) }));
      return { ok: true };
    }
    const decision: HumanDecision = HumanDecisionSchema.parse(body);
    if (decision.videoSettings) assertVideoSettings(decision.videoSettings);
    await this.db.query(`UPDATE runs SET approved_unchanged = $2 WHERE id = $1`, [
      runId,
      decision.approved && !decision.editedScript && !decision.feedback,
    ]);
    void this.execute(runId, new Command({ resume: decision }));
    return { ok: true };
  }

  /** Manual retry of a failed run: continues from the last successful node's checkpoint. */
  async retry(ownerId: string, runId: string) {
    await this.owned(runId, ownerId);
    void this.execute(runId, null);
    return { ok: true };
  }

  private async execute(runId: string, input: Parameters<AgentsService['graph']['invoke']>[0]) {
    const cfg = { configurable: { thread_id: runId }, recursionLimit: 60 };
    await this.setStatus(runId, 'running');
    try {
      await this.agents.graph.invoke(input, cfg);
      const snapshot = await this.agents.graph.getState(cfg);
      if (snapshot.next.length > 0) {
        const pending = snapshot.tasks.flatMap((t) => t.interrupts.map((i) => i.value));
        await this.setStatus(runId, 'awaiting_approval');
        const gate = snapshot.next[0];
        const message = gate === 'frame_review' ? 'Waiting for producer to approve first frames' : 'Waiting for producer approval';
        await this.events.emit({ runId, node: gate, type: 'interrupt', message, payload: pending[0] });
        return;
      }
      const values = snapshot.values;
      if (values.rejected) {
        await this.setStatus(runId, 'rejected', { error: values.rejected });
      } else {
        await this.setStatus(runId, 'completed', { final_video: values.finalVideo });
      }
      await this.events.emit({ runId, node: 'run', type: 'status', message: values.rejected ? 'Run rejected by guardrail' : 'Episode complete' });
    } catch (err) {
      await this.setStatus(runId, 'failed', { error: (err as Error).message });
      await this.events.emit({ runId, node: 'run', type: 'status', message: `Run failed: ${(err as Error).message}` });
    }
  }

  private setStatus(runId: string, status: string, extra: { error?: string | null; final_video?: string | null } = {}) {
    return this.db.query(
      `UPDATE runs SET status = $2, error = COALESCE($3, CASE WHEN $2 = 'running' THEN NULL ELSE error END),
         final_video = COALESCE($4, final_video), updated_at = now() WHERE id = $1`,
      [runId, status, extra.error ?? null, extra.final_video ?? null],
    );
  }

  list(ownerId: string) {
    return this.db.query(
      `SELECT r.id, r.idea, r.intent, r.status, r.current_node, r.final_video, r.cost_usd::float, r.tokens_in, r.tokens_out, r.created_at,
              r.world_id, w.title AS world_title
       FROM runs r LEFT JOIN worlds w ON w.id = r.world_id WHERE r.owner_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
      [ownerId],
    );
  }

  /** A run of this user; someone else's run is a 404, the same as a missing one. */
  async owned(runId: string, ownerId: string) {
    if (!UUID.test(runId)) throw new NotFoundException();
    const run = await this.db.one(`SELECT *, cost_usd::float AS cost_usd FROM runs WHERE id = $1 AND owner_id = $2`, [runId, ownerId]);
    if (!run) throw new NotFoundException();
    return run;
  }

  async detail(ownerId: string, runId: string) {
    const run = await this.owned(runId, ownerId);
    const snapshot = await this.agents.graph.getState({ configurable: { thread_id: runId } });
    const v = snapshot.values ?? {};
    return {
      run,
      nodes: NODE_ORDER,
      next: snapshot.next,
      state: {
        world: v.world,
        intent: v.intent,
        plan: v.plan,
        script: v.script,
        continuityIssues: v.continuityIssues,
        rewrites: v.rewrites,
        characterSheet: v.characterSheet,
        voiceSheet: v.voiceSheet,
        shots: v.shots,
        finalVideo: v.finalVideo,
        autoApproved: v.autoApproved,
        videoSettings: v.videoSettings,
        writersRoom: v.writersRoom,
        memories: v.memories,
      },
      events: await this.events.history(runId),
    };
  }
}
