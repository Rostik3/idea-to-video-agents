import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { config } from '../config.js';
import { onDisk } from '../common/media-path.js';
import { DbService } from '../db/db.service.js';
import { FfmpegService } from '../media/ffmpeg.service.js';
import { HiggsfieldClient } from '../media/higgsfield.client.js';
import { downloadImage, mediaUrl } from '../media/images.js';
import { buildPortraitInput, FRAME_MODEL, SOUL_ID } from '../media/video-models.js';
import { WorldsService } from '../worlds/worlds.service.js';

export interface Portrait {
  path: string;
  url: string;
  /** Higgsfield-hosted copy: Soul ID training reads the images from these URLs. */
  remoteUrl?: string;
}

interface Row {
  world_id: string;
  name: string;
  description: string;
  aliases: string[];
  status: string | null;
  portraits: Portrait[] | null;
  portraits_at: Date | null;
  reference_id: string | null;
  thumbnail_url: string | null;
  error: string | null;
  cost_usd: string | null;
  voice: string | null;
}

/** A character a first frame can be drawn as. */
export interface CharacterReference {
  name: string;
  referenceId: string;
  /** Local reference portraits (what the Soul ID was trained on), for QC's optional face check. */
  portraits: string[];
}

const PALETTE = ['0x5f1e2e', '0x1e3a5f', '0x1e5f3a', '0x4a1e5f'];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isMock = () => config.media.provider === 'mock';

/**
 * Soul ID characters, per story world. A character from the world's KB is trained once into a Higgsfield character reference:
 *   1. reference portraits are generated from the KB description (one SOUL V2 batch, ~$0.013);
 *   2. the producer keeps the good ones and trains a Soul ID on them (~$2.50, takes a few minutes);
 *   3. from then on, every first frame featuring that character is drawn with it (keyframes node).
 * Training is never triggered by a run - it's a deliberate, paid action on the Characters page.
 */
@Injectable()
export class CharactersService {
  private priceCache: { portraitsUsd: number | null; trainingUsd: number | null } | null = null;

  constructor(
    private readonly db: DbService,
    private readonly higgsfield: HiggsfieldClient,
    private readonly ffmpeg: FfmpegService,
    private readonly worlds: WorldsService,
  ) {}

  /** Every KB character with its Soul ID state; characters still training are checked with Higgsfield first. */
  async list(world: string) {
    // A portrait batch "generating" for 15+ minutes was interrupted (e.g. a restart): let the producer start again.
    await this.db.query(
      `UPDATE characters SET status = 'failed', error = 'Portrait generation was interrupted - generate again', updated_at = now()
       WHERE status = 'generating' AND updated_at < now() - interval '15 minutes'`,
    );
    const rows = await this.rows(world);
    await Promise.all(rows.filter((r) => r.status === 'training').map((r) => this.refresh(r)));
    return (await this.rows(world)).map(view);
  }

  async get(world: string, name: string) {
    const row = (await this.rows(world, name))[0];
    if (!row) throw new NotFoundException(`No character "${name}" in story world "${world}"`);
    return row;
  }

  /** Starts generating reference portraits in the background; the UI polls list() for the result. */
  async generatePortraits(world: string, name: string) {
    const row = await this.get(world, name);
    if (row.status === 'generating' || row.status === 'training') throw new ConflictException(`${name} is busy (${row.status})`);
    await this.db.query(
      `INSERT INTO characters (world_id, name, status) VALUES ($1, $2, 'generating')
       ON CONFLICT (world_id, name) DO UPDATE SET status = 'generating', error = NULL, updated_at = now()`,
      [world, row.name],
    );
    void this.renderPortraits(row).catch(async (err: Error) => {
      console.log(`[characters.service.ts] ${row.name}: portraits failed: ${err.message}`);
      await this.db.query(`UPDATE characters SET status = 'failed', error = $3, updated_at = now() WHERE world_id = $1 AND name = $2`, [
        world,
        row.name,
        err.message,
      ]);
    });
    return view((await this.rows(world, row.name))[0]);
  }

  /** Trains a Soul ID on the portraits the producer kept (indexes into `portraits`; empty = all). */
  async train(world: string, name: string, keep: number[]) {
    const row = await this.get(world, name);
    if (row.status === 'generating' || row.status === 'training') throw new ConflictException(`${name} is busy (${row.status})`);
    const portraits = row.portraits ?? [];
    const chosen = keep.length ? keep.map((i) => portraits[i]).filter(Boolean) : portraits;
    if (!chosen.length) throw new ConflictException(`Generate reference portraits for ${name} first`);

    if (isMock()) {
      await this.db.query(
        `UPDATE characters SET status = 'ready', reference_id = $3, thumbnail_url = $4, error = NULL, updated_at = now() WHERE world_id = $1 AND name = $2`,
        [world, row.name, `mock-${world}-${slug(row.name)}`, chosen[0].url],
      );
      return view((await this.rows(world, row.name))[0]);
    }

    const age = Date.now() - (row.portraits_at?.getTime() ?? 0);
    if (age > SOUL_ID.portraitTtlMs || chosen.some((p) => !p.remoteUrl)) {
      throw new ConflictException(`${name}'s portraits are no longer hosted by Higgsfield (kept 7 days) - generate new ones`);
    }
    const { title } = await this.worlds.get(world);
    const ref = await this.higgsfield.createCharacter(`${title}: ${row.name}`, chosen.map((p) => p.remoteUrl!), SOUL_ID.modelVersion);
    await this.db.query(
      `UPDATE characters SET status = 'training', reference_id = $3, error = NULL, updated_at = now() WHERE world_id = $1 AND name = $2`,
      [world, row.name, ref.id],
    );
    console.log(`[characters.service.ts] ${world}/${row.name}: Soul ID ${ref.id} ${ref.status}`);
    return view((await this.rows(world, row.name))[0]);
  }

  /**
   * Trained characters by lower-cased canonical name and alias, for the keyframes node
   * (the storyboard may say "Mira" where the KB says "Mira Vance").
   */
  async readyReferences(world: string): Promise<Map<string, CharacterReference>> {
    await this.list(world); // picks up trainings that finished since the last look
    const refs = new Map<string, CharacterReference>();
    for (const r of await this.rows(world)) {
      if (r.status !== 'ready' || !r.reference_id) continue;
      if (!isMock() && r.reference_id.startsWith('mock-')) continue; // trained in mock mode - not a real Soul ID
      const portraits = (r.portraits ?? []).map((p) => onDisk(p.path)).filter((p): p is string => !!p);
      for (const key of [r.name, ...r.aliases]) refs.set(key.toLowerCase(), { name: r.name, referenceId: r.reference_id, portraits });
    }
    return refs;
  }

  /**
   * Saved voices for these names (canonical or alias), keyed by the name as given. Missing = no voice yet.
   * Voices are the audio counterpart of Soul ID: one fixed description reused by every clip and episode.
   */
  async voices(world: string, names: string[]) {
    const rows = await this.rows(world);
    const out: Record<string, string> = {};
    for (const name of names) {
      const key = name.toLowerCase();
      const row = rows.find((r) => r.name.toLowerCase() === key || r.aliases.some((a) => a.toLowerCase() === key));
      if (row?.voice) out[name] = row.voice;
    }
    return out;
  }

  /** Sets a character's voice (from the Characters page, or the storyboard filling in a missing one). */
  async saveVoice(world: string, name: string, voice: string) {
    const row = await this.get(world, name);
    await this.db.query(
      `INSERT INTO characters (world_id, name, voice) VALUES ($1, $2, $3)
       ON CONFLICT (world_id, name) DO UPDATE SET voice = $3, updated_at = now()`,
      [world, row.name, voice.trim() || null],
    );
    return view((await this.rows(world, row.name))[0]);
  }

  /** Prices shown on the buttons (free /estimate calls, cached). */
  async prices() {
    if (isMock()) return { portraitsUsd: 0, trainingUsd: 0 };
    if (!this.priceCache) {
      const [portraitsUsd, trainingUsd] = await Promise.all([
        this.higgsfield.estimate(FRAME_MODEL.endpoint, buildPortraitInput('price estimate', 'any style')),
        this.higgsfield.estimate(SOUL_ID.estimateEndpoint, { name: 'estimate', model_version: SOUL_ID.modelVersion, input_images: [{ type: 'image_url', image_url: 'https://example.com/a.png' }] }),
      ]);
      this.priceCache = { portraitsUsd: portraitsUsd ?? null, trainingUsd: trainingUsd ?? null };
    }
    return this.priceCache;
  }

  private async renderPortraits(row: Row) {
    const dir = resolve(config.media.dir, 'characters', row.world_id, slug(row.name));
    await mkdir(dir, { recursive: true });
    const stamp = Date.now();
    console.log(`[characters.service.ts] ${row.name}: generating ${SOUL_ID.portraits} reference portraits`);

    let portraits: Portrait[];
    let costUsd = 0;
    if (isMock()) {
      portraits = await Promise.all(
        Array.from({ length: SOUL_ID.portraits }, async (_, i) => {
          const path = await this.ffmpeg.stillCard(`${dir}/portraits-${stamp}-${i + 1}.png`, {
            color: PALETTE[i % PALETTE.length],
            heading: `${row.name} · reference ${i + 1}`,
            body: row.description,
            aspectRatio: SOUL_ID.portraitAspectRatio,
          });
          return { path, url: mediaUrl(path) };
        }),
      );
    } else {
      const input = buildPortraitInput(row.description, (await this.worlds.get(row.world_id)).style);
      const ticketPath = `${dir}/portraits.request.json`; // a restart resumes this batch instead of paying again
      const label = `${row.name} portraits`;
      const requestId = await this.higgsfield.submit(FRAME_MODEL.endpoint, input, { ticketPath, idempotencyKey: `${row.world_id}-${slug(row.name)}-portraits-${stamp}`, label });
      const result = await this.higgsfield.waitForCompletion(requestId, { ticketPath, label });
      const urls = (result.images ?? []).map((img) => img.url);
      if (!urls.length) throw new Error(`Higgsfield request ${requestId} completed without images`);
      portraits = await Promise.all(
        urls.map(async (remoteUrl, i) => {
          const path = await downloadImage(remoteUrl, `${dir}/portraits-${stamp}-${i + 1}`);
          return { path, url: mediaUrl(path), remoteUrl };
        }),
      );
      await rm(ticketPath, { force: true }); // done: the next "generate" is a new batch
      costUsd = (await this.prices()).portraitsUsd ?? 0;
    }

    await this.db.query(
      `UPDATE characters SET status = 'portraits', portraits = $2, portraits_at = now(), cost_usd = cost_usd + $3, error = NULL, updated_at = now()
       WHERE world_id = $4 AND name = $1`,
      [row.name, JSON.stringify(portraits), costUsd, row.world_id],
    );
    console.log(`[characters.service.ts] ${row.name}: ${portraits.length} portraits ready`);
  }

  /** Asks Higgsfield how a training is going; records the result once it finishes. */
  private async refresh(row: Row) {
    try {
      const ref = await this.higgsfield.characterStatus(row.reference_id!);
      if (ref.status === 'completed') {
        const trainingUsd = (await this.prices()).trainingUsd ?? 0;
        await this.db.query(
          `UPDATE characters SET status = 'ready', thumbnail_url = COALESCE($2, thumbnail_url), cost_usd = cost_usd + $3, updated_at = now()
           WHERE world_id = $4 AND name = $1 AND status = 'training'`,
          [row.name, ref.thumbnail_url ?? null, trainingUsd, row.world_id],
        );
        console.log(`[characters.service.ts] ${row.name}: Soul ID ready`);
      } else if (ref.status === 'failed') {
        await this.db.query(`UPDATE characters SET status = 'failed', error = $2, updated_at = now() WHERE world_id = $3 AND name = $1`, [
          row.name,
          `Soul ID training failed: ${ref.fail_reason ?? 'no reason given'}`,
          row.world_id,
        ]);
      }
    } catch (err) {
      console.log(`[characters.service.ts] ${row.name}: status check failed (${(err as Error).message})`);
    }
  }

  private rows(world: string, name?: string) {
    return this.db.query<Row>(
      `SELECT e.world_id, e.canonical_name AS name, e.description, e.aliases,
              c.status, c.portraits, c.portraits_at, c.reference_id, c.thumbnail_url, c.error, c.cost_usd, c.voice
       FROM entities e LEFT JOIN characters c ON c.world_id = e.world_id AND c.name = e.canonical_name
       WHERE e.world_id = $1 AND e.type = 'character'
         AND ($2::text IS NULL OR lower(e.canonical_name) = lower($2) OR lower($2) IN (SELECT lower(a) FROM unnest(e.aliases) a))
       ORDER BY e.canonical_name`,
      [world, name ?? null],
    );
  }
}

const view = (r: Row) => ({
  name: r.name,
  description: r.description,
  aliases: r.aliases,
  status: r.status ?? 'none',
  portraits: (r.portraits ?? []).map((p) => ({ url: p.url })),
  portraitsAt: r.portraits_at,
  referenceId: r.reference_id,
  thumbnailUrl: r.thumbnail_url,
  error: r.error,
  costUsd: Number(r.cost_usd ?? 0),
  voice: r.voice,
});
