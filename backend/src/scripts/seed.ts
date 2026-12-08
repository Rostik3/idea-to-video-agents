import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { shutdownTracing } from '../tracing.js';
import { SEED_WORLD } from '../worlds/worlds.service.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
const kb = app.get(KnowledgeService);
// Re-creates only the seeded series' world; stories created from ideas are left alone.
await kb.reset(SEED_WORLD);
const docs = [
  { file: 'series-bible.md', title: 'Series Bible', department: 'story' },
  { file: 'character-design.md', title: 'Character Design Sheet', department: 'art' },
];
for (const doc of docs) {
  const result = await kb.ingest(SEED_WORLD, doc.title, readFileSync(join(process.cwd(), 'seed', doc.file), 'utf8'), doc.department);
  console.log(`\n${doc.title}: ${result.chunks} chunks, ${result.relations} relations`);
  for (const r of result.resolutions) console.log(`  ${r.name.padEnd(24)} -> ${r.canonicalName.padEnd(20)} (${r.method})`);
}
await app.close();
await shutdownTracing();
process.exit(0); // BullMQ/Neo4j sockets can keep the event loop alive after close()
