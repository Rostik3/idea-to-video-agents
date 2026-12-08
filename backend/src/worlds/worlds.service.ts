import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param } from '@nestjs/common';
import { DbService } from '../db/db.service.js';

/** The world seeded by `npm run seed` (The Lantern Keepers series bible). */
export const SEED_WORLD = 'lantern-keepers';

export interface World {
  id: string;
  title: string;
  premise: string;
  /** Visual style written into every image and video prompt of this world. */
  style: string;
  source_run: string | null;
  created_at: string;
}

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

  list() {
    return this.db.query<World & { episodes: number }>(
      `SELECT w.*, count(r.id)::int AS episodes FROM worlds w LEFT JOIN runs r ON r.world_id = w.id
       GROUP BY w.id ORDER BY w.created_at DESC`,
    );
  }

  async get(id: string) {
    const world = await this.db.one<World>(`SELECT * FROM worlds WHERE id = $1`, [id]);
    if (!world) throw new NotFoundException(`No story world "${id}"`);
    return world;
  }

  /** Validates a world id coming from an API caller (400 when missing, 404 when unknown). */
  async require(id: unknown) {
    if (typeof id !== 'string' || !id) throw new BadRequestException('Pass the story world id as "world" (GET /worlds lists them)');
    return this.get(id);
  }

  /** Records which world a run belongs to (shown in the runs list; eval runs have no row, so this is a no-op for them). */
  attachRun(runId: string, worldId: string) {
    return this.db.query(`UPDATE runs SET world_id = $2 WHERE id::text = $1`, [runId, worldId]);
  }

  /** Creates a world with a unique slug derived from its title ("Robot Girl", "robot-girl-2", ...). */
  async create(w: { title: string; premise: string; style: string; sourceRun?: string }) {
    const base = slugify(w.title);
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base}-${n}`;
      const row = await this.db.one<World>(
        `INSERT INTO worlds (id, title, premise, style, source_run) VALUES ($1, $2, $3, $4, $5)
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
  list() {
    return this.worlds.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.worlds.get(id);
  }
}

@Module({ providers: [WorldsService], controllers: [WorldsController], exports: [WorldsService] })
export class WorldsModule {}
