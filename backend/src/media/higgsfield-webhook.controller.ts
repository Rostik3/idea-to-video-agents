import { BadRequestException, Controller, Headers, HttpCode, Post, Req, UnauthorizedException, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { Public } from '../auth/auth.js';
import { HiggsfieldClient } from './higgsfield.client.js';

const MAX_CLOCK_SKEW_SEC = 5 * 60;
const SEEN_LIMIT = 1000;

/**
 * Standard Webhooks signature check (what Higgsfield uses): HMAC-SHA256 over "{id}.{timestamp}.{raw body}",
 * keyed with the base64 part of the "whsec_..." secret; the header may carry several "v1,<base64>" signatures.
 */
function verifySignature(secret: string, id: string, timestamp: string, signatureHeader: string, rawBody: Buffer) {
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > MAX_CLOCK_SKEW_SEC) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.`).update(rawBody).digest();
  return signatureHeader.split(' ').some((entry) => {
    const [version, sig] = entry.split(',');
    const given = Buffer.from(sig ?? '', 'base64');
    return version === 'v1' && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/**
 * Higgsfield calls this when a request finishes. We never trust the payload itself: the status is re-read
 * from Higgsfield's API and handed to the worker waiting on that request. Polling covers missed calls.
 */
@Public()
@Controller('webhooks')
export class HiggsfieldWebhookController {
  private readonly seen = new Set<string>();

  constructor(private readonly higgsfield: HiggsfieldClient) {}

  @Post('higgsfield')
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('webhook-id') webhookId?: string,
    @Headers('webhook-timestamp') timestamp?: string,
    @Headers('webhook-signature') signature?: string,
  ) {
    if (config.higgsfield.webhookSecret) {
      if (!webhookId || !timestamp || !signature || !req.rawBody || !verifySignature(config.higgsfield.webhookSecret, webhookId, timestamp, signature, req.rawBody)) {
        console.log('[higgsfield-webhook.controller.ts] rejected webhook with a missing or invalid signature');
        throw new UnauthorizedException('Invalid webhook signature');
      }
    }
    // Higgsfield may deliver the same event more than once.
    if (webhookId) {
      if (this.seen.has(webhookId)) return { received: true, duplicate: true };
      this.seen.add(webhookId);
      if (this.seen.size > SEEN_LIMIT) this.seen.delete(this.seen.values().next().value!);
    }

    const requestId = (req.body as { request_id?: string })?.request_id;
    if (!requestId) throw new BadRequestException('Missing request_id');
    let confirmed;
    try {
      confirmed = await this.higgsfield.fetchStatus(requestId);
    } catch (err) {
      // Answer 200 anyway: the waiting worker's own polling will still see the final status.
      console.log(`[higgsfield-webhook.controller.ts] webhook for ${requestId}: could not confirm status (${(err as Error).message})`);
      return { received: true, confirmed: false };
    }
    const delivered = this.higgsfield.notify(confirmed);
    console.log(
      `[higgsfield-webhook.controller.ts] webhook for ${requestId}: ${confirmed.status}` +
        `${config.higgsfield.webhookSecret ? '' : ' (unsigned: set HIGGSFIELD_WEBHOOK_SECRET to verify)'}` +
        `${delivered ? ', worker woken up' : ', no worker waiting (polling will pick it up)'}`,
    );
    return { received: true };
  }
}
