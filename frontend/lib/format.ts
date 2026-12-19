/** Short relative time: "Just now", "12 min ago", "2 h ago", "Yesterday", "3 days ago", then a date. */
export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));
}

/** mm:ss, or h:mm:ss past an hour. */
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

/** 0:07 style timecode for seconds. */
export const timecode = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export const two = (n: number) => String(n).padStart(2, '0');

/** Pipeline node ids in words people understand. */
export const NODE_LABELS: Record<string, string> = {
  guardrail: 'Guardrail',
  world_builder: 'World builder',
  planner: 'Planner',
  writers_room: "Writers' room",
  human_review: 'Script review',
  storyboard: 'Storyboard',
  keyframes: 'Keyframes',
  frame_review: 'Frame review',
  video: 'Video',
  qc: 'QC',
  shot_review: 'Shot review',
  library: 'Library',
  memory_writer: 'Memory',
  run: 'Run',
};

/** CSS aspect-ratio for a "9:16" setting. */
export const aspect = (ratio?: string) => (ratio ?? '9:16').replace(':', ' / ');

/** "EP 04"; null when the run has no world yet. */
export const epLabel = (episode: number | null | undefined) => (episode ? `EP ${two(episode)}` : null);

/** "EP 04 · Tide clock", "EP 05 · untitled". */
export const episodeLine = (r: { episode: number | null; title: string | null }) =>
  [epLabel(r.episode), r.title ?? 'untitled'].filter(Boolean).join(' · ');

/**
 * Where each scene sits in a clip of `total` seconds: the screenwriter's lengths scaled to the clip, or for older
 * scripts an estimate from the dialogue (2.5 words a second, plus 2 s of action). Whole seconds adding up to `total`.
 * Same as sceneTimes in backend/src/agents/audio.ts.
 */
export function sceneTimes(scenes: { durationSec?: number; dialogue: { line: string }[] }[], total: number) {
  if (!scenes.length) return [];
  const weights = scenes.map((s) =>
    s.durationSec && s.durationSec > 0 ? s.durationSec : 2 + s.dialogue.reduce((n, d) => n + d.line.split(/\s+/).filter(Boolean).length, 0) / 2.5,
  );
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w / sum) * total);
  const whole = exact.map((x) => Math.max(1, Math.floor(x)));
  let left = Math.round(total) - whole.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) whole[order[k][1]]++;
  for (let i = whole.length - 1; left < 0 && i >= 0; i--) if (whole[i] > 1) (whole[i]--, left++);
  let t = 0;
  return whole.map((d) => {
    const at = t;
    t += d;
    return { start: at, durationSec: d };
  });
}
