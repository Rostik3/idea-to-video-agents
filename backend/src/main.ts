import './tracing.js';
import 'reflect-metadata';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { logger } from './common/logger.js';
import { shutdownTracing } from './tracing.js';

// rawBody: the Higgsfield webhook signature is computed over the exact bytes received.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
// Only the web app (and localhost while developing) may call the API from a browser.
const devOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
app.enableCors({
  origin: (origin, done) => done(null, !origin || config.corsOrigins.includes(origin) || (process.env.NODE_ENV !== 'production' && devOrigin.test(origin))),
});
const mediaDir = resolve(config.media.dir);
mkdirSync(mediaDir, { recursive: true });
app.useStaticAssets(mediaDir, { prefix: '/media' });
await app.listen(config.port);
logger.info(`imastudio API listening on port ${config.port} (MCP at /mcp, media from ${mediaDir}, web app ${config.auth.appUrl})`);

/**
 * Graceful shutdown on Ctrl+C (SIGINT) and on `node --watch` / Docker stops (SIGTERM): close every module
 * (queue, Redis, Postgres, Neo4j, LangGraph checkpointer), flush traces, then exit. In-flight runs stay
 * 'running' in the DB and resume from their last checkpoint on the next boot.
 */
let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received, shutting down`);
  // Safety net: never hang a restart, whatever a library does.
  setTimeout(() => {
    logger.warn('Shutdown took longer than 10s, forcing exit');
    process.exit(1);
  }, 10_000).unref();
  const closing = app.close();
  // Live run pages keep SSE connections open forever; drop them so the HTTP server can close (browsers reconnect).
  app.getHttpServer().closeAllConnections?.();
  await closing.catch((err: Error) => logger.error(`Error while shutting down: ${err.message}`));
  await shutdownTracing();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
