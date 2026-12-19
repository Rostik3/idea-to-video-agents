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
