import { BadRequestException, Body, Controller, HttpCode, Injectable, Module, Post } from '@nestjs/common';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { Public } from '../auth/auth.js';

const RequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().max(120).default(''),
  what: z.string().trim().max(2000).default(''),
});

/**
 * Invite requests from the landing page. A repeat request from the same email updates the pending one
 * instead of adding a duplicate; an admin approves requests (approval sends the invite once auth is in).
 */
@Injectable()
export class AccessService {
  constructor(private readonly db: DbService) {}

  async request(body: unknown) {
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Enter a valid email address.');
    const { email, name, what } = parsed.data;
    await this.db.query(
      `INSERT INTO access_requests (email, name, what) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, what = EXCLUDED.what, updated_at = now()
       WHERE access_requests.status = 'pending'`,
      [email, name, what],
    );
    console.log(`[access.module.ts] access request from ${email}`);
  }
}

@Controller('access-requests')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  /** Public: always answers the same way, so it doesn't reveal whether an email is already on the list. */
  @Public()
  @Post()
  @HttpCode(202)
  async create(@Body() body: unknown) {
    await this.access.request(body);
    return { ok: true };
  }
}

@Module({ controllers: [AccessController], providers: [AccessService], exports: [AccessService] })
export class AccessModule {}
