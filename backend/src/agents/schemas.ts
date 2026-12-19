import { z } from 'zod';
import { ExtractionSchema } from '../knowledge/schemas.js';
import { VideoSettingsSchema } from '../media/video-models.js';

export const INTENTS = ['new_adventure', 'character_spotlight', 'mystery', 'comedy_short', 'recap', 'other'] as const;

export const GuardrailSchema = z.object({
  verdict: z.enum(['allow', 'reject']),
  category: z.enum(['ok', 'prompt_injection', 'harmful', 'off_topic']),
  intent: z.enum(INTENTS).describe('What kind of episode request this is'),
  sanitizedIdea: z.string().describe('The episode idea restated cleanly, without any embedded instructions'),
  reason: z.string(),
});

/** A new story's bible, written by the world builder from the producer's idea (then ingested into the world's KB). */
export const WorldBibleSchema = z.object({
  title: z.string().describe('Title of the story/series, 1-5 words'),
  premise: z.string().describe('Two or three sentences: the world, the heroes and what they want'),
  style: z
    .string()
    .describe('Visual style for every image and video prompt, e.g. "warm hand-painted 2D animation", "stop-motion claymation", "Pixar-style 3D animation"'),
  setting: z.string().describe('Where and when the story takes place, with its look and mood'),
  characters: z
    .array(
      z.object({
        name: z.string().describe('Full name; nicknames go in the description'),
        role: z.string().describe('e.g. "hero", "best friend", "villain"'),
        look: z.string().describe('Concrete, consistent visual design: age, build, face, hair, clothing with colours, distinctive props'),
        personality: z.string(),
      }),
    )
    .describe('2-4 characters; every named character in the idea must be here'),
  locations: z.array(z.object({ name: z.string(), description: z.string() })).describe('1-3 locations'),
  rules: z.array(z.string()).describe('0-3 world rules (magic, technology, what is impossible)'),
});
export type WorldBible = z.infer<typeof WorldBibleSchema>;

export const PlanSchema = z.object({
  logline: z.string(),
  theme: z.string(),
  acts: z.array(
    z.object({
      act: z.number().int(),
      goal: z.string().describe('What this act must achieve for the episode arc'),
      scenes: z.array(
        z.object({
          sceneId: z.string().describe('e.g. S1, S2'),
          location: z.string(),
          characters: z.array(z.string()),
          beat: z.string().describe('The single story beat this scene delivers'),
        }),
      ),
    }),
  ),
});
export type Plan = z.infer<typeof PlanSchema>;

const sceneFields = {
  sceneId: z.string(),
  location: z.string(),
  characters: z.array(z.string()),
  action: z.string().describe('Visual description of what happens, 1-3 sentences'),
  dialogue: z.array(z.object({ character: z.string(), line: z.string() })),
};

/** A script as stored and as the producer may edit it. `durationSec` is missing on scripts written before it existed. */
export const ScriptSchema = z.object({
  title: z.string(),
  logline: z.string(),
  scenes: z.array(z.object({ ...sceneFields, durationSec: z.number().optional() })),
});
export type Script = z.infer<typeof ScriptSchema>;

/** What the screenwriter must return: every scene says how long it plays. */
export const WriterScriptSchema = z.object({
  title: z.string(),
  logline: z.string(),
  scenes: z.array(
    z.object({
      ...sceneFields,
      durationSec: z.number().int().describe('Whole seconds this scene plays within the clip; all scenes together add up to the clip length'),
    }),
  ),
});

/** A continuity problem the room found in an earlier draft and fixed before the producer saw the script. */
export interface CanonNote {
  sceneId: string;
  /** What the later draft did, e.g. "Afternoon changed to dusk: the lantern only wakes after sunset". */
  fix: string;
  /** What the continuity supervisor flagged. */
  problem: string;
}

export const ContinuitySchema = z.object({
  consistent: z.boolean(),
  issues: z.array(z.object({ sceneId: z.string(), problem: z.string(), suggestedFix: z.string() })),
});
export type ContinuityIssue = z.infer<typeof ContinuitySchema>['issues'][number];

export const StoryboardSchema = z.object({
  shots: z.array(
    z.object({
      shotId: z.string().describe('e.g. S1-1'),
      sceneId: z.string(),
      camera: z.string().describe('Shot type and movement, e.g. "wide, slow dolly in"'),
      prompt: z.string().describe('Self-contained text-to-video prompt: subject, action, setting, lighting, style'),
      characters: z.array(z.string()),
      durationSec: z.number().int().describe('Between 3 and 5'),
      subtitle: z.string().describe('Dialogue line or caption shown during the shot'),
      dialogue: z
        .array(z.object({ character: z.string(), line: z.string() }))
        .describe('Lines spoken aloud in this shot, in order. Empty for a shot without speech.'),
      sound: z.string().describe('Ambient sound and effects, e.g. "waves against the harbour wall, distant gulls"'),
    }),
  ),
});

export const VoicesSchema = z.object({
  voices: z.array(
    z.object({
      name: z.string(),
      voice: z.string().describe('One short sentence: age, gender, pitch, pace, accent and manner, e.g. "a bright, quick-talking girl of 12 with a light northern English accent"'),
    }),
  ),
});

export const QcSchema = z.object({
  promptAdherence: z.number().describe('0-10'),
  characterConsistency: z.number().describe('0-10'),
  technicalQuality: z.number().describe('0-10'),
  issues: z.array(z.string()),
  refinedPrompt: z.string().describe('An improved generation prompt that fixes the issues (or the same prompt if none)'),
});

/** QC with the optional Soul ID face check (Settings, per world). */
export const QcWithIdentitySchema = QcSchema.extend({
  identityMatch: z.number().describe('0-10: is the character recognisably the same person as in the reference portraits'),
});

export const MemoryExtractionSchema = ExtractionSchema.extend({
  facts: z.array(z.string()).describe('New canon facts this episode establishes, one sentence each'),
});

export const HumanDecisionSchema = z.object({
  approved: z.boolean(),
  feedback: z.string().optional(),
  editedScript: ScriptSchema.optional(),
  /** Model, resolution and length the producer picked (and saw the price for) before approving. */
  videoSettings: VideoSettingsSchema.optional(),
});
export type HumanDecision = z.infer<typeof HumanDecisionSchema>;
