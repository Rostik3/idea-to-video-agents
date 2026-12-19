import { BadRequestException, ConflictException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { Command } from '@langchain/langgraph';
import { DbService } from '../db/db.service.js';
import { AgentsService } from '../agents/agents.service.js';
import { RunEventsService } from '../events/run-events.service.js';
import { initialState } from '../agents/state.js';
import { NODE_ORDER } from '../agents/graph.js';
import { HumanDecisionSchema, type HumanDecision } from '../agents/schemas.js';
import { FrameDecisionSchema } from '../agents/nodes/frame-review.js';
import { ShotDecisionSchema } from '../agents/nodes/shot-review.js';
import { logger } from '../common/logger.js';
import { config } from '../config.js';
import { defaultVideoSettings, unsupportedSettings, videoModel, type VideoSettings } from '../media/video-models.js';
import { qcOf, WorldsService } from '../worlds/worlds.service.js';
import { MediaQueueService } from '../media/media-queue.service.js';

/** A malformed decision is the caller's mistake (400), not a server error. */
function parseBody<T>(schema: { safeParse: (b: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new BadRequestException(`Invalid decision: ${issue.path.join('.') || 'body'} ${issue.message}`);
  }
  return parsed.data;
}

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
    private readonly media: MediaQueueService,
  ) {}

  /** Runs executing in this process, so Cancel and Pause and review can stop them. */
  private executing = new Map<string, { abort: AbortController; done: Promise<void> }>();

  /** Self-recovery after a crash/deploy: runs that were mid-flight resume from their last checkpoint. */
  async onApplicationBootstrap() {
    void this.backfillTitles();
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
    const run = await this.db.one<{ id: string }>(
      `INSERT INTO runs (idea, world_id, owner_id, run_no)
       VALUES ($1, $2, $3, (SELECT COALESCE(MAX(run_no), 0) + 1 FROM runs WHERE owner_id = $3)) RETURNING id`,
      [idea, world?.id ?? null, ownerId],
    );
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
      void this.execute(runId, new Command({ resume: parseBody(FrameDecisionSchema, body) }));
      return { ok: true };
    }
    if (gate === 'shot_review') {
      void this.execute(runId, new Command({ resume: parseBody(ShotDecisionSchema, body) }));
      return { ok: true };
    }
    const decision: HumanDecision = parseBody(HumanDecisionSchema, body);
    if (decision.videoSettings) assertVideoSettings(decision.videoSettings);
    await this.db.query(`UPDATE runs SET approved_unchanged = $2 WHERE id = $1`, [
      runId,
      decision.approved && !decision.editedScript && !decision.feedback,
    ]);
    void this.execute(runId, new Command({ resume: decision }));
    return { ok: true };
  }

  /** Resumes a failed or cancelled run from the last successful node's checkpoint. */
  async retry(ownerId: string, runId: string) {
    const run = await this.owned(runId, ownerId);
    if (!['failed', 'cancelled'].includes(run.status)) throw new ConflictException('Only a failed or cancelled run can be resumed.');
    if (this.executing.has(runId)) throw new ConflictException('This run is still stopping. Try again in a moment.');
    void this.execute(runId, null);
    return { ok: true };
  }

  /**
   * Stops a run that is working or waiting for review. Video shots still waiting in the queue are dropped
   * (nothing is paid for them); a shot already rendering at the provider finishes there, since it's paid when it starts.
   * Saved work stays: Resume continues from the last checkpoint.
   */
  async cancel(ownerId: string, runId: string) {
    const run = await this.owned(runId, ownerId);
    if (!['running', 'awaiting_approval'].includes(run.status)) throw new ConflictException('Only a running run or one waiting for review can be cancelled.');
    await this.setStatus(runId, 'cancelled');
    const dropped = await this.media.cancelRun(runId);
    await this.stop(runId);
    await this.events.emit({
      runId,
      node: 'run',
      type: 'status',
      message: `Run cancelled${dropped ? ` (${dropped} queued shot${dropped === 1 ? '' : 's'} dropped)` : ''}`,
    });
    return { ok: true };
  }

  /** Aborts this run's execution (if any) and waits until it has wound down. */
  private async stop(runId: string) {
    const current = this.executing.get(runId);
    if (!current) return;
    current.abort.abort();
    await current.done;
  }

  /**
   * "Pause and review": Insights approved this run's script, and the producer wants to see it after all.
   * Possible until video starts (frames are cheap, video isn't). The run goes back to the script gate and
   * waits there; the frames drawn so far are discarded and drawn again from the approved script.
   */
  async reviewScript(ownerId: string, runId: string) {
    const run = await this.owned(runId, ownerId);
    if (!['running', 'awaiting_approval'].includes(run.status)) throw new ConflictException('This run has already finished.');
    if (!(await this.canReviewScript(runId))) throw new ConflictException('Video has already started, so the script can no longer be reviewed.');
    const gate = await this.scriptGateCheckpoint(runId);
    if (!gate) throw new ConflictException("This run's script can't be reopened.");

    await this.db.query(`UPDATE runs SET review_script = true WHERE id = $1`, [runId]);
    await this.stop(runId);
    await this.events.emit({ runId, node: 'human_review', type: 'info', message: 'Paused: the producer is reviewing the script' });
    // Replaying from the checkpoint just before the gate re-runs it; with review_script set it waits for the producer.
    void this.execute(runId, null, gate);
    return { ok: true };
  }

  /** True while an auto-approved script can still be reopened: Insights approved it and no video work has begun. */
  private async canReviewScript(runId: string) {
    const snapshot = await this.agents.graph.getState({ configurable: { thread_id: runId } });
    if (!snapshot.values?.autoApproved) return false;
    const video = await this.db.one(`SELECT 1 FROM run_events WHERE run_id = $1 AND node IN ('video', 'qc', 'library') LIMIT 1`, [runId]);
    return !video;
  }

  /** The newest checkpoint whose next step is the script gate. */
  private async scriptGateCheckpoint(runId: string) {
    for await (const snapshot of this.agents.graph.getStateHistory({ configurable: { thread_id: runId } })) {
      if (snapshot.next.includes('human_review')) return snapshot.config.configurable?.checkpoint_id as string | undefined;
    }
    return undefined;
  }

  private async execute(runId: string, input: Parameters<AgentsService['graph']['invoke']>[0], fromCheckpoint?: string) {
    const abort = new AbortController();
    let finish!: () => void;
    this.executing.set(runId, { abort, done: new Promise<void>((r) => (finish = r)) });
    const cfg = { configurable: { thread_id: runId }, recursionLimit: 60, signal: abort.signal };
    const startCfg = fromCheckpoint ? { ...cfg, configurable: { ...cfg.configurable, checkpoint_id: fromCheckpoint } } : cfg;
    try {
      await this.run(runId, input, cfg, startCfg, abort.signal);
    } finally {
      this.executing.delete(runId);
      finish();
    }
  }

  private async run(
    runId: string,
    input: Parameters<AgentsService['graph']['invoke']>[0],
    cfg: { configurable: { thread_id: string }; recursionLimit: number; signal: AbortSignal },
    startCfg: typeof cfg,
    signal: AbortSignal,
  ) {
    await this.setStatus(runId, 'running');
    try {
      await this.agents.graph.invoke(input, startCfg);
      if (signal.aborted) return;
      const snapshot = await this.agents.graph.getState(cfg);
      await this.saveTitle(runId, snapshot.values?.script?.title);
      if (snapshot.next.length > 0) {
        const pending = snapshot.tasks.flatMap((t) => t.interrupts.map((i) => i.value));
        await this.setStatus(runId, 'awaiting_approval');
        const gate = snapshot.next[0];
        const message =
          gate === 'frame_review'
            ? 'Waiting for producer to approve first frames'
            : gate === 'shot_review'
              ? 'Waiting for producer to review shots QC could not pass'
              : 'Waiting for producer approval';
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
      // Stopped on purpose (Cancel, or Pause and review restarting it): whoever stopped it set the status.
      if (signal.aborted) return;
      await this.setStatus(runId, 'failed', { error: (err as Error).message });
      await this.events.emit({ runId, node: 'run', type: 'status', message: `Run failed: ${(err as Error).message}` });
    }
  }

  /** A completed run becomes the next episode of its world; numbering at completion leaves no gaps for abandoned runs. */
  private setStatus(runId: string, status: string, extra: { error?: string | null; final_video?: string | null } = {}) {
    return this.db.query(
      `UPDATE runs SET status = $2, error = COALESCE($3, CASE WHEN $2 = 'running' THEN NULL ELSE error END),
         final_video = COALESCE($4, final_video), updated_at = now(),
         episode = CASE WHEN $2 = 'completed' AND episode IS NULL AND world_id IS NOT NULL
           THEN (SELECT COALESCE(MAX(x.episode), 0) + 1 FROM runs x WHERE x.world_id = runs.world_id) ELSE episode END
       WHERE id = $1`,
      [runId, status, extra.error ?? null, extra.final_video ?? null],
    );
  }

  private async saveTitle(runId: string, title: unknown) {
    if (typeof title === 'string' && title.trim()) await this.db.query(`UPDATE runs SET title = $2 WHERE id = $1 AND title IS DISTINCT FROM $2`, [runId, title.trim()]);
  }

  /** Runs from before titles were stored: read the script title from their checkpoint once. */
  private async backfillTitles() {
    const rows = await this.db.query<{ id: string }>(`SELECT id FROM runs WHERE title IS NULL AND status NOT IN ('rejected') ORDER BY created_at DESC LIMIT 500`);
    for (const { id } of rows) {
      const snapshot = await this.agents.graph.getState({ configurable: { thread_id: id } }).catch(() => null);
      await this.saveTitle(id, snapshot?.values?.script?.title);
    }
  }

  /**
   * The user's runs, newest first. `episode` is the stored number for a finished episode, otherwise the number it
   * will get if it finishes next (two runs of a world in flight at once show the same upcoming number).
   */
  list(ownerId: string, opts: { world?: string; limit?: number } = {}) {
    const limit = Math.min(Math.max(Math.trunc(Number(opts.limit) || 50), 1), 500);
    return this.db.query(
      `SELECT r.id, r.idea, r.intent, r.status, r.current_node, r.final_video, r.cost_usd::float, r.tokens_in, r.tokens_out, r.created_at,
              r.updated_at, r.world_id, w.title AS world_title, r.run_no, r.title,
              COALESCE(r.episode, CASE WHEN r.world_id IS NOT NULL
                THEN (SELECT COALESCE(MAX(x.episode), 0) + 1 FROM runs x WHERE x.world_id = r.world_id) END) AS episode,
              r.episode IS NOT NULL AS episode_final
       FROM runs r LEFT JOIN worlds w ON w.id = r.world_id
       WHERE r.owner_id = $1 AND ($2::text IS NULL OR r.world_id = $2)
       ORDER BY r.created_at DESC LIMIT $3`,
      [ownerId, opts.world || null, limit],
    );
  }

  /** A run of this user; someone else's run is a 404, the same as a missing one. */
  async owned(runId: string, ownerId: string) {
    if (!UUID.test(runId)) throw new NotFoundException();
    const run = await this.db.one(
      `SELECT r.*, r.cost_usd::float AS cost_usd, r.episode IS NOT NULL AS episode_final,
              COALESCE(r.episode, CASE WHEN r.world_id IS NOT NULL
                THEN (SELECT COALESCE(MAX(x.episode), 0) + 1 FROM runs x WHERE x.world_id = r.world_id) END) AS episode
       FROM runs r WHERE r.id = $1 AND r.owner_id = $2`,
      [runId, ownerId],
    );
    if (!run) throw new NotFoundException();
    return run;
  }

  async detail(ownerId: string, runId: string) {
    const run = await this.owned(runId, ownerId);
    const snapshot = await this.agents.graph.getState({ configurable: { thread_id: runId } });
    const v = snapshot.values ?? {};
    return {
      run,
      canReviewScript: ['running', 'awaiting_approval'].includes(run.status) && (await this.canReviewScript(runId)),
      /** The quality check this run's shots go through (its world's settings). */
      qc: qcOf(v.world?.id ? await this.worlds.get(v.world.id).catch(() => null) : null),
      nodes: NODE_ORDER,
      next: snapshot.next,
      state: {
        world: v.world,
        intent: v.intent,
        plan: v.plan,
        script: v.script,
        continuityIssues: v.continuityIssues,
        canonNotes: v.canonNotes ?? [],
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
