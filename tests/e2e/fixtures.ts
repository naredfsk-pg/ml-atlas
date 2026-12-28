// Fixture lessons and values copied from docs/contracts.md sections 6 and 12.
import type { Locale, Track } from '../../src/contracts/core.ts';

export interface FixtureLesson {
  readonly id: string;
  readonly track: Track;
  readonly slug: Record<Locale, string>;
  readonly title: Record<Locale, string>;
}

export const DOT_PRODUCT: FixtureLesson = {
  id: 'dot-product',
  track: 'ml',
  slug: { th: 'dot-product-th', en: 'dot-product' },
  title: { th: 'ผลคูณจุด', en: 'Dot product' },
};
export const ATTENTION: FixtureLesson = {
  id: 'attention',
  track: 'llm',
  slug: { th: 'attention', en: 'attention' },
  title: { th: 'กลไกความสนใจ', en: 'Attention' },
};
export const TRANSFORMER: FixtureLesson = {
  id: 'transformer',
  track: 'llm',
  slug: { th: 'transformer', en: 'transformer' },
  title: { th: 'ทรานส์ฟอร์เมอร์', en: 'Transformer' },
};

export const lessonPath = (lesson: FixtureLesson, locale: Locale): string =>
  `/${locale}/lessons/${lesson.slug[locale]}/`;

export const other = (locale: Locale): Locale => (locale === 'th' ? 'en' : 'th');

export const STEP_NAMES: Record<Locale, readonly [string, string, string]> = {
  th: ['ค่าขาเข้า', 'คูณน้ำหนัก', 'รวมผล'],
  en: ['Inputs', 'Multiply', 'Sum'],
};
export const DEFAULT_INPUTS: Readonly<Record<string, string>> = {
  x1: '1', x2: '2', x3: '3', w1: '0.2', w2: '0.3', w3: '0.5',
};

export const CHAT_OPEN_LABEL: Record<Locale, string> = { th: 'ถามผู้ช่วย', en: 'Ask assistant' };
export const ASK_STEP_LABEL: Record<Locale, string> = { th: 'ถามขั้นนี้', en: 'Ask about this step' };

export const THAI = /[฀-๿]/;

export interface PageType {
  readonly name: string;
  readonly path: string;
  readonly status: 200 | 404;
  /** testid that proves the page really rendered its content. */
  readonly ready: string;
}

export const pageTypes = (locale: Locale): readonly PageType[] => [
  { name: 'home', path: `/${locale}/`, status: 200, ready: 'track-link' },
  { name: 'track with lessons', path: `/${locale}/learn/llm/`, status: 200, ready: 'lesson-link' },
  { name: 'empty track', path: `/${locale}/learn/deep-learning/`, status: 200, ready: 'track-empty' },
  { name: 'lesson with visualizations', path: lessonPath(ATTENTION, locale), status: 200, ready: 'lesson-title' },
  { name: 'text lesson', path: lessonPath(DOT_PRODUCT, locale), status: 200, ready: 'lesson-title' },
  { name: 'search results', path: `/${locale}/search/?q=ATTN`, status: 200, ready: 'search-result' },
  { name: 'search empty', path: `/${locale}/search/?q=zzqx`, status: 200, ready: 'search-empty' },
  { name: 'not found', path: `/${locale}/lessons/no-such-lesson/`, status: 404, ready: 'not-found' },
];
