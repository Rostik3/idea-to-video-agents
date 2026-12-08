import { AsyncLocalStorage } from 'node:async_hooks';

/** Carries the current runId through async calls so LLM usage is attributed to the right run. */
export const runContext = new AsyncLocalStorage<{ runId: string; node: string }>();
