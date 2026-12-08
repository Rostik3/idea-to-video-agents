import { config } from '../config.js';

export type ModelRole = 'primary' | 'fast';

interface ModelSpec {
  id: string;
  inputPerMTok: number;
  outputPerMTok: number;
}

// Prices in USD per million tokens. A new model is integrated by adding a row here
// and pointing an env var at it - no code changes in the agents.
const PRICES: Record<string, Omit<ModelSpec, 'id'>> = {
  'claude-opus-5-5': { inputPerMTok: 4, outputPerMTok: 20 },
  'claude-sonnet-5-5': { inputPerMTok: 2, outputPerMTok: 10 },
  'claude-haiku-5-5': { inputPerMTok: 0.1, outputPerMTok: 0.5 },
};

const spec = (id: string): ModelSpec => ({ id, ...(PRICES[id] ?? { inputPerMTok: 0, outputPerMTok: 0 }) });

/** Ordered fallback chain per role: try the first model, fall back on outage/refusal. */
export const modelChain = (role: ModelRole): ModelSpec[] =>
  role === 'primary'
    ? [spec(config.models.primary), spec(config.models.fallback)]
    : [spec(config.models.fast), spec(config.models.fallback)];

export const costOf = (model: ModelSpec, inputTokens: number, outputTokens: number) =>
  (inputTokens * model.inputPerMTok + outputTokens * model.outputPerMTok) / 1_000_000;
