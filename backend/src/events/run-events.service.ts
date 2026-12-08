import { Global, Injectable, Module } from '@nestjs/common';
import { Subject } from 'rxjs';
import { DbService } from '../db/db.service.js';
import { logger } from '../common/logger.js';

export interface RunEvent {
  id?: number;
  runId: string;
  node: string;
  type: 'start' | 'done' | 'retry' | 'error' | 'info' | 'interrupt' | 'status';
  message: string;
  payload?: unknown;
  createdAt?: string;
}

/** Persists run events (audit trail) and fans them out live to SSE subscribers. */
@Injectable()
export class RunEventsService {
  readonly live = new Subject<RunEvent>();

  constructor(private readonly db: DbService) {}

  async emit(event: RunEvent) {
    logger.info({ runId: event.runId, node: event.node, type: event.type }, event.message);
    if (event.runId.startsWith('eval-')) return;
    const row = await this.db.one<{ id: number; created_at: string }>(
      `INSERT INTO run_events (run_id, node, type, message, payload) VALUES ($1, $2, $3, $4, $5) RETURNING id::int, created_at`,
      [event.runId, event.node, event.type, event.message, event.payload === undefined ? null : JSON.stringify(event.payload)],
    );
    if (event.type === 'start') {
      await this.db.query(`UPDATE runs SET current_node = $2, updated_at = now() WHERE id = $1`, [event.runId, event.node]);
    }
    this.live.next({ ...event, id: row?.id, createdAt: row?.created_at });
  }

  history(runId: string) {
    return this.db.query<RunEvent>(
      `SELECT id::int, run_id AS "runId", node, type, message, payload, created_at AS "createdAt" FROM run_events WHERE run_id = $1 ORDER BY id`,
      [runId],
    );
  }
}

@Global()
@Module({ providers: [RunEventsService], exports: [RunEventsService] })
export class EventsModule {}
