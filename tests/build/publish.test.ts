// One build of the fixtures plus one new lesson pair; the tests only read its output.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ChatIndex } from '../../src/contracts/chat.ts';
import type { Locale } from '../../src/contracts/core.ts';
import { buildProject, createProjectCopy, listFiles, removeProjectCopy } from './project.ts';

const CANARY = 'canary-secret-5f1c9a';
const NEW_LESSON = {
  th: { slug: 'zeta-probe-th', title: 'บทเรียนทดสอบซีตา', section: 'ส่วนทดสอบ' },
  en: { slug: 'zeta-probe', title: 'Zeta probe lesson', section: 'Probe section' },
} as const;

interface SearchIndexFile {
  lessons: { id: string; locales: Record<Locale, { url: string; headings: { anchor: string; text: string }[] }> }[];
}

let root = '';
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const lessonUrl = (locale: Locale): string => `/${locale}/lessons/${NEW_LESSON[locale].slug}/`;

beforeAll(async () => {
  root = createProjectCopy();
  mkdirSync(join(root, 'src/content/lessons/deep-learning'), { recursive: true });
  for (const locale of ['th', 'en'] as const) {
    const { slug, title, section } = NEW_LESSON[locale];
    writeFileSync(
      join(root, `src/content/lessons/deep-learning/zeta-probe.${locale}.md`),
      `---\nid: zeta-probe\nslug: ${slug}\nlocale: ${locale}\ntitle: ${title}\nsummary: ${title} summary\n` +
        `track: deep-learning\norder: 1\nstatus: published\n---\n\nIntro.\n\n## ${section} {#probe}\n\nBody at 10:30.\n`,
    );
  }
  const { exitCode, output } = await buildProject(root, { CHAT_API_KEY: CANARY, OMNIROUTE_API_KEY: CANARY });
  if (exitCode !== 0) throw new Error(`build failed with exit ${exitCode}\n${output}`);
}, 240_000);

afterAll(() => {
  if (root) removeProjectCopy(root);
});

describe('build output', () => {
  test('AC-09 a new lesson pair gets its own page in both languages', () => {
    for (const locale of ['th', 'en'] as const) {
      const html = read(`dist${lessonUrl(locale)}index.html`);
      expect(html).toContain(NEW_LESSON[locale].title);
      expect(html).toContain('id="probe"');
      expect(html).toContain('10:30');
    }
  });

  test('AC-09 a new lesson appears on its track page, which stops being empty', () => {
    for (const locale of ['th', 'en'] as const) {
      const html = read(`dist/${locale}/learn/deep-learning/index.html`);
      expect(html).toContain(`href="${lessonUrl(locale)}"`);
      expect(html).not.toContain('data-testid="track-empty"');
    }
  });

  test('AC-09 a new lesson appears in the search index with its headings', () => {
    const index = JSON.parse(read('dist/search-index.json')) as SearchIndexFile;
    const lesson = index.lessons.find((candidate) => candidate.id === 'zeta-probe');
    for (const locale of ['th', 'en'] as const) {
      expect(lesson?.locales[locale].url).toBe(lessonUrl(locale));
      expect(lesson?.locales[locale].headings).toEqual([{ anchor: 'probe', text: NEW_LESSON[locale].section }]);
    }
  });

  test('AC-09 the draft lesson has no page and no search entry', () => {
    expect(existsSync(join(root, 'dist/th/lessons/lora'))).toBe(false);
    const index = JSON.parse(read('dist/search-index.json')) as SearchIndexFile;
    expect(index.lessons.map((lesson) => lesson.id).sort()).toEqual(
      ['attention', 'dot-product', 'transformer', 'zeta-probe'],
    );
  });

  test('AC-13 the public build contains no chat index', () => {
    expect(listFiles(join(root, 'dist')).filter((file) => /chat-index/i.test(file))).toEqual([]);
    expect(existsSync(join(root, 'dist-chat/chat-index.json'))).toBe(true);
  });

  test('AC-13 no chat secret reaches any build output', () => {
    for (const directory of ['dist', 'dist-chat']) {
      const leaking = listFiles(join(root, directory)).filter((file) => read(`${directory}/${file}`).includes(CANARY));
      expect(leaking).toEqual([]);
    }
  });

  test('AC-09 the chat index covers the new lesson and only published lessons', () => {
    const { sections } = JSON.parse(read('dist-chat/chat-index.json')) as ChatIndex;
    expect([...new Set(sections.map((section) => section.lessonId))].sort()).toEqual(
      ['attention', 'dot-product', 'transformer', 'zeta-probe'],
    );
    const added = sections.filter((section) => section.lessonId === 'zeta-probe' && section.locale === 'en');
    expect(added.map((section) => section.anchor)).toEqual([null, 'probe']);
    expect(added[0]?.text.startsWith(`${NEW_LESSON.en.title} summary`)).toBe(true);
    expect(sections.filter((section) => section.text.includes('::visualization'))).toEqual([]);
  });

  test('AC-11 every chat source URL points to a built page and an existing anchor', () => {
    const { sections } = JSON.parse(read('dist-chat/chat-index.json')) as ChatIndex;
    expect(sections.some((section) => section.anchor !== null)).toBe(true);
    for (const { url, anchor, locale } of sections) {
      const [path = '', hash] = url.split('#');
      expect(path.startsWith(`/${locale}/lessons/`), url).toBe(true);
      expect(hash ?? null, url).toBe(anchor);
      const html = read(`dist${path}index.html`);
      if (anchor !== null) expect(html, url).toContain(`id="${anchor}"`);
    }
  });
});
