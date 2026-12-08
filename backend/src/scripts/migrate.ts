import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { config } from '../config.js';

const dir = join(process.cwd(), 'migrations');
const client = new pg.Client({ connectionString: config.databaseUrl });
await client.connect();
for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  console.log(`applying ${file}`);
  await client.query(readFileSync(join(dir, file), 'utf8'));
}
await client.end();
console.log('migrations applied');
