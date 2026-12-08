import { z } from 'zod';

export const ENTITY_TYPES = ['character', 'location', 'object', 'organization', 'event', 'rule'] as const;

export const ExtractionSchema = z.object({
  entities: z.array(
    z.object({
      name: z.string().describe('Most complete proper name'),
      type: z.enum(ENTITY_TYPES),
      description: z.string().describe('One or two sentences; for characters include visual appearance'),
      aliases: z.array(z.string()).describe('Nicknames, short names, titles used for the same entity'),
    }),
  ),
  relations: z.array(
    z.object({
      source: z.string(),
      relation: z.string().describe('UPPER_SNAKE_CASE verb, e.g. SIBLING_OF, LIVES_IN, OWNS, FEARS'),
      target: z.string(),
    }),
  ),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
