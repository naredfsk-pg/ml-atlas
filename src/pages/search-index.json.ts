import type { APIRoute } from 'astro';
import { LOCALES } from '../contracts/core.ts';
import { lessonPath } from '../i18n/paths.ts';
import { getCatalog } from '../lessons/catalog.ts';
import type { SearchIndex, SearchLesson } from '../search/rank.ts';

export const GET: APIRoute = async () => {
  const index: SearchIndex = {
    version: 1,
    lessons: (await getCatalog()).map(({ id, track, order, locales }) => ({
      id,
      track,
      order,
      locales: Object.fromEntries(
        LOCALES.map((locale) => {
          const { title, summary, aliases, slug, headings } = locales[locale];
          return [
            locale,
            {
              title,
              summary,
              aliases,
              url: lessonPath(locale, slug),
              headings: headings.map(({ anchor, text }) => ({ anchor, text })),
            },
          ];
        }),
      ) as SearchLesson['locales'],
    })),
  };
  return Response.json(index);
};
