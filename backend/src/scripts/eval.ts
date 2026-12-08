import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { EvalsService } from '../evals/evals.service.js';
import { shutdownTracing } from '../tracing.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
const report = await app.get(EvalsService).runSuite();
console.table(
  report.results.map((r) => ({
    case: r.caseId,
    passed: r.passed,
    judge: r.judgeAvg?.toFixed(2) ?? '-',
    checks: Object.entries(r.checks).map(([k, v]) => `${v ? '✓' : '✗'}${k}`).join(' '),
    ms: r.latencyMs,
  })),
);
console.log(`${report.passed}/${report.total} passed`);
await app.close();
await shutdownTracing();
process.exit(report.passed === report.total ? 0 : 1);
