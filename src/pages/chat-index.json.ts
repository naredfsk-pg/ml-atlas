// Written to dist/ by Astro, then moved to dist-chat/ by the integration in astro.config.mjs.
import type { APIRoute } from 'astro';
import type { ChatIndex } from '../contracts/chat.ts';
import { LOCALES } from '../contracts/core.ts';
import { getCatalog } from '../lessons/catalog.ts';
import { chatSections } from '../lessons/chat-sections.ts';

export const GET: APIRoute = async () => {
  const index: ChatIndex = {
    version: 1,
    sections: (await getCatalog()).flatMap((lesson) =>
      LOCALES.flatMap((locale) => chatSections(lesson.locales[locale])),
    ),
  };
  return Response.json(index);
};
