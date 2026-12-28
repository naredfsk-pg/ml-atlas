import { z } from 'zod';
import { KEBAB, LOCALES, TRACKS } from '../contracts/core.ts';

const text = z.string().trim().min(1);

export const relationSchema = z.strictObject({
  type: z.enum(['prerequisite', 'related', 'application']),
  target: z.string().regex(KEBAB),
  reason: text.max(300),
});

export const frontMatterSchema = z.strictObject({
  id: z.string().regex(KEBAB),
  slug: z.string().regex(KEBAB),
  locale: z.enum(LOCALES),
  title: text.max(120),
  summary: text.max(300),
  track: z.enum(TRACKS),
  order: z.number().int().nonnegative(),
  status: z.enum(['draft', 'published']),
  aliases: z.array(text.max(80)).default([]),
  relations: z.array(relationSchema).default([]),
});

export type FrontMatter = z.infer<typeof frontMatterSchema>;
export type Relation = z.infer<typeof relationSchema>;
