export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

import { accessToken, goToSignIn } from './supabase';

/** Calls the API as the signed-in user; a 401 (no or expired session) sends the visitor to sign in. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...init?.headers },
    cache: 'no-store',
  });
  if (res.status === 401) goToSignIn();
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** URL for an EventSource stream (it can't send headers, so the token goes in the query string). */
export async function streamUrl(path: string) {
  const token = await accessToken();
  return `${API}${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token ?? '')}`;
}

export interface Me {
  id: string;
  email: string;
  admin: boolean;
  pendingRequests: number;
}

export interface AccessRequest {
  id: string;
  email: string;
  name: string;
  what: string;
  status: 'pending' | 'approved' | 'declined';
  created_at: string;
  decided_at: string | null;
}

export interface QcSettings {
  /** Average score out of 10 a shot needs. */
  threshold: number;
  /** Generations per shot, the first included, before the producer decides. */
  maxAttempts: number;
  soulCheck: boolean;
}

export interface World {
  id: string;
  title: string;
  premise: string;
  style: string;
  episodes: number;
  created_at: string;
  qc: QcSettings;
  /** Raw per-world values; null = the server default. */
  qc_threshold: string | null;
  qc_max_attempts: number | null;
}

export interface RunSummary {
  id: string;
  idea: string;
  world_id: string | null;
  world_title: string | null;
  intent: string | null;
  status: string;
  current_node: string | null;
  final_video: string | null;
  cost_usd: number;
  tokens_in: number;
  tokens_out: number;
  created_at: string;
}

export interface RunEvent {
  id: number;
  runId: string;
  node: string;
  type: 'start' | 'done' | 'retry' | 'error' | 'info' | 'interrupt' | 'status';
  message: string;
  payload?: unknown;
  createdAt: string;
}

export interface Script {
  title: string;
  logline: string;
  scenes: { sceneId: string; location: string; characters: string[]; action: string; dialogue: { character: string; line: string }[] }[];
}

export interface Shot {
  shotId: string;
  sceneId: string;
  camera: string;
  prompt: string;
  characters: string[];
  durationSec: number;
  subtitle: string;
  dialogue?: { character: string; line: string }[];
  sound?: string;
  status: string;
  attempts: number;
  path?: string;
  qc?: {
    score: number;
    promptAdherence: number;
    characterConsistency: number;
    technicalQuality: number;
    issues: string[];
    /** Soul ID face check (when on for the world). */
    identity?: { character: string; score: number; passed: boolean };
  };
  /** Cost of each video generation of this shot; [0] is the original, the rest are regenerations. */
  videoCosts?: number[];
  /** Kept by the producer at shot review although QC didn't pass it. */
  accepted?: boolean;
  history: { attempt: number; prompt: string; score?: number; error?: string }[];
  frame?: { attempt: number; status: 'ready' | 'approved' | 'regenerate' | 'failed'; url?: string; note?: string; character?: string; error?: string };
}

export interface RunDetail {
  run: RunSummary & { error: string | null; updated_at: string };
  /** Insights approved the script and video hasn't started: "Pause and review" can reopen it. */
  canReviewScript: boolean;
  /** The quality check of this run's world. */
  qc: QcSettings;
  nodes: string[];
  next: string[];
  state: {
    world?: { id: string; title: string; premise: string; style: string } | null;
    intent?: string;
    plan?: { logline: string; theme: string; acts: { act: number; goal: string; scenes: { sceneId: string; location: string; beat: string }[] }[] };
    script?: Script | null;
    continuityIssues?: { sceneId: string; problem: string; suggestedFix: string }[];
    rewrites?: number;
    characterSheet?: Record<string, string>;
    voiceSheet?: Record<string, string>;
    shots?: Shot[];
    finalVideo?: string | null;
    autoApproved?: boolean;
    memories?: string[];
    writersRoom?: { from: string; to: string; message: string; payload?: unknown }[];
    videoSettings?: { model: string; aspectRatio: string; resolution: string; durationSec: number; audio: boolean; firstFrames: boolean };
  };
  events: RunEvent[];
}
