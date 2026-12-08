import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { runContext } from '../common/run-context.js';
import { logger } from '../common/logger.js';
import { withSpan } from '../tracing.js';
import { costOf, modelChain, type ModelRole } from './model-registry.js';

type Effort = 'low' | 'medium' | 'high';

export interface AgentTool<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (input: z.infer<S>) => Promise<unknown>;
}

/** Keeps the run() input typed from the schema while storing tools in one array. */
export const defineTool = <S extends z.ZodType>(tool: AgentTool<S>) => tool as unknown as AgentTool;

interface CallOptions {
  role?: ModelRole;
  system: string;
  effort?: Effort;
  maxTokens?: number;
}

class RefusalError extends Error {}

const isRetryable = (err: unknown) =>
  err instanceof RefusalError ||
  err instanceof Anthropic.RateLimitError ||
  err instanceof Anthropic.InternalServerError ||
  err instanceof Anthropic.APIConnectionError ||
  (err instanceof Anthropic.APIError && (err.status ?? 0) >= 500);

@Injectable()
export class LlmService {
  private readonly client = new Anthropic();

  constructor(private readonly db: DbService) {}

  /**
   * Structured output: the response is constrained to the zod schema by the API
   * and validated again on our side. Falls back along the model chain.
   */
  async structured<S extends z.ZodType>(
    opts: CallOptions & { content: string | Anthropic.ContentBlockParam[]; schema: S; name: string },
  ): Promise<z.infer<S>> {
    return this.withFallback(opts.role ?? 'primary', `llm.structured.${opts.name}`, async (model) => {
      const response = await this.client.messages.parse({
        model: model.id,
        max_tokens: opts.maxTokens ?? 16000,
        system: opts.system,
        output_config: { format: zodOutputFormat(opts.schema), effort: opts.effort ?? 'medium' },
        messages: [{ role: 'user', content: opts.content }],
      });
      await this.track(model, response.usage);
      if (response.stop_reason === 'refusal') throw new RefusalError(`${model.id} refused`);
      // Output guardrail: re-validate (refinements are not enforced by constrained decoding).
      const parsed = opts.schema.safeParse(response.parsed_output);
      if (!parsed.success) throw new Error(`Schema validation failed: ${parsed.error.message}`);
      return parsed.data;
    });
  }

  /**
   * Manual agentic tool loop. Tool inputs are validated with zod before execution;
   * failures go back to the model as is_error results so it can self-correct.
   */
  async toolLoop(
    opts: CallOptions & {
      prompt: string;
      tools: AgentTool[];
      maxIterations?: number;
      /** One tool call per turn - for supervisors whose tools depend on each other's results. */
      sequential?: boolean;
      /** End the loop as soon as this tool succeeds (e.g. a supervisor's submit tool). */
      stopAfterTool?: string;
    },
  ) {
    const tools: Anthropic.Tool[] = opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: z.toJSONSchema(t.schema) as Anthropic.Tool.InputSchema,
    }));
    const byName = new Map(opts.tools.map((t) => [t.name, t]));
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.prompt }];
    const calls: { tool: string; input: unknown }[] = [];

    for (let i = 0; i < (opts.maxIterations ?? 6); i++) {
      const response = await this.withFallback(opts.role ?? 'primary', 'llm.tool_loop', async (model) => {
        const res = await this.client.messages.create({
          model: model.id,
          max_tokens: opts.maxTokens ?? 16000,
          system: opts.system,
          output_config: { effort: opts.effort ?? 'medium' },
          tools,
          tool_choice: { type: 'auto', disable_parallel_tool_use: opts.sequential ?? false },
          messages,
        });
        await this.track(model, res.usage);
        if (res.stop_reason === 'refusal') throw new RefusalError(`${model.id} refused`);
        return res;
      });

      messages.push({ role: 'assistant', content: response.content });
      const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason !== 'tool_use' || toolUses.length === 0) {
        const text = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n');
        return { text, calls };
      }

      // Parallel tool calls: execute concurrently, return all results in one user message.
      const results = await Promise.all(
        toolUses.map(async (use): Promise<Anthropic.ToolResultBlockParam> => {
          calls.push({ tool: use.name, input: use.input });
          const tool = byName.get(use.name);
          const input = tool?.schema.safeParse(use.input);
          if (!tool || !input?.success) {
            return { type: 'tool_result', tool_use_id: use.id, is_error: true, content: `Invalid tool call: ${input?.error?.message ?? 'unknown tool'}` };
          }
          try {
            const out = await withSpan(`tool.${use.name}`, {}, () => tool.run(input.data));
            return { type: 'tool_result', tool_use_id: use.id, content: JSON.stringify(out) };
          } catch (err) {
            return { type: 'tool_result', tool_use_id: use.id, is_error: true, content: (err as Error).message };
          }
        }),
      );
      messages.push({ role: 'user', content: results });
      if (opts.stopAfterTool && toolUses.some((u, idx) => u.name === opts.stopAfterTool && !results[idx].is_error)) {
        return { text: '', calls };
      }
    }
    throw new Error('Tool loop exceeded max iterations');
  }

  private async withFallback<T>(role: ModelRole, spanName: string, fn: (model: ReturnType<typeof modelChain>[number]) => Promise<T>) {
    const chain = modelChain(role);
    let lastError: unknown;
    for (const model of chain) {
      try {
        return await withSpan(spanName, { 'gen_ai.request.model': model.id }, () => fn(model));
      } catch (err) {
        lastError = err;
        if (!isRetryable(err)) throw err;
        logger.warn({ model: model.id, err: (err as Error).message }, 'model failed, falling back');
      }
    }
    throw lastError;
  }

  private async track(model: ReturnType<typeof modelChain>[number], usage: Anthropic.Usage) {
    const ctx = runContext.getStore();
    if (!ctx) return;
    const cost = costOf(model, usage.input_tokens, usage.output_tokens);
    await this.db.query(
      `UPDATE runs SET tokens_in = tokens_in + $2, tokens_out = tokens_out + $3, cost_usd = cost_usd + $4, updated_at = now() WHERE id = $1`,
      [ctx.runId, usage.input_tokens, usage.output_tokens, cost],
    );
  }
}
