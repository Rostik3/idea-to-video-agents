import { Injectable } from '@nestjs/common';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { config } from '../config.js';
import { NonRetryableError } from './video-provider.js';

type Status = 'queued' | 'in_progress' | 'completed' | 'failed' | 'nsfw' | 'canceled';
export interface HiggsfieldResponse {
  status: Status;
  request_id: string;
  video?: { url: string };
  images?: { url: string }[];
  error?: string | null;
}

/** A Soul ID character reference (POST/GET /v1/custom-references). */
export interface CharacterReference {
  id: string;
  name: string;
  status: 'not_ready' | 'queued' | 'in_progress' | 'completed' | 'failed';
  thumbnail_url?: string | null;
  fail_reason?: string | null;
}

const TERMINAL: Status[] = ['completed', 'failed', 'nsfw', 'canceled'];
export const webhooksEnabled = () => config.higgsfield.publicBaseUrl.startsWith('https://');
/** With webhooks, polling is only a safety net for missed calls; without them it's how we learn about progress. */
const pollIntervalMs = () => (webhooksEnabled() ? 30_000 : 5000);

/**
 * Everything Higgsfield requests have in common, for any model (video or image):
 * submit -> wait (webhook or polling) -> final status. Model-specific inputs are built by the callers.
 */
@Injectable()
export class HiggsfieldClient {
  /** Requests currently being waited on -> wake-up callback, triggered by the webhook controller. */
  private readonly waiters = new Map<string, (res: HiggsfieldResponse) => void>();

  /**
   * Submits a request, or resumes one submitted earlier. The request id is saved to `ticketPath` first,
   * so a retry after a crash or timeout keeps waiting for the same (paid) request instead of starting a new one.
   */
  async submit(endpoint: string, input: Record<string, unknown>, opts: { ticketPath: string; idempotencyKey: string; label: string }) {
    const existing = await readFile(opts.ticketPath, 'utf8').then((t) => JSON.parse(t).requestId as string).catch(() => null);
    if (existing) {
      console.log(`[higgsfield.client.ts] ${opts.label}: resuming existing request ${existing} (no new charge)`);
      return existing;
    }
    // Higgsfield calls this URL when the request finishes (completed, failed or nsfw).
    const webhook = webhooksEnabled() ? `?hf_webhook=${encodeURIComponent(`${config.higgsfield.publicBaseUrl}/webhooks/higgsfield`)}` : '';
    console.log(`[higgsfield.client.ts] ${opts.label}: submitting to ${endpoint}`, input);
    // Same key for the same output file: if the submit is retried after a network error, Higgsfield won't start a second paid job.
    const submitted = await this.call<HiggsfieldResponse>('POST', `/${endpoint}${webhook}`, input, { 'Idempotency-Key': opts.idempotencyKey });
    await writeFile(opts.ticketPath, JSON.stringify({ requestId: submitted.request_id, endpoint, input, submittedAt: new Date().toISOString() }, null, 2));
    console.log(`[higgsfield.client.ts] ${opts.label}: queued as ${submitted.request_id}`);
    return submitted.request_id;
  }

  /**
   * Waits until the request reaches a final status and returns it if completed. Checks the status now (it may have
   * finished while nobody was listening), then sleeps until either the webhook wakes us or the poll interval passes.
   */
  async waitForCompletion(requestId: string, opts: { ticketPath: string; label: string; onChange?: (status: 'queued' | 'in_progress') => void }) {
    const deadline = Date.now() + config.higgsfield.maxWaitMs;
    let lastStatus = '';
    let result: HiggsfieldResponse | null = null;
    while (!result && Date.now() < deadline) {
      try {
        const res = await this.fetchStatus(requestId);
        if (res.status !== lastStatus) {
          console.log(`[higgsfield.client.ts] ${opts.label}: ${res.status}`);
          lastStatus = res.status;
          if (res.status === 'queued' || res.status === 'in_progress') opts.onChange?.(res.status);
        }
        if (TERMINAL.includes(res.status)) result = res;
      } catch (err) {
        if (err instanceof NonRetryableError) throw err;
        console.log(`[higgsfield.client.ts] ${opts.label}: status check failed (${(err as Error).message}), retrying`);
      }
      if (result) break;
      const pushed = await this.nextWebhook(requestId, pollIntervalMs());
      if (pushed && TERMINAL.includes(pushed.status)) {
        console.log(`[higgsfield.client.ts] ${opts.label}: ${pushed.status} (via webhook)`);
        result = pushed;
      }
    }
    // On timeout the ticket stays on disk, so the next attempt continues waiting for the same request.
    if (!result) throw new Error(`Still rendering after ${config.higgsfield.maxWaitMs / 60_000} min (request ${requestId})`);
    if (result.status === 'nsfw') throw new NonRetryableError(`Higgsfield moderation rejected ${opts.label} (not charged)`);
    if (result.status !== 'completed') {
      await rm(opts.ticketPath, { force: true }); // failed/canceled requests are over - the next attempt should submit fresh
      throw new Error(`Higgsfield request ${requestId} ${result.status}: ${result.error ?? 'no output'}`);
    }
    return result;
  }

  /** Called by the webhook controller with a status it has confirmed against the API. */
  notify(res: HiggsfieldResponse): boolean {
    const wake = this.waiters.get(res.request_id);
    wake?.(res);
    return !!wake;
  }

  /** Authoritative status straight from Higgsfield (also used to double-check webhook calls). */
  fetchStatus(requestId: string) {
    return this.call<HiggsfieldResponse>('GET', `/requests/${requestId}/status`);
  }

  /**
   * Price of one request with these inputs (Higgsfield only charges completed requests). Some models answer with
   * an exact `usd`; others (Seedance, Kling) only return a text `pricing_description`, which yields undefined here.
   */
  async estimate(endpoint: string, input: Record<string, unknown>) {
    try {
      const res = await this.call<{ type: string; usd?: string; pricing_description?: string }>('POST', `/estimate/${endpoint}`, input);
      if (res.usd !== undefined) return Number(res.usd);
      console.log(`[higgsfield.client.ts] no exact price for ${endpoint}: ${res.pricing_description ?? res.type}`);
      return undefined;
    } catch (err) {
      console.log(`[higgsfield.client.ts] cost estimate unavailable: ${(err as Error).message}`);
      return undefined;
    }
  }

  /**
   * Starts Soul ID training: a reusable character reference learned from public image URLs.
   * Unlike generations it returns a reference (not a request id) and is polled with characterStatus().
   */
  createCharacter(name: string, imageUrls: string[], modelVersion: 'v1' | 'v2' | 'cinema') {
    console.log(`[higgsfield.client.ts] Soul ID "${name}": training on ${imageUrls.length} image(s) (${modelVersion})`);
    return this.call<CharacterReference>('POST', '/v1/custom-references', {
      name: name.slice(0, 100),
      model_version: modelVersion,
      input_images: imageUrls.map((image_url) => ({ type: 'image_url', image_url })),
    });
  }

  characterStatus(id: string) {
    return this.call<CharacterReference>('GET', `/v1/custom-references/${id}`);
  }

  /** Resolves with a webhook-delivered status, or null when `timeoutMs` passes first. */
  private nextWebhook(requestId: string, timeoutMs: number) {
    return new Promise<HiggsfieldResponse | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(requestId);
        resolve(null);
      }, timeoutMs);
      this.waiters.set(requestId, (res) => {
        clearTimeout(timer);
        this.waiters.delete(requestId);
        resolve(res);
      });
    });
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
    if (!config.higgsfield.credentials.includes(':')) {
      throw new NonRetryableError('HIGGSFIELD_API_KEY missing or not in KEY_ID:KEY_SECRET format');
    }
    const res = await fetch(`${config.higgsfield.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Key ${config.higgsfield.credentials}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      if (text.includes('not_enough_credits')) {
        // The API bills a separate pay-as-you-go balance, not the higgsfield.ai app subscription.
        throw new NonRetryableError(
          'Higgsfield API balance is too low for this request. The API uses its own balance (top up at https://console.higgsfield.ai), ' +
            'separate from higgsfield.ai app subscription credits. Then press "Resume from checkpoint" on the run.',
        );
      }
      const message = `Higgsfield ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`;
      // 4xx (bad input, auth, no credits) won't fix itself; 429/5xx may.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new NonRetryableError(message);
      throw new Error(message);
    }
    return JSON.parse(text) as T;
  }
}
