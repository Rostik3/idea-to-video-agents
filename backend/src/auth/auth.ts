import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config.js';
import { DbService } from '../db/db.service.js';

/** The signed-in person a request acts for. Every world, run, clip and stitch belongs to one user. */
export interface User {
  id: string;
  email: string;
  admin: boolean;
}

const PUBLIC = 'auth:public';
const ADMIN = 'auth:admin';
const API_TOKEN = 'auth:api-token';

/** MCP access tokens (Settings): `ima_` + 32 random bytes; only their SHA-256 is stored. */
export const API_TOKEN_PREFIX = 'ima_';
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Route needs no sign-in (health, the landing's access form, provider webhooks). */
export const Public = () => SetMetadata(PUBLIC, true);
/** Route is for the admin account only. */
export const AdminOnly = () => SetMetadata(ADMIN, true);
/** Route also accepts an MCP access token (only the MCP server does: a leaked token can't drive the rest of the API). */
export const AllowApiToken = () => SetMetadata(API_TOKEN, true);

/** The signed-in user (set by AuthGuard). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): User => ctx.switchToHttp().getRequest().user);

const issuer = `${config.auth.supabaseUrl}/auth/v1`;
// Supabase publishes the project's public signing keys here; jose caches them and refetches on key rotation.
const jwks = config.auth.supabaseUrl ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) : null;

/** Verifies a Supabase access token (asymmetric signing keys, so no shared secret is needed). */
export async function verifyAccessToken(token: string): Promise<User> {
  if (!jwks) throw new UnauthorizedException('Sign-in is not configured (SUPABASE_URL is missing)');
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: 'authenticated' });
    const email = String(payload.email ?? '').toLowerCase();
    return { id: String(payload.sub), email, admin: !!config.auth.adminEmail && email === config.auth.adminEmail };
  } catch {
    throw new UnauthorizedException('Your session has expired. Sign in again.');
  }
}

/**
 * Global guard: every route needs a signed-in user unless marked @Public().
 * The token comes from `Authorization: Bearer ...`, or `?access_token=` for EventSource (which can't set headers).
 * It is a Supabase session token, or on @AllowApiToken() routes an MCP access token from Settings.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DbService,
  ) {}

  private async apiTokenUser(token: string): Promise<User> {
    const row = await this.db.one<{ owner_id: string; owner_email: string }>(
      `UPDATE api_tokens SET last_used_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING owner_id, owner_email`,
      [hashToken(token)],
    );
    if (!row) throw new UnauthorizedException('This access token was revoked or never existed. Create a new one in Settings.');
    const email = row.owner_email.toLowerCase();
    return { id: row.owner_id, email, admin: !!config.auth.adminEmail && email === config.auth.adminEmail };
  }

  async canActivate(ctx: ExecutionContext) {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: User }>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : typeof req.query.access_token === 'string' ? req.query.access_token : '';
    if (!token) throw new UnauthorizedException('Sign in to continue.');
    if (token.startsWith(API_TOKEN_PREFIX)) {
      if (!this.reflector.getAllAndOverride<boolean>(API_TOKEN, targets)) throw new UnauthorizedException('Access tokens work only with the MCP server.');
      req.user = await this.apiTokenUser(token);
    } else {
      req.user = await verifyAccessToken(token);
    }

    if (this.reflector.getAllAndOverride<boolean>(ADMIN, targets) && !req.user.admin) throw new ForbiddenException('Admins only.');
    return true;
  }
}
