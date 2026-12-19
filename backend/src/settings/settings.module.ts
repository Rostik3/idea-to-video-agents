import { BadRequestException, Body, Controller, Delete, Get, Global, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { API_TOKEN_PREFIX, CurrentUser, hashToken, type User } from '../auth/auth.js';

const SettingsSchema = z.object({ autoApprove: z.boolean() });
const TokenSchema = z.object({ name: z.string().trim().min(1, 'Name the token, e.g. "Claude Desktop"').max(60) });
/** Enough for anyone's set of MCP clients; keeps a runaway script from piling up tokens. */
const MAX_TOKENS = 20;

/** Per-user settings and MCP access tokens (the Settings page). */
@Injectable()
export class SettingsService {
  constructor(private readonly db: DbService) {}

  async get(ownerId: string) {
    const row = await this.db.one<{ auto_approve: boolean }>(`SELECT auto_approve FROM user_settings WHERE owner_id = $1`, [ownerId]);
    return { autoApprove: row?.auto_approve ?? true };
  }

  async save(ownerId: string, body: unknown) {
    const { autoApprove } = SettingsSchema.parse(body);
    await this.db.query(
      `INSERT INTO user_settings (owner_id, auto_approve) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET auto_approve = EXCLUDED.auto_approve, updated_at = now()`,
      [ownerId, autoApprove],
    );
    return this.get(ownerId);
  }

  listTokens(ownerId: string) {
    return this.db.query(
      `SELECT id, name, last4, created_at, last_used_at FROM api_tokens WHERE owner_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC`,
      [ownerId],
    );
  }

  /** The token is returned once, here; only its hash is kept. */
  async createToken(user: User, body: unknown) {
    const parsed = TokenSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0].message);
    const active = await this.db.one<{ n: number }>(`SELECT count(*)::int AS n FROM api_tokens WHERE owner_id = $1 AND revoked_at IS NULL`, [user.id]);
    if (active!.n >= MAX_TOKENS) throw new BadRequestException(`You have ${MAX_TOKENS} tokens. Revoke one you no longer use first.`);
    const token = API_TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const row = await this.db.one(
      `INSERT INTO api_tokens (owner_id, owner_email, name, token_hash, last4) VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, last4, created_at, last_used_at`,
      [user.id, user.email, parsed.data.name, hashToken(token), token.slice(-4)],
    );
    return { ...row, token };
  }

  async revokeToken(ownerId: string, id: string) {
    const rows = await this.db.query(`UPDATE api_tokens SET revoked_at = now() WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL RETURNING 1`, [id, ownerId]);
    if (!rows.length) throw new NotFoundException();
    return { ok: true };
  }
}

@Controller()
class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings')
  get(@CurrentUser() user: User) {
    return this.settings.get(user.id);
  }

  @Put('settings')
  save(@CurrentUser() user: User, @Body() body: unknown) {
    return this.settings.save(user.id, body);
  }

  @Get('tokens')
  tokens(@CurrentUser() user: User) {
    return this.settings.listTokens(user.id);
  }

  @Post('tokens')
  create(@CurrentUser() user: User, @Body() body: unknown) {
    return this.settings.createToken(user, body);
  }

  @Delete('tokens/:id')
  revoke(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.settings.revokeToken(user.id, id);
  }
}

@Global()
@Module({ providers: [SettingsService], controllers: [SettingsController], exports: [SettingsService] })
export class SettingsModule {}
