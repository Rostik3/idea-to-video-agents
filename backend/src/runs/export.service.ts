import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { config } from '../config.js';
import { DbService } from '../db/db.service.js';
import { AgentsService } from '../agents/agents.service.js';
import { sceneTimes } from '../agents/audio.js';
import type { Script } from '../agents/schemas.js';
import type { Shot } from '../agents/state.js';
import { FfmpegService, subtitleFontSize, subtitleLineChars, type ClipEncoding, type TimedCue } from '../media/ffmpeg.service.js';

export const ExportSchema = z.object({
  /** off: no subtitles · track: a switchable track + file · burned: drawn into the picture · both. */
  subtitles: z.enum(['off', 'track', 'burned', 'both']).default('burned'),
  style: z.enum(['clean', 'bold', 'boxed', 'highlight']).default('highlight'),
  resolution: z.enum(['1080p', '720p']).default('1080p'),
  format: z.enum(['srt', 'vtt']).default('srt'),
});
export type ExportOptions = z.infer<typeof ExportSchema>;

interface ClipRow {
  id: number;
  shot_id: string;
  attempt: number;
  url: string;
  subtitle: string;
  duration_sec: number;
  width: number;
  height: number;
  encoding: ClipEncoding;
}

const mediaRoot = () => resolve(config.media.dir);
/** Clip files are found from their URL (relative to the media folder), so a moved project folder still exports. */
const fileOf = (url: string) => join(mediaRoot(), decodeURIComponent(url.replace(/^\/media\//, '')));
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'episode';

/** Picture size with `short` pixels on the short side; near-standard shapes (a 848x480 clip) snap to exact 16:9 etc. */
export function exportSize(w: number, h: number, short: number) {
  const standard = [16 / 9, 9 / 16, 1, 4 / 3, 3 / 4, 21 / 9];
  const ratio = standard.find((r) => Math.abs(w / h / r - 1) < 0.02) ?? w / h;
  return ratio >= 1 ? { width: even(short * ratio), height: even(short) } : { width: even(short), height: even(short / ratio) };
}

const stamp = (sec: number, sep: ',' | '.') => {
  const ms = Math.round(sec * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};

const wrap = (text: string, width: number) =>
  text.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

/** Splits `[start, end]` between items by weight (their length), in order. */
function spread<T>(items: T[], weight: (t: T) => number, start: number, end: number) {
  const total = items.reduce((n, t) => n + Math.max(1, weight(t)), 0);
  let t = start;
  return items.map((item) => {
    const d = ((end - start) * Math.max(1, weight(item))) / total;
    const at = t;
    t += d;
    return { item, start: at, end: t };
  });
}

/**
 * When each spoken line is on screen. The clip's real speech timing isn't known, so lines follow the script:
 * each scene's lines share that scene's slot in the clip (by length). If the storyboard trimmed the lines, or the
 * episode is several clips, each clip's own lines share that clip instead. A clip with a caption and no speech
 * shows the caption for its whole length.
 */
export function spokenCues(script: Script | null | undefined, shots: Pick<Shot, 'shotId' | 'dialogue' | 'subtitle'>[], clips: ClipRow[]) {
  const total = clips.reduce((n, c) => n + Number(c.duration_sec), 0);
  const said = (s: { dialogue?: { line: string }[] }) => (s.dialogue ?? []).map((d) => d.line.trim()).filter(Boolean);
  const scriptLines = script ? script.scenes.flatMap(said) : [];
  const shotLines = shots.flatMap(said);
  const raw: { start: number; end: number; text: string }[] = [];

  if (script && clips.length === 1 && scriptLines.length && scriptLines.join('\n') === shotLines.join('\n')) {
    const times = sceneTimes(script.scenes, total);
    script.scenes.forEach((scene, i) => {
      const lines = said(scene);
      const { start, durationSec } = times[i];
      for (const s of spread(lines, (l) => l.length, start + 0.2, start + durationSec - 0.1)) raw.push({ start: s.start, end: s.end, text: s.item });
    });
  } else {
    let t = 0;
    for (const clip of clips) {
      const d = Number(clip.duration_sec);
      const shot = shots.find((s) => s.shotId === clip.shot_id);
      const lines = shot ? said(shot) : [];
      if (lines.length) for (const s of spread(lines, (l) => l.length, t + 0.2, t + d - 0.1)) raw.push({ start: s.start, end: s.end, text: s.item });
      else if (clip.subtitle.trim()) raw.push({ start: t, end: t + d, text: clip.subtitle.trim() });
      t += d;
    }
  }
  return raw;
}

/** Breaks long lines into screens of at most two lines each, sharing the line's time by length. */
export function screenCues(raw: { start: number; end: number; text: string }[], lineChars: number): TimedCue[] {
  return raw.flatMap((cue) => {
    const lines = wrap(cue.text, lineChars);
    const screens: string[][] = [];
    for (let i = 0; i < lines.length; i += 2) screens.push(lines.slice(i, i + 2));
    return spread(screens, (s) => s.join(' ').length, cue.start, cue.end).map((s) => ({ start: s.start, end: s.end, lines: s.item }));
  });
}

const srt = (cues: TimedCue[]) => cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.lines.join('\n')}\n`).join('\n');
const vtt = (cues: TimedCue[]) => `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.lines.join('\n')}\n`).join('\n')}`;

/**
 * Export of a finished episode: its clips joined and re-encoded at the picked resolution, with subtitles as a
 * switchable track (plus .srt/.vtt file), burned into the picture in one of four styles, or both.
 * The same options for the same clips give the same files, so a second download doesn't render again.
 */
@Injectable()
export class ExportService {
  constructor(
    private readonly db: DbService,
    private readonly agents: AgentsService,
    private readonly ffmpeg: FfmpegService,
  ) {}

  private rendering = new Map<string, Promise<void>>();

  async export(ownerId: string, runId: string, options: ExportOptions) {
    const clips = await this.db.query<ClipRow>(
      `SELECT DISTINCT ON (shot_id) id, shot_id, attempt, url, subtitle, duration_sec::float, width, height, encoding
       FROM clips WHERE run_id = $1 AND owner_id = $2 ORDER BY shot_id, attempt DESC`,
      [runId, ownerId],
    );
    if (!clips.length) throw new ConflictException('This run has no finished clips to export yet.');
    const missing = clips.filter((c) => !existsSync(fileOf(c.url)));
    if (missing.length) throw new ConflictException(`Clip file missing: ${missing.map((c) => c.shot_id).join(', ')}`);

    const values = (await this.agents.graph.getState({ configurable: { thread_id: runId } })).values ?? {};
    const script = values.script as Script | null | undefined;
    const shots = (values.shots ?? []) as Shot[];

    const first = clips[0];
    const { width, height } = exportSize(first.width, first.height, options.resolution === '1080p' ? 1080 : 720);
    const fps = Number(first.encoding?.video?.fps) || 24;

    const subs = options.subtitles;
    const cues = subs === 'off' ? [] : screenCues(spokenCues(script, shots, clips), subtitleLineChars(width, subtitleFontSize(width, height)));
    const burn = (subs === 'burned' || subs === 'both') && cues.length > 0;
    const track = (subs === 'track' || subs === 'both') && cues.length > 0;

    const key = createHash('sha256')
      .update(JSON.stringify({ v: 1, clips: clips.map((c) => [c.id, c.attempt]), width, height, burn: burn && options.style, track, cues }))
      .digest('hex')
      .slice(0, 10);
    const name = slug((values.script?.title as string | undefined) ?? 'episode');
    const dir = join(mediaRoot(), 'exports', runId);
    const video = join(dir, `${name}-${key}.mp4`);
    const srtFile = join(dir, `${name}-${key}.srt`);
    const subtitleFile = join(dir, `${name}-${key}.${options.format}`);

    if (!existsSync(video)) {
      let job = this.rendering.get(video);
      if (!job) {
        job = (async () => {
          await mkdir(dir, { recursive: true });
          if (track) {
            await writeFile(srtFile, srt(cues));
            if (options.format === 'vtt') await writeFile(subtitleFile, vtt(cues));
          }
          await this.ffmpeg.renderEpisode({
            clips: clips.map((c) => ({ path: fileOf(c.url), durationSec: Number(c.duration_sec), hasAudio: !!c.encoding?.audio })),
            outPath: video,
            width,
            height,
            fps,
            burn: burn ? { cues, style: options.style } : undefined,
            trackFile: track ? srtFile : undefined,
          });
        })().finally(() => this.rendering.delete(video));
        this.rendering.set(video, job);
      }
      await job;
    } else if (track && !existsSync(subtitleFile)) {
      await writeFile(subtitleFile, options.format === 'vtt' ? vtt(cues) : srt(cues));
    }

    const url = (p: string) => `/media/${p.slice(mediaRoot().length + 1).split('\\').join('/')}`;
    return {
      video: { url: url(video), filename: `${name}.mp4` },
      subtitles: track ? { url: url(subtitleFile), filename: `${name}.${options.format}` } : null,
      width,
      height,
      durationSec: Math.round(clips.reduce((n, c) => n + Number(c.duration_sec), 0) * 10) / 10,
      /** Subtitles were asked for but the episode has no lines. */
      noDialogue: subs !== 'off' && cues.length === 0,
    };
  }
}

export const parseExport = (body: unknown) => {
  const parsed = ExportSchema.safeParse(body ?? {});
  if (!parsed.success) throw new BadRequestException(`Invalid export options: ${parsed.error.issues[0].path.join('.')} ${parsed.error.issues[0].message}`);
  return parsed.data;
};
