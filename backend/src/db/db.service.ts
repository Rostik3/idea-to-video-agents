import { Injectable, OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { config } from '../config.js';

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

  async query<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = []) {
    const result = await this.pool.query<T>(sql, params);
    return result.rows;
  }

  async one<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = []) {
    const rows = await this.query<T>(sql, params);
    return rows[0] as T | undefined;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
