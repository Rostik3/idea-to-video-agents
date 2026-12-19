import { Annotation } from '@langchain/langgraph';
import type { CanonNote, ContinuityIssue, Plan, Script } from './schemas.js';
import { defaultVideoSettings, type VideoSettings } from '../media/video-models.js';

export type ShotStatus = 'pending' | 'generated' | 'regenerate' | 'approved' | 'needs_review' | 'failed';

/** QC's optional Soul ID face check: does the character in the shot look like their reference portraits? */
export interface IdentityCheck {
  character: string;
  /** 0-10 */
  score: number;
  passed: boolean;
}

export interface Shot {
  shotId: string;
  sceneId: string;
  camera: string;
  prompt: string;
  characters: string[];
  durationSec: number;
  subtitle: string;
  /** Spoken lines; with audio on they're written into the video prompt and voiced (and lip-synced) by the model. */
  dialogue?: { character: string; line: string }[];
  /** Ambient sound / effects for the model's built-in audio. */
  sound?: string;
  seed: number;
  status: ShotStatus;
  attempts: number;
  path?: string;
  qc?: { score: number; promptAdherence: number; characterConsistency: number; technicalQuality: number; issues: string[]; identity?: IdentityCheck };
  /** What each video generation of this shot cost (USD), in order; the first is the original, the rest are regenerations. */
  videoCosts?: number[];
  /** The producer kept this shot at shot review although it didn't pass QC. */
  accepted?: boolean;
  history: { attempt: number; prompt: string; score?: number; error?: string }[];
  /** Still first frame the clip is animated from (when first frames are on). */
  frame?: ShotFrame;
}

export interface ShotFrame {
  attempt: number;
  status: 'ready' | 'approved' | 'regenerate' | 'failed';
  /** Local file + its /media URL for the UI. */
  path?: string;
  url?: string;
  /** Higgsfield-hosted copy the image-to-video request points at. */
  remoteUrl?: string;
  /** Producer's note when asking for a new version; added to the next frame prompt. */
  note?: string;
  /** Soul ID character the frame was drawn as, if any. */
  character?: string;
  error?: string;
}

/** The story world a run belongs to: its KB, memory and characters are the only canon agents may use. */
export interface StoryWorld {
  id: string;
  title: string;
  premise: string;
  /** Visual style for every image and video prompt. */
  style: string;
}

/** One message in the writers room: supervisor <-> sub-agent traffic, shown in the UI. */
export interface RoomTurn {
  from: string;
  to: string;
  message: string;
  payload?: unknown;
}

/** Graph state - checkpointed to Postgres after every node, so runs survive restarts. */
export const EpisodeState = Annotation.Root({
  runId: Annotation<string>,
  idea: Annotation<string>,
  /** null until the world builder has created a new story's world. */
  world: Annotation<StoryWorld | null>,
  intent: Annotation<string>,
  rejected: Annotation<string | null>,
  memories: Annotation<string[]>,
  plan: Annotation<Plan | null>,
  research: Annotation<string>,
  script: Annotation<Script | null>,
  continuityIssues: Annotation<ContinuityIssue[]>,
  /** Continuity problems fixed between drafts, shown in green on the script review. Missing on older runs. */
  canonNotes: Annotation<CanonNote[]>,
  rewrites: Annotation<number>,
  writersRoom: Annotation<RoomTurn[]>,
  humanFeedback: Annotation<string | null>,
  approved: Annotation<boolean>,
  autoApproved: Annotation<boolean>,
  characterSheet: Annotation<Record<string, string>>,
  /** Canonical voice per speaking character (from the Characters page, or written once by the storyboard). */
  voiceSheet: Annotation<Record<string, string>>,
  /** Fixed when the run starts, so every shot (and every QC regeneration) uses the same model and shape. */
  videoSettings: Annotation<VideoSettings>,
  shots: Annotation<Shot[]>,
  finalVideo: Annotation<string | null>,
});

export type State = typeof EpisodeState.State;
export type Update = typeof EpisodeState.Update;

/** `world` null = a new story: the world builder creates its world from the idea. */
export const initialState = (runId: string, idea: string, videoSettings: VideoSettings = defaultVideoSettings(), world: StoryWorld | null = null): Update => ({
  runId,
  idea,
  world,
  intent: 'other',
  rejected: null,
  memories: [],
  plan: null,
  research: '',
  script: null,
  continuityIssues: [],
  canonNotes: [],
  rewrites: 0,
  writersRoom: [],
  humanFeedback: null,
  approved: false,
  autoApproved: false,
  characterSheet: {},
  voiceSheet: {},
  videoSettings,
  shots: [],
  finalVideo: null,
});

/** Runs checkpointed before worlds existed all belong to the seeded series. */
export const worldOf = (state: Pick<State, 'world'>): StoryWorld =>
  state.world ?? { id: 'lantern-keepers', title: 'The Lantern Keepers', premise: '', style: 'warm hand-painted 2D animation' };
