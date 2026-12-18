import { Controller, Get, Injectable, Module, NotFoundException, OnApplicationBootstrap, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config.js';
import { DbService } from '../db/db.service.js';
import { AdminOnly, AuthGuard, CurrentUser, type User } from './auth.js';

/** Tables whose rows carry an owner; rows made before accounts existed (NULL owner) go to the admin. */
const OWNED_TABLES = ['worlds', 'runs', 'clips', 'joins'];

/**
 * Accounts are Supabase Auth users. Sign-up is closed: people ask for access on the landing page and the
 * admin approves them, which sends a Supabase invite. On boot the admin account is created if it doesn't
 * exist yet and given everything that has no owner.
 */
@Injectable()
export class AccountsService implements OnApplicationBootstrap {
  private supabase: SupabaseClient | null = config.auth.supabaseUrl && config.auth.secretKey
    ? createClient(config.auth.supabaseUrl, config.auth.secretKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;

  constructor(private readonly db: DbService) {}

  async onApplicationBootstrap() {
    if (!this.supabase || !config.auth.adminEmail) {
      console.warn('[auth.module.ts] SUPABASE_URL, SUPABASE_SECRET_KEY or ADMIN_EMAIL is not set: no admin account, sign-in will fail');
      return;
    }
    try {
      const adminId = await this.ensureUser(config.auth.adminEmail);
      for (const table of OWNED_TABLES) {
        const rows = await this.db.query(`UPDATE ${table} SET owner_id = $1 WHERE owner_id IS NULL RETURNING 1`, [adminId]);
        if (rows.length) console.log(`[auth.module.ts] gave ${rows.length} unowned ${table} row(s) to the admin`);
      }
    } catch (err) {
      console.error(`[auth.module.ts] admin account setup failed: ${(err as Error).message}`);
    }
  }

  /** The Supabase user id for an email, creating a confirmed user when there's none. */
  private async ensureUser(email: string) {
    const existing = await this.findUser(email);
    if (existing) return existing;
    const { data, error } = await this.supabase!.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    console.log(`[auth.module.ts] created the admin account ${email}`);
    return data.user.id;
  }

  private async findUser(email: string) {
    for (let page = 1; ; page++) {
      const { data, error } = await this.supabase!.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const user = data.users.find((u) => u.email?.toLowerCase() === email);
      if (user) return user.id;
      if (data.users.length < 200) return null;
    }
  }

  pendingCount() {
    return this.db.one<{ n: number }>(`SELECT count(*)::int AS n FROM access_requests WHERE status = 'pending'`).then((r) => r!.n);
  }

  listRequests() {
    return this.db.query(
      `SELECT id, email, name, what, status, created_at, decided_at FROM access_requests
       ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 200`,
    );
  }

  /** Approving sends a Supabase invite email; the link signs the person in at <APP_URL>/auth/callback. */
  async approve(id: string) {
    const request = await this.db.one<{ email: string }>(`SELECT email FROM access_requests WHERE id = $1`, [id]);
    if (!request) throw new NotFoundException();
    const { error } = await this.supabase!.auth.admin.inviteUserByEmail(request.email, { redirectTo: `${config.auth.appUrl}/auth/callback` });
    // Someone who already has an account just signs in with a magic link; anything else is a real failure.
    let invited = true;
    if (error) {
      if (!/already|exists|registered/i.test(error.message)) throw error;
      invited = false;
    }
    await this.db.query(`UPDATE access_requests SET status = 'approved', decided_at = now() WHERE id = $1`, [id]);
    console.log(`[auth.module.ts] approved ${request.email}${invited ? ', invite sent' : ' (already has an account)'}`);
    return { ok: true, invited };
  }

  async decline(id: string) {
    const rows = await this.db.query(`UPDATE access_requests SET status = 'declined', decided_at = now() WHERE id = $1 RETURNING 1`, [id]);
    if (!rows.length) throw new NotFoundException();
    return { ok: true };
  }
}

@Controller()
class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  /** Who is signed in; for the admin also how many access requests are waiting (the nav badge). */
  @Get('me')
  async me(@CurrentUser() user: User) {
    return { ...user, pendingRequests: user.admin ? await this.accounts.pendingCount() : 0 };
  }

  @AdminOnly()
  @Get('admin/access-requests')
  requests() {
    return this.accounts.listRequests();
  }

  @AdminOnly()
  @Post('admin/access-requests/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.approve(id);
  }

  @AdminOnly()
  @Post('admin/access-requests/:id/decline')
  decline(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.decline(id);
  }
}

@Module({
  providers: [AccountsService, { provide: APP_GUARD, useClass: AuthGuard }],
  controllers: [AccountsController],
})
export class AuthModule {}
