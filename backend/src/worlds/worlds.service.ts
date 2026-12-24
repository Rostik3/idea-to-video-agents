import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch } from '@nestjs/common';
import { z } from 'zod';
import { config } from '../config.js';
import { DbService } from '../db/db.service.js';
import { CurrentUser, type User } from '../auth/auth.js';

/** The world seeded by `npm run seed` (The Lantern Keepers series bible). */
export const SEED_WORLD = 'lantern-keepers';

export interface World {
  id: string;
  title: string;
  premise: string;
  /** Visual style written into every image and video prompt of this world. */
  style: string;
  source_run: string | null;
  owner_id: string | null;
  /** NULL = the server default. */
  qc_threshold: string | null;
  qc_max_attempts: number | null;
  soul_check: boolean;
  created_at: string;
}

/** The quality check a world's shots go through. */
export interface QcSettings {
  /** Average score (0-10) a shot needs to pass. */
  threshold: number;
  /** Generations per shot, the first included, before the shot goes to the producer. */
  maxAttempts: number;
  /** Compare each shot with its character's Soul ID portraits. */
  soulCheck: boolean;
}

export const qcDefaults = () => ({ threshold: config.qc.threshold, maxAttempts: config.qc.maxAttempts });

export const qcOf = (w: Pick<World, 'qc_threshold' | 'qc_max_attempts' | 'soul_check'> | null | undefined): QcSettings => ({
  threshold: w?.qc_threshold != null ? Number(w.qc_threshold) : config.qc.threshold,
  maxAttempts: w?.qc_max_attempts ?? config.qc.maxAttempts,
  soulCheck: !!w?.soul_check,
});

const QcSettingsSchema = z.object({
  threshold: z.number().min(1).max(10).multipleOf(0.5).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(4).nullable().optional(),
  soulCheck: z.boolean().optional(),
});

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'story';

/**
 * Story worlds. Each story lives in its own world: the knowledge base, graph, long-term memory and Soul ID
 * characters are all scoped by world id, so a new idea never borrows another story's characters.
 */
@Injectable()
export class WorldsService {
  constructor(private readonly db: DbService) {}

  /** The user's own worlds. */
  async list(ownerId: string) {
    // episodes = finished episodes; last_* = the newest one; worlds with recent activity come first.
    const rows = await this.db.query<World & { episodes: number }>(
      `SELECT w.*, count(r.id) FILTER (WHERE r.status = 'completed')::int AS episodes,
              count(r.id)::int AS runs,
              (SELECT title FROM runs x WHERE x.world_id = w.id AND x.status = 'completed' ORDER BY x.episode DESC NULLS LAST LIMIT 1) AS last_title,
              max(r.updated_at) FILTER (WHERE r.status = 'completed') AS last_episode_at,
              GREATEST(w.created_at, max(r.created_at)) AS active_at
       FROM worlds w LEFT JOIN runs r ON r.world_id = w.id
       WHERE w.owner_id = $1 GROUP BY w.id ORDER BY active_at DESC`,
      [ownerId],
    );
    return rows.map((w) => ({ ...w, qc: qcOf(w) }));
  }

  /** Internal lookup (agents, evals): no ownership check. API callers go through `require`. */
  async get(id: string) {
    const world = await this.db.one<World>(`SELECT * FROM worlds WHERE id = $1`, [id]);
    if (!world) throw new NotFoundException(`No story world "${id}"`);
    return world;
  }

  /**
   * Validates a world id coming from an API caller: 400 when missing, 404 when unknown or someone else's
   * (the same answer, so ids of other people's worlds can't be probed).
   */
  async require(id: unknown, ownerId: string) {
    if (typeof id !== 'string' || !id) throw new BadRequestException('Pass the story world id as "world" (GET /worlds lists them)');
    const world = await this.db.one<World>(`SELECT * FROM worlds WHERE id = $1 AND owner_id = $2`, [id, ownerId]);
    if (!world) throw new NotFoundException(`No story world "${id}"`);
    return world;
  }

  /** Changes a world's quality check; null resets a value to the server default. */
  async updateQc(id: string, ownerId: string, body: unknown) {
    await this.require(id, ownerId);
    const parsed = QcSettingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Bar: 1-10 in steps of 0.5. Tries: 1-4.');
    const q = parsed.data;
    const row = await this.db.one<World>(
      `UPDATE worlds SET
         qc_threshold = CASE WHEN $2 THEN $3::numeric ELSE qc_threshold END,
         qc_max_attempts = CASE WHEN $4 THEN $5::int ELSE qc_max_attempts END,
         soul_check = COALESCE($6, soul_check)
       WHERE id = $1 RETURNING *`,
      [id, q.threshold !== undefined, q.threshold ?? null, q.maxAttempts !== undefined, q.maxAttempts ?? null, q.soulCheck ?? null],
    );
    return { ...row!, qc: qcOf(row) };
  }

  /** Records which world a run belongs to (shown in the runs list; eval runs have no row, so this is a no-op for them). */
  attachRun(runId: string, worldId: string) {
    return this.db.query(`UPDATE runs SET world_id = $2 WHERE id::text = $1`, [runId, worldId]);
  }

  /**
   * Creates a world with a unique slug derived from its title ("Robot Girl", "robot-girl-2", ...).
   * Slugs are unique across all users; the world belongs to whoever started the run that created it.
   */
  async create(w: { title: string; premise: string; style: string; sourceRun?: string }) {
    const base = slugify(w.title);
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base}-${n}`;
      const row = await this.db.one<World>(
        `INSERT INTO worlds (id, title, premise, style, source_run, owner_id)
         VALUES ($1, $2, $3, $4, $5::uuid, (SELECT owner_id FROM runs WHERE id = $5::uuid))
         ON CONFLICT (id) DO NOTHING RETURNING *`,
        [id, w.title, w.premise, w.style, w.sourceRun ?? null],
      );
      if (row) return row;
    }
  }
}

@Controller('worlds')
export class WorldsController {
  constructor(private readonly worlds: WorldsService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.worlds.list(user.id);
  }

  @Get(':id')
  async get(@CurrentUser() user: User, @Param('id') id: string) {
    const world = await this.worlds.require(id, user.id);
    return { ...world, qc: qcOf(world), qcDefaults: qcDefaults() };
  }

  /** Quality check for this world's shots: bar, tries, and the optional Soul ID face check. */
  @Patch(':id/qc')
  updateQc(@CurrentUser() user: User, @Param('id') id: string, @Body() body: unknown) {
    return this.worlds.updateQc(id, user.id, body);
  }
}

@Module({ providers: [WorldsService], controllers: [WorldsController], exports: [WorldsService] })
export class WorldsModule {}
