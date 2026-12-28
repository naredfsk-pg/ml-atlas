import { expect, it } from 'vitest';
import { rank, type SearchIndex, type SearchLesson } from './rank.ts';

function lesson(
  id: string,
  track: SearchLesson['track'],
  th: { title: string; aliases?: string[]; summary?: string; heading?: string },
  en: { title: string; aliases?: string[]; summary?: string; heading?: string },
): SearchLesson {
  const version = (locale: 'th' | 'en', text: typeof th) => ({
    title: text.title,
    aliases: text.aliases ?? [],
    summary: text.summary ?? '',
    url: `/${locale}/lessons/${id}/`,
    headings: text.heading ? [{ anchor: 'part', text: text.heading }] : [],
  });
  return { id, track, order: 1, locales: { th: version('th', th), en: version('en', en) } };
}

const index: SearchIndex = {
  version: 1,
  lessons: [
    lesson('summary-hit', 'ml', { title: 'ก' }, { title: 'A', summary: 'about attn here' }),
    lesson('heading-hit', 'ml', { title: 'ข', heading: 'หัวข้อ ATTN' }, { title: 'B', heading: 'ATTN part' }),
    lesson('contains', 'ml', { title: 'ค' }, { title: 'cross-attn' }),
    lesson('prefix', 'ml', { title: 'ง' }, { title: 'attn masks' }),
    lesson('attention', 'llm', { title: 'กลไกความสนใจ', aliases: ['ATTN'] }, { title: 'Attention' }),
    lesson('dot', 'ml', { title: 'ผลคูณจุด', summary: 'นำมาคำนวณ' }, { title: 'Dot product' }),
  ],
};

const ids = (query: string) => rank(index, query, 'en').map((result) => [result.lessonId, result.tier]);

it('orders by tier: exact, prefix, substring, heading, summary', () => {
  expect(ids('ATTN')).toEqual([
    ['attention', 1],
    ['prefix', 2],
    ['contains', 3],
    ['heading-hit', 4],
    ['summary-hit', 5],
  ]);
});

it('finds Thai text from either locale and answers in the current one', () => {
  expect(ids('ผลคูณ')).toEqual([['dot', 2]]);
  expect(rank(index, 'สนใจ', 'en')[0]).toMatchObject({ lessonId: 'attention', url: '/en/lessons/attention/' });
});

it('normalizes sara am on both sides', () => {
  expect(ids('คำนวณ')).toEqual([['dot', 5]]);
  expect(ids('คํานวณ'.normalize('NFD'))).toEqual([['dot', 5]]);
});

it('links a heading match to the anchor with the current locale text', () => {
  const [result] = rank(index, 'หัวข้อ', 'en');
  expect(result).toMatchObject({ tier: 4, url: '/en/lessons/heading-hit/#part', heading: 'ATTN part' });
});

it('returns nothing for an empty or unmatched query', () => {
  expect(rank(index, '   ', 'th')).toEqual([]);
  expect(rank(index, 'zzqx', 'th')).toEqual([]);
});

it('names the alias only when no title matched as well', () => {
  expect(rank(index, 'ATTN', 'en')[0]).toMatchObject({ lessonId: 'attention', alias: 'ATTN' });
  expect(rank(index, 'Attention', 'en')[0]).toMatchObject({ lessonId: 'attention', alias: null });
  expect(rank(index, 'attn masks', 'en')[0]).toMatchObject({ lessonId: 'prefix', alias: null });
});
