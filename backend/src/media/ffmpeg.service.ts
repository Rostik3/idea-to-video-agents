import { Injectable } from '@nestjs/common';
import ffmpegPath from 'ffmpeg-static';
import ffmpeg from 'fluent-ffmpeg';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { withSpan } from '../tracing.js';

// FFMPEG_PATH: a system ffmpeg instead of the bundled one. The Docker image sets it, because the bundled Linux
// build (7.x without harfbuzz) has no drawtext filter, which burned-in subtitles and placeholder cards need.
const ffmpegBinary = process.env.FFMPEG_PATH || ((ffmpegPath as unknown as string) ?? 'ffmpeg');
ffmpeg.setFfmpegPath(ffmpegBinary);

const FONT_CANDIDATES = [
  process.env.FONT_FILE,
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/System/Library/Fonts/Helvetica.ttc',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
].filter(Boolean) as string[];
const fontFile = FONT_CANDIDATES.find((f) => existsSync(f));
const boldFontFile =
  [process.env.FONT_FILE_BOLD, '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find(
    (f) => f && existsSync(f),
  ) ?? fontFile;

/** A file path for a single-quoted filtergraph option value; inside quotes only a quote itself needs escaping. */
const filterPath = (p: string) => p.replace(/\\/g, '/').replace(/'/g, "'\\''");

export type SubtitleStyle = 'clean' | 'bold' | 'boxed' | 'highlight';

/** The export dialog's presets, as drawtext options (size is relative to the subtitle font size). */
const STYLES: Record<SubtitleStyle, { bold: boolean; upper: boolean; color: string; box?: string; border?: number; shadow?: boolean }> = {
  clean: { bold: true, upper: false, color: 'white', shadow: true, border: 0.04 },
  bold: { bold: true, upper: true, color: 'white', border: 0.09, shadow: true },
  boxed: { bold: true, upper: false, color: '0xF3F5F4', box: 'black@0.78' },
  highlight: { bold: true, upper: false, color: '0x0A0B0C', box: '0xC6F432' },
};

export interface TimedCue {
  start: number;
  end: number;
  /** Already wrapped: one entry per line on screen. */
  lines: string[];
}

const escapeDrawtext = (s: string) => s.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, '\u2019').replace(/%/g, '\\%');

const wrap = (text: string, width = 48) =>
  text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last && (last + ' ' + word).length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

const run = (cmd: ffmpeg.FfmpegCommand) =>
  new Promise<void>((resolve, reject) => cmd.on('end', () => resolve()).on('error', reject).run());

const srtTime = (sec: number) => {
  const ms = Math.round(sec * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

@Injectable()
export class FfmpegService {
  /** Renders a 1280x720 card: coloured background + wrapped text lines. Used by the mock provider. */
  /** With `audio`, adds a quiet tone as an AAC track (stands in for the model's built-in audio in mock mode). */
  async titleCard(outPath: string, opts: { color: string; heading: string; body: string; durationSec: number; audio?: boolean }) {
    console.log(`[ffmpeg.service.ts] Rendering title card ${outPath} (${opts.durationSec}s, color ${opts.color}, font ${fontFile ?? 'fontconfig default'})`);
    await mkdir(dirname(outPath), { recursive: true });
    const font = fontFile ? `fontfile='${fontFile}':` : '';
    const lines = [opts.heading, '', ...wrap(opts.body).slice(0, 8)];
    const filters = lines.map(
      (line, i) =>
        `drawtext=${font}text='${escapeDrawtext(line || ' ')}':fontcolor=white:fontsize=${i === 0 ? 44 : 30}:x=(w-text_w)/2:y=${140 + i * 48}`,
    );
    await withSpan('ffmpeg.title_card', { outPath }, () => {
      const cmd = ffmpeg().input(`color=c=${opts.color}:s=1280x720:d=${opts.durationSec}:r=24`).inputFormat('lavfi');
      if (opts.audio) cmd.input(`sine=frequency=220:sample_rate=48000:duration=${opts.durationSec}`).inputFormat('lavfi');
      return run(
        cmd
          .videoFilters([...filters, 'fade=t=in:st=0:d=0.4'])
          .outputOptions(['-c:v libx264', '-pix_fmt yuv420p', '-preset veryfast', ...(opts.audio ? ['-c:a aac', '-af volume=0.05', '-shortest'] : [])])
          .save(outPath),
      );
    });
    return outPath;
  }

  /** Placeholder still image (PNG) for the mock first-frame generator, in the requested aspect ratio. */
  async stillCard(outPath: string, opts: { color: string; heading: string; body: string; aspectRatio: string }) {
    const [w, h] = opts.aspectRatio.split(':').map(Number);
    const height = w >= h ? 720 : Math.round((720 * h) / w / 2) * 2;
    const width = Math.round((height * w) / h / 2) * 2;
    console.log(`[ffmpeg.service.ts] Rendering still card ${outPath} (${width}x${height})`);
    await mkdir(dirname(outPath), { recursive: true });
    const font = fontFile ? `fontfile='${fontFile}':` : '';
    const lines = [opts.heading, '', ...wrap(opts.body, Math.max(24, Math.floor(width / 26))).slice(0, 10)];
    const filters = lines.map(
      (line, i) => `drawtext=${font}text='${escapeDrawtext(line || ' ')}':fontcolor=white:fontsize=${i === 0 ? 40 : 26}:x=(w-text_w)/2:y=${100 + i * 42}`,
    );
    await withSpan('ffmpeg.still_card', { outPath }, () =>
      run(ffmpeg().input(`color=c=${opts.color}:s=${width}x${height}`).inputFormat('lavfi').videoFilters(filters).outputOptions(['-frames:v 1']).save(outPath)),
    );
    return outPath;
  }

  /** Extracts the frame at the middle of the clip as a PNG buffer (input to the vision QC agent). */
  async keyFrame(videoPath: string, durationSec: number): Promise<Buffer> {
    const out = videoPath.replace(/\.mp4$/, `.qc.png`);
    console.log(`[ffmpeg.service.ts] Extracting key frame at ${durationSec / 2}s from ${videoPath} -> ${out}`);
    await withSpan('ffmpeg.key_frame', { videoPath }, () =>
      run(ffmpeg(videoPath).seekInput(durationSec / 2).outputOptions(['-frames:v 1']).save(out)),
    );
    return readFile(out);
  }

  /**
   * Reads a clip's encoding from `ffmpeg -i` (ffmpeg-static ships no ffprobe). `key` covers everything that
   * must be identical for a lossless join: video codec/profile/pixel format/size/frame rate/timebase and the audio track.
   */
  async probe(videoPath: string): Promise<ClipEncoding> {
    // `ffmpeg -i` with no output always exits with an error; the stream info is on stderr either way.
    const stderr = await new Promise<string>((resolve) =>
      execFile(ffmpegBinary, ['-hide_banner', '-i', videoPath], (_err, _stdout, err) => resolve(String(err))),
    );
    const videoLine = stderr.split('\n').find((l) => /Stream #.*: Video:/.test(l));
    const audioLine = stderr.split('\n').find((l) => /Stream #.*: Audio:/.test(l));
    const duration = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
    const size = videoLine?.match(/, (\d{2,5})x(\d{2,5})/);
    if (!videoLine || !size || !duration) throw new Error(`Could not read video stream info from ${videoPath}`);

    const video = {
      codec: videoLine.match(/Video: (\w+)/)?.[1] ?? 'unknown',
      profile: videoLine.match(/Video: \w+ \(([^)]+)\)/)?.[1] ?? '',
      pixelFormat: videoLine.match(/, (yuv\w+|yuvj\w+|nv12|rgb\w+|gray\w*)/)?.[1] ?? 'unknown',
      width: Number(size[1]),
      height: Number(size[2]),
      fps: videoLine.match(/, ([\d.]+) fps/)?.[1] ?? 'unknown',
      timebase: videoLine.match(/, ([\d.]+k?) tbn/)?.[1] ?? 'unknown',
    };
    const audio = audioLine
      ? {
          codec: audioLine.match(/Audio: (\w+)/)?.[1] ?? 'unknown',
          sampleRate: audioLine.match(/(\d+) Hz/)?.[1] ?? 'unknown',
          channels: audioLine.match(/Hz, ([^,]+),/)?.[1] ?? 'unknown',
        }
      : null;
    const durationSec = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
    const key = JSON.stringify({ video, audio });
    return { video, audio, durationSec, key };
  }

  /**
   * Joins clips without re-encoding (concat demuxer + stream copy), so the result is exactly what the model rendered.
   * Only valid when every clip has the same `probe().key`. Subtitles, if given, become a separate, switchable
   * text track inside the MP4 plus a .vtt file next to it for web players.
   */
  async joinLossless(clips: { path: string; durationSec: number; subtitle: string }[], outPath: string, withSubtitles: boolean) {
    console.log(`[ffmpeg.service.ts] Joining ${clips.length} clips losslessly into ${outPath}${withSubtitles ? ' with a subtitle track' : ''}`);
    await mkdir(dirname(outPath), { recursive: true });
    const listFile = outPath.replace(/\.mp4$/, '.concat.txt');
    await writeFile(listFile, clips.map((c) => `file '${c.path.replace(/'/g, "'\\''")}'`).join('\n'));

    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile];
    let vttFile: string | null = null;
    if (withSubtitles) {
      const cues = subtitleCues(clips);
      const srtFile = outPath.replace(/\.mp4$/, '.srt');
      vttFile = outPath.replace(/\.mp4$/, '.vtt');
      await writeFile(srtFile, cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n'));
      await writeFile(vttFile, `WEBVTT\n\n${cues.map((c) => `${srtTime(c.start).replace(',', '.')} --> ${srtTime(c.end).replace(',', '.')}\n${c.text}\n`).join('\n')}`);
      args.push('-i', srtFile, '-map', '0', '-map', '1', '-c', 'copy', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng');
    } else {
      args.push('-map', '0', '-c', 'copy');
    }
    args.push('-movflags', '+faststart', outPath);

    await withSpan('ffmpeg.join_lossless', { clips: clips.length }, () =>
      new Promise<void>((resolve, reject) =>
        execFile(ffmpegBinary, args, (err, _stdout, stderr) => (err ? reject(new Error(`ffmpeg join failed: ${stderr || err.message}`)) : resolve())),
      ),
    );
    console.log(`[ffmpeg.service.ts] Joined video written: ${outPath}`);
    return { path: outPath, vttPath: vttFile };
  }

  /**
   * Re-encodes clips into one H.264/AAC file of exactly width x height (letterboxed if a clip's shape differs),
   * optionally burning subtitles into the picture and/or adding a switchable subtitle track from `trackFile` (.srt).
   * Clips without audio get silence, so a mix of silent and voiced clips still joins.
   */
  async renderEpisode(opts: {
    clips: { path: string; durationSec: number; hasAudio: boolean }[];
    outPath: string;
    width: number;
    height: number;
    fps: number;
    burn?: { cues: TimedCue[]; style: SubtitleStyle };
    trackFile?: string;
  }) {
    const { clips, outPath, width: W, height: H } = opts;
    console.log(`[ffmpeg.service.ts] Rendering episode ${outPath} (${clips.length} clips, ${W}x${H}${opts.burn ? `, burned-in ${opts.burn.style}` : ''})`);
    await mkdir(dirname(outPath), { recursive: true });
    const anyAudio = clips.some((c) => c.hasAudio);
    const args = ['-y', '-hide_banner', '-loglevel', 'error'];
    clips.forEach((c) => args.push('-i', c.path));
    // Silence for clips that have none (inputs after the clips).
    const silenceInput = new Map<number, number>();
    if (anyAudio) {
      clips.forEach((c, i) => {
        if (c.hasAudio) return;
        silenceInput.set(i, clips.length + silenceInput.size);
        args.push('-f', 'lavfi', '-t', String(c.durationSec), '-i', 'anullsrc=r=48000:cl=stereo');
      });
    }
    const trackInput = opts.trackFile ? clips.length + silenceInput.size : null;
    if (opts.trackFile) args.push('-i', opts.trackFile);

    const parts: string[] = [];
    clips.forEach((c, i) => {
      parts.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${opts.fps},format=yuv420p[v${i}]`);
      if (anyAudio) parts.push(`[${c.hasAudio ? i : silenceInput.get(i)}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`);
    });
    parts.push(`${clips.map((_, i) => `[v${i}]${anyAudio ? `[a${i}]` : ''}`).join('')}concat=n=${clips.length}:v=1:a=${anyAudio ? 1 : 0}[cv]${anyAudio ? '[ca]' : ''}`);

    let videoOut = '[cv]';
    if (opts.burn?.cues.length) {
      const textDir = outPath.replace(/\.mp4$/, '.text');
      await mkdir(textDir, { recursive: true });
      const style = STYLES[opts.burn.style];
      const font = style.bold ? boldFontFile : fontFile;
      const size = subtitleFontSize(W, H);
      const pad = style.box ? Math.round(size * 0.28) : 0;
      const lineH = Math.round(size * 1.3) + pad * 2;
      const bottom = Math.round(H * 0.12);
      const draws: string[] = [];
      let n = 0;
      for (const cue of opts.burn.cues) {
        for (const [li, raw] of cue.lines.entries()) {
          const file = `${textDir}/${n++}.txt`;
          await writeFile(file, style.upper ? raw.toUpperCase() : raw);
          const y = H - bottom - (cue.lines.length - li) * lineH + pad;
          const o = [
            ...(font ? [`fontfile='${filterPath(font)}'`] : []),
            `textfile='${filterPath(file)}'`,
            `fontsize=${size}`,
            `fontcolor=${style.color}`,
            'x=(w-text_w)/2',
            `y=${y}`,
            `enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'`,
          ];
          if (style.box) o.push('box=1', `boxcolor=${style.box}`, `boxborderw=${pad}`);
          if (style.border) o.push(`borderw=${Math.max(1, Math.round(size * style.border))}`, 'bordercolor=black@0.9');
          if (style.shadow) o.push('shadowx=0', `shadowy=${Math.max(1, Math.round(size * 0.04))}`, 'shadowcolor=black@0.9');
          draws.push(`drawtext=${o.join(':')}`);
        }
      }
      parts.push(`[cv]${draws.join(',')}[bv]`);
      videoOut = '[bv]';
    }

    args.push('-filter_complex', parts.join(';'), '-map', videoOut);
    if (anyAudio) args.push('-map', '[ca]');
    if (trackInput !== null) args.push('-map', `${trackInput}:s`, '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng');
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p');
    if (anyAudio) args.push('-c:a', 'aac', '-b:a', '160k');
    args.push('-movflags', '+faststart', outPath);

    await withSpan('ffmpeg.render_episode', { clips: clips.length, burned: !!opts.burn }, () =>
      new Promise<void>((resolve, reject) =>
        execFile(ffmpegBinary, args, { maxBuffer: 16 * 1024 * 1024 }, (err, _stdout, stderr) =>
          err ? reject(new Error(`ffmpeg export failed: ${stderr || err.message}`)) : resolve(),
        ),
      ),
    );
    console.log(`[ffmpeg.service.ts] Episode written: ${outPath}`);
    return outPath;
  }
}

/** Characters per subtitle line for a picture this wide at this font size. */
export const subtitleLineChars = (width: number, fontSize: number) => Math.max(16, Math.floor((width * 0.86) / (fontSize * 0.56)));
export const subtitleFontSize = (width: number, height: number) => Math.round(Math.min(width, height) * 0.046);

export interface ClipEncoding {
  video: { codec: string; profile: string; pixelFormat: string; width: number; height: number; fps: string; timebase: string };
  audio: { codec: string; sampleRate: string; channels: string } | null;
  durationSec: number;
  /** Identical keys = clips can be joined without re-encoding. */
  key: string;
}

/** One cue per clip with a subtitle, timed from the clips' real durations. */
function subtitleCues(clips: { durationSec: number; subtitle: string }[]) {
  let t = 0;
  return clips.flatMap((c) => {
    const cue = { start: t, end: t + c.durationSec, text: c.subtitle.trim() };
    t += c.durationSec;
    return cue.text ? [cue] : [];
  });
}
