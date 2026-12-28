import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

export const collections = {
  lessons: defineCollection({
    loader: glob({
      pattern: '**/*.md',
      base: './src/content/lessons',
      // Without this the front matter `slug` becomes the entry id and the th and en files overwrite each other.
      generateId: ({ entry }) => entry.replace(/\.md$/, ''),
    }),
    // All checks live in validate(), so content errors are reported in one format.
    schema: z.looseObject({}),
  }),
};
