import { BadRequestException, Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { config } from '../config.js';
import { onDisk } from '../common/media-path.js';
import { DbService } from '../db/db.service.js';
import { FfmpegService, type ClipEncoding } from '../media/ffmpeg.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ClipRow {
  id: number;
  run_id: string;
  shot_id: string;
  attempt: number;
  file_path: string;
  url: string;
  subtitle: string;
  qc_status: string;
  qc_score: number | null;
  duration_sec: number;
  width: number;
  height: number;
  encoding: ClipEncoding;
  encoding_key: string;
}

const mediaRoot = () => resolve(config.media.dir);
const urlFor = (filePath: string) => `/media/${relative(mediaRoot(), filePath).split('\\').join('/')}`;
/**
 * A clip's file, found from its URL (relative to the media folder) rather than the stored absolute path,
 * which goes stale when the project folder moves.
 */
const fileOf = (c: Pick<ClipRow, 'url' | 'file_path'>) => (c.url.startsWith('/media/') ? join(mediaRoot(), decodeURIComponent(c.url.slice(7))) : c.file_path);

/** Fields whose values differ between two encodings, for a readable "why can't I join these" message. */
function differences(a: ClipEncoding, b: ClipEncoding): string[] {
  const out: string[] = [];
  const v = (label: string, x: unknown, y: unknown) => x !== y && out.push(`${label} ${x} vs ${y}`);
  v('size', `${a.video.width}x${a.video.height}`, `${b.video.width}x${b.video.height}`);
  v('codec', `${a.video.codec}${a.video.profile ? ` ${a.video.profile}` : ''}`, `${b.video.codec}${b.video.profile ? ` ${b.video.profile}` : ''}`);
  v('pixel format', a.video.pixelFormat, b.video.pixelFormat);
  v('frame rate', `${a.video.fps} fps`, `${b.video.fps} fps`);
  v('timebase', a.video.timebase, b.video.timebase);
  v('audio', a.audio ? `${a.audio.codec} ${a.audio.sampleRate}Hz ${a.audio.channels}` : 'none', b.audio ? `${b.audio.codec} ${b.audio.sampleRate}Hz ${b.audio.channels}` : 'none');
  return out;
}

/**
 * Clip library: every generated clip from every run, and joins made from them in the UI.
 * Joining is lossless (stream copy), so it's only allowed when all selected clips share the exact same encoding.
 */
@Injectable()
export class LibraryService {
  constructor(
    private readonly db: DbService,
    private readonly ffmpeg: FfmpegService,
  ) {}

  /** Called by the pipeline once QC is done: records each finished clip with its probed encoding. */
  async registerClips(
    runId: string,
    shots: { shotId: string; attempts: number; path?: string; subtitle: string; status: string; qc?: { score: number } }[],
  ) {
    const registered = [];
    for (const shot of shots) {
      const file = onDisk(shot.path);
      if (!file) continue;
      const encoding = await this.ffmpeg.probe(file);
      // Captions for watching the clip on its own (switchable in the player); joins build their own track.
      if (shot.subtitle.trim()) {
        const end = new Date(encoding.durationSec * 1000).toISOString().slice(11, 23);
        await writeFile(file.replace(/\.mp4$/, '.vtt'), `WEBVTT\n\n00:00:00.000 --> ${end}\n${shot.subtitle.trim()}\n`);
      }
      const row = await this.db.one<{ id: number }>(
        `INSERT INTO clips (run_id, shot_id, attempt, file_path, url, subtitle, qc_status, qc_score, duration_sec, width, height, encoding, encoding_key, owner_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, (SELECT owner_id FROM runs WHERE id = $1))
         ON CONFLICT (run_id, shot_id, attempt) DO UPDATE SET qc_status = EXCLUDED.qc_status, qc_score = EXCLUDED.qc_score
         RETURNING id`,
        [
          runId,
          shot.shotId,
          shot.attempts,
          file,
          urlFor(file),
          shot.subtitle,
          shot.status,
          shot.qc?.score ?? null,
          encoding.durationSec,
          encoding.video.width,
          encoding.video.height,
          JSON.stringify(encoding),
          encoding.key,
        ],
      );
      registered.push({ id: row!.id, shotId: shot.shotId, ...encoding.video, audio: !!encoding.audio });
    }
    return registered;
  }

  listClips(ownerId: string, runId?: string) {
    return this.db.query(
      `SELECT c.id, c.run_id, c.shot_id, c.attempt, c.url, c.subtitle, c.qc_status, c.qc_score::float,
              c.duration_sec::float, c.width, c.height, c.encoding, c.created_at, r.idea, w.title AS world_title,
              CASE WHEN c.subtitle <> '' THEN regexp_replace(c.url, '\.mp4$', '.vtt') END AS subtitles_url
       FROM clips c JOIN runs r ON r.id = c.run_id LEFT JOIN worlds w ON w.id = r.world_id
       WHERE c.owner_id = $2 AND ($1::uuid IS NULL OR c.run_id = $1)
       ORDER BY c.created_at DESC, c.shot_id`,
      [runId && UUID.test(runId) ? runId : runId ? '00000000-0000-0000-0000-000000000000' : null, ownerId],
    );
  }

  /** Can these clips (in this order) be joined losslessly? Also warns about clips QC didn't approve. */
  async check(ownerId: string, clipIds: number[]) {
    const clips = await this.load(ownerId, clipIds);
    const problems: string[] = [];
    const warnings: string[] = [];
    if (clips.length < 2) problems.push('Select at least two clips');
    const first = clips[0];
    for (const c of clips) {
      if (!existsSync(fileOf(c))) problems.push(`${c.shot_id} (#${c.id}): file is missing`);
      if (first && c.encoding_key !== first.encoding_key) {
        problems.push(`${c.shot_id} (#${c.id}) differs from ${first.shot_id} (#${first.id}): ${differences(c.encoding, first.encoding).join(', ')}`);
      }
      if (c.qc_status !== 'approved') warnings.push(`${c.shot_id} (#${c.id}) did not pass QC (${c.qc_status}${c.qc_score !== null ? `, score ${c.qc_score}` : ''})`);
    }
    const durationSec = clips.reduce((sum, c) => sum + Number(c.duration_sec), 0);
    return { compatible: problems.length === 0, problems, warnings, durationSec: Math.round(durationSec * 10) / 10 };
  }

  async join(ownerId: string, clipIds: number[], title: string, subtitles: boolean) {
    const verdict = await this.check(ownerId, clipIds);
    if (!verdict.compatible) throw new BadRequestException(verdict.problems.join('; '));
    const clips = await this.load(ownerId, clipIds);

    const row = await this.db.one<{ id: number }>(
      `INSERT INTO joins (title, clip_ids, subtitles, url, duration_sec, owner_id) VALUES ($1, $2, $3, '', $4, $5) RETURNING id`,
      [title.trim() || `Join of ${clips.length} clips`, clipIds, subtitles, verdict.durationSec, ownerId],
    );
    const id = row!.id;
    try {
      const out = await this.ffmpeg.joinLossless(
        clips.map((c) => ({ path: fileOf(c), durationSec: Number(c.duration_sec), subtitle: c.subtitle })),
        join(mediaRoot(), 'joins', String(id), 'join.mp4'),
        subtitles,
      );
      await this.db.query(`UPDATE joins SET url = $2, subtitles_url = $3 WHERE id = $1`, [id, urlFor(out.path), out.vttPath ? urlFor(out.vttPath) : null]);
    } catch (err) {
      await this.db.query(`DELETE FROM joins WHERE id = $1`, [id]);
      throw err;
    }
    return (await this.listJoins(ownerId)).find((j) => j.id === id);
  }

  listJoins(ownerId: string) {
    return this.db.query(
      `SELECT id, title, clip_ids, subtitles, url, subtitles_url, duration_sec::float, created_at
       FROM joins WHERE url <> '' AND owner_id = $1 ORDER BY id DESC`,
      [ownerId],
    );
  }

  /** The user's clips in the requested order (the order of a join matters); other people's clips count as unknown. */
  private async load(ownerId: string, clipIds: number[]) {
    const rows = await this.db.query<ClipRow>(`SELECT * FROM clips WHERE id = ANY($1::int[]) AND owner_id = $2`, [clipIds, ownerId]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const missing = clipIds.filter((id) => !byId.has(id));
    if (missing.length) throw new BadRequestException(`Unknown clip id(s): ${missing.join(', ')}`);
    return clipIds.map((id) => byId.get(id)!);
  }
}
