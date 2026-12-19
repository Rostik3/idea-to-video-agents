'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { API, api, type ExportResult } from '@/lib/api';
import { aspect } from '@/lib/format';

type Mode = 'track' | 'burned' | 'both';
type Style = 'clean' | 'bold' | 'boxed' | 'highlight';

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'track', label: 'Track', hint: 'On or off in players' },
  { id: 'burned', label: 'Burned-in', hint: 'Always visible' },
  { id: 'both', label: 'Both', hint: 'Burned-in + track file' },
];

/** The same four looks the server draws (backend/src/media/ffmpeg.service.ts STYLES). */
const STYLES: { id: Style; label: string; css: CSSProperties }[] = [
  { id: 'clean', label: 'Clean', css: { fontWeight: 700, color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.95)' } },
  { id: 'bold', label: 'Bold', css: { fontWeight: 800, color: '#fff', textTransform: 'uppercase', textShadow: '0 2px 0 #000, 0 0 8px rgba(0,0,0,.9)' } },
  { id: 'boxed', label: 'Boxed', css: { fontWeight: 700, color: '#F3F5F4', background: 'rgba(0,0,0,.78)', padding: '2px 7px' } },
  { id: 'highlight', label: 'Highlight', css: { fontWeight: 700, color: '#0A0B0C', background: '#C6F432', padding: '2px 7px' } },
];

const NOTES: Record<Mode, string> = {
  track: 'Subtitles stay off the picture; viewers switch them on.',
  burned: 'Subtitles are part of the picture everywhere it plays.',
  both: 'Burned into the picture, plus a separate file.',
};

const PREFS = 'imastudio.exportPrefs';

/** Downloads a served file under a name of our choosing (a cross-origin <a download> would just open it). */
async function save(url: string, filename: string) {
  const res = await fetch(`${API}${url}`);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/**
 * Export the finished episode: subtitles as a switchable track, burned into the picture in one of four styles, or
 * both; 1080p or 720p; .srt or .vtt. The server joins and renders the file, then the browser downloads it.
 */
export function ExportDialog({
  open,
  onClose,
  runId,
  title,
  sampleLine,
  posterUrl,
  aspectRatio,
}: {
  open: boolean;
  onClose: () => void;
  runId: string;
  title: string;
  /** A line from the episode for the preview; none = the episode has no dialogue. */
  sampleLine: string | null;
  posterUrl?: string;
  aspectRatio?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [subs, setSubs] = useState(true);
  const [mode, setMode] = useState<Mode>('burned');
  const [style, setStyle] = useState<Style>('highlight');
  const [resolution, setResolution] = useState<'1080p' | '720p'>('1080p');
  const [format, setFormat] = useState<'srt' | 'vtt'>('srt');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLines = !!sampleLine;
  const withSubs = subs && hasLines;

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}');
      if (p.mode) setMode(p.mode);
      if (p.style) setStyle(p.style);
      if (p.resolution) setResolution(p.resolution);
      if (p.format) setFormat(p.format);
      if (typeof p.subs === 'boolean') setSubs(p.subs);
    } catch {}
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const name = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'episode';
  const files = !withSubs || mode === 'burned' ? `${name}.mp4` : `${name}.mp4 + ${name}.${format}`;
  const cur = STYLES.find((s) => s.id === style)!;

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      localStorage.setItem(PREFS, JSON.stringify({ subs, mode, style, resolution, format }));
    } catch {}
    try {
      const out = await api<ExportResult>(`/runs/${runId}/export`, {
        method: 'POST',
        body: JSON.stringify({ subtitles: withSubs ? mode : 'off', style, resolution, format }),
      });
      await save(out.video.url, out.video.filename);
      if (out.subtitles) await save(out.subtitles.url, out.subtitles.filename);
      onClose();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const card = (on: boolean, disabled = false) =>
    `flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left ${on ? 'border-accent' : 'border-line'} ${disabled ? 'opacity-45' : 'hover:border-line-strong'}`;
  const seg = (on: boolean) => `rounded-lg px-3 py-1.5 ${on ? 'bg-fg text-on-accent' : 'text-soft hover:text-fg'}`;

  return (
    <dialog
      ref={ref}
      aria-labelledby="export-h"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
      className="m-auto w-[min(860px,calc(100vw-32px))] rounded-[22px] border border-line bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <div className="flex flex-wrap gap-6 p-6">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-5">
          <h2 id="export-h" className="font-display text-2xl font-bold tracking-[-0.02em]">
            Export clip
          </h2>

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-semibold">Subtitles</span>
              <button
                type="button"
                role="switch"
                aria-checked={withSubs}
                aria-label="Subtitles"
                disabled={!hasLines}
                onClick={() => setSubs((v) => !v)}
                className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-40 ${withSubs ? 'bg-accent' : 'bg-line'}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-fg transition-all ${withSubs ? 'left-[22px] bg-on-accent' : 'left-0.5'}`} />
              </button>
            </div>
            {!hasLines && <span className="text-[13px] text-muted">This episode has no dialogue, so there are no subtitles to add.</span>}
            {withSubs && (
              <div role="radiogroup" aria-label="Subtitles as" className="grid grid-cols-3 gap-2">
                {MODES.map((m) => (
                  <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)} className={card(mode === m.id)}>
                    <span className="font-semibold">{m.label}</span>
                    <span className="text-xs text-muted">{m.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {withSubs && (
            <div className="flex flex-col gap-2.5">
              <span className="text-[15px] font-semibold">Burned-in style</span>
              <div role="radiogroup" aria-label="Burned-in style" className="grid grid-cols-4 gap-2">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={style === s.id}
                    disabled={mode === 'track'}
                    onClick={() => setStyle(s.id)}
                    className={`${card(style === s.id && mode !== 'track', mode === 'track')} items-center`}
                  >
                    <span className="grid h-11 w-full place-items-center rounded-lg bg-[#2a3138] text-[13px]">
                      <span style={s.css}>Aa subtitle</span>
                    </span>
                    <span className="mt-1 text-xs font-semibold">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-5">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Resolution</span>
              <div role="group" aria-label="Resolution" className="flex gap-0.5 rounded-[10px] bg-raised p-[3px] text-[13px] font-semibold">
                {(['1080p', '720p'] as const).map((r) => (
                  <button key={r} type="button" aria-pressed={resolution === r} onClick={() => setResolution(r)} className={seg(resolution === r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            {withSubs && mode !== 'burned' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted">Track format</span>
                <div role="group" aria-label="Track format" className="flex gap-0.5 rounded-[10px] bg-raised p-[3px] text-[13px] font-semibold">
                  {(['srt', 'vtt'] as const).map((f) => (
                    <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={seg(format === f)}>
                      .{f}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex w-[260px] max-w-full shrink-0 flex-col gap-2.5">
          <span className="text-xs text-muted">Preview</span>
          <div className="relative w-full overflow-hidden rounded-2xl border border-line bg-screen" style={{ aspectRatio: aspect(aspectRatio) }}>
            {posterUrl &&
              (posterUrl.endsWith('.mp4') ? (
                <video src={`${API}${posterUrl}#t=1`} muted playsInline preload="metadata" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <img src={`${API}${posterUrl}`} alt="" className="absolute inset-0 h-full w-full object-cover" />
              ))}
            {withSubs && mode !== 'track' && sampleLine && (
              <span className="absolute inset-x-3 bottom-[12%] text-center text-[13px] leading-[1.7]">
                <span style={{ ...cur.css, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{sampleLine}</span>
              </span>
            )}
            {withSubs && mode !== 'burned' && (
              <span className="absolute top-2 right-2 rounded-md border border-accent bg-accent px-1.5 text-[10px] font-bold text-on-accent">CC</span>
            )}
          </div>
          <span className="text-[13px] leading-snug text-soft">{withSubs ? NOTES[mode] : 'No subtitles: just the picture and sound.'}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-raised px-6 py-4">
        <span className={`text-[13px] ${error ? 'text-tally-soft' : 'text-muted'}`} role={error ? 'alert' : undefined}>
          {error ?? (busy ? 'Rendering the episode… this takes a few seconds.' : `You get: ${files}`)}
        </span>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl bg-raised px-4 py-2.5 font-semibold disabled:opacity-40">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={download} className="rounded-xl bg-accent px-4 py-2.5 font-bold text-on-accent hover:brightness-110 disabled:opacity-60">
            {busy ? 'Rendering…' : 'Download'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
