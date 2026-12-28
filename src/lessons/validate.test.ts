import { describe, expect, it } from 'vitest';
import type { Locale } from '../contracts/core.ts';
import { formatIssue, validate, type IssueCode, type LessonSource, type ValidationRegistry } from './validate.ts';

const registry: ValidationRegistry = {
  visualizations: {
    flow: { id: 'flow', kind: 'diagram', src: '/d/flow.svg', label: both('flow'), description: both('flow'), hotspots: [] },
    sum: { id: 'sum', kind: 'simulation', label: both('sum'), description: both('sum') },
  },
  publicFiles: new Set(['/d/flow.svg']),
};

function both(text: string) {
  return { th: text, en: text };
}

interface Options {
  data?: Record<string, unknown>;
  body?: string;
  track?: string;
  filePath?: string;
}

function lesson(id: string, locale: Locale, options: Options = {}): LessonSource {
  const track = options.track ?? 'llm';
  return {
    filePath: options.filePath ?? `src/content/lessons/${track}/${id}.${locale}.md`,
    data: {
      id,
      slug: id,
      locale,
      title: id,
      summary: 'summary',
      track,
      order: 1,
      status: 'published',
      ...options.data,
    },
    body: options.body ?? '## Start {#start}\n\ntext',
  };
}

const pair = (id: string, options: Options = {}) => [lesson(id, 'th', options), lesson(id, 'en', options)];
const codes = (sources: LessonSource[]): IssueCode[] => validate(sources, registry).map((issue) => issue.code);
const details = (sources: LessonSource[]) => validate(sources, registry).map((issue) => issue.detail);
const relation = (type: string, target: string) => ({ type, target, reason: 'why' });

it('accepts a complete pair with valid links and visualizations', () => {
  const body = [
    '## Start {#start}',
    '[own](#start) [other](/th/lessons/b/#start) [track](/en/learn/ml/) [search](/th/search/?q=x)',
    '[file](/d/flow.svg) [web](https://example.com) [mail](mailto:a@example.com) ![img](/d/flow.svg)',
    'at 10:30 `<b>`',
    '::visualization{id="flow"}',
    '::visualization{id="sum"}',
  ].join('\n\n');
  expect(validate([...pair('a', { body }), ...pair('b')], registry)).toEqual([]);
});

describe('front matter and files', () => {
  it('reports one FRONTMATTER_INVALID per field and skips cross-file checks for that file', () => {
    const issues = validate([lesson('a', 'th', { data: { title: '', order: -1, extra: 1 } })], registry);
    expect(issues.map((issue) => issue.code)).toEqual(Array(3).fill('FRONTMATTER_INVALID'));
    expect(issues.map((issue) => issue.detail.split(':')[0]).sort()).toEqual(['extra', 'order', 'title']);
    expect(issues[0]?.id).toBe('a');
  });

  it('PATH_MISMATCH', () => {
    const sources = pair('a').map((source) => ({ ...source, filePath: source.filePath.replace('/llm/', '/ml/') }));
    expect(details(sources)).toEqual(Array(2).fill('track "llm" does not match path'));
  });

  it('DUPLICATE_ID_LOCALE and DUPLICATE_SLUG_LOCALE', () => {
    const copy = lesson('a', 'th', { filePath: 'src/content/lessons/llm/z.th.md' });
    expect(codes([...pair('a'), copy])).toEqual(['DUPLICATE_ID_LOCALE', 'DUPLICATE_SLUG_LOCALE']);
  });

  it('LOCALE_PAIR_INCOMPLETE names the lesson and the missing locale', () => {
    const [issue, ...rest] = validate([lesson('a', 'th')], registry);
    expect(rest).toEqual([]);
    expect(formatIssue(issue!)).toBe(
      '[ml-atlas] LOCALE_PAIR_INCOMPLETE file=src/content/lessons/llm/a.th.md id=a: missing published locale "en"',
    );
  });

  it('keeps a single-language draft', () => {
    expect(codes([lesson('a', 'th', { data: { status: 'draft' }, body: 'draft' })])).toEqual([]);
  });

  it('LOCALE_META_MISMATCH', () => {
    const sources = [lesson('a', 'th', { data: { order: 2 } }), lesson('a', 'en')];
    expect(details(sources)).toEqual(['order differs from src/content/lessons/llm/a.en.md']);
  });
});

describe('relations', () => {
  const related = (type: string, target: string) => ({ data: { relations: [relation(type, target)] } });

  it('RELATION_TARGET_MISSING', () => {
    expect(codes(pair('a', related('related', 'nope')))).toEqual(Array(2).fill('RELATION_TARGET_MISSING'));
  });

  it('RELATION_TARGET_DRAFT', () => {
    const draft = lesson('b', 'th', { data: { status: 'draft' }, body: '' });
    expect(codes([...pair('a', related('related', 'b')), draft])).toEqual(Array(2).fill('RELATION_TARGET_DRAFT'));
  });

  it('RELATION_SELF', () => {
    expect(codes(pair('a', related('prerequisite', 'a')))).toEqual(Array(2).fill('RELATION_SELF'));
  });

  it('RELATION_DUPLICATE', () => {
    const options = { data: { relations: [relation('related', 'b'), relation('related', 'b')] } };
    expect(codes([...pair('a', options), ...pair('b')])).toEqual(Array(2).fill('RELATION_DUPLICATE'));
  });

  it('RELATION_SET_MISMATCH', () => {
    const sources = [lesson('a', 'th', related('related', 'b')), lesson('a', 'en'), ...pair('b')];
    expect(details(sources)).toEqual(['relation "related b" missing in src/content/lessons/llm/a.en.md']);
  });

  it('PREREQUISITE_CYCLE is reported once per cycle', () => {
    const sources = [
      ...pair('a', related('prerequisite', 'b')),
      ...pair('b', related('prerequisite', 'c')),
      ...pair('c', related('prerequisite', 'a')),
    ];
    expect(codes(sources)).toEqual(['PREREQUISITE_CYCLE']);
    expect(details(sources)).toEqual(['a -> b -> c -> a']);
  });
});

describe('body', () => {
  const body = (text: string) => codes(pair('a', { body: text }));
  const twice = (code: IssueCode) => [code, code];

  it('HEADING_H1', () => expect(body('# Title {#title}')).toEqual(twice('HEADING_H1')));
  it('ANCHOR_MISSING', () => {
    expect(details(pair('a', { body: '### Sub' }))[0]).toBe('h2/h3 "Sub" needs {#anchor} (body line 1)');
  });
  it('ANCHOR_INVALID', () => expect(body('## T {#Bad_one}')).toEqual(twice('ANCHOR_INVALID')));
  it.each(['content', 'chat-panel', 'sum-errors', 'flow-detail-expanded'])('ANCHOR_INVALID for the reserved id %s', (id) => {
    expect(body(`## T {#${id}}`)).toEqual(twice('ANCHOR_INVALID'));
  });
  it('ANCHOR_DUPLICATE', () => expect(body('## T {#t}\n\n## U {#t}')).toEqual(twice('ANCHOR_DUPLICATE')));
  it('ANCHOR_SET_MISMATCH', () => {
    const sources = [lesson('a', 'th', { body: '## T {#t}' }), lesson('a', 'en', { body: '## T {#u}' })];
    expect(codes(sources)).toEqual(twice('ANCHOR_SET_MISMATCH'));
  });
  it('VIZ_UNKNOWN', () => expect(body('::visualization{id="nope"}')).toEqual(twice('VIZ_UNKNOWN')));
  it('VIZ_BAD_DIRECTIVE', () => {
    expect(body('::visualization')).toEqual(twice('VIZ_BAD_DIRECTIVE'));
    expect(body('::visualization{id="sum" x="1"}')).toEqual(twice('VIZ_BAD_DIRECTIVE'));
    expect(body('::visualization[label]{id="sum"}')).toEqual(twice('VIZ_BAD_DIRECTIVE'));
  });
  it('VIZ_DUPLICATE', () => {
    expect(body('::visualization{id="sum"}\n\n::visualization{id="sum"}')).toEqual(twice('VIZ_DUPLICATE'));
  });
  it('RAW_HTML, including comments', () => {
    expect(body('<!-- note -->')).toEqual(twice('RAW_HTML'));
    expect(body('text <b>bold</b>')).toEqual(Array(4).fill('RAW_HTML'));
  });
  it('UNSAFE_URL', () => {
    expect(body('[x](javascript:alert(1))')).toEqual(twice('UNSAFE_URL'));
    expect(body('![x](https://example.com/a.png)')).toEqual(twice('UNSAFE_URL'));
    expect(body('![x](//example.com/a.png)')).toEqual(twice('UNSAFE_URL'));
    expect(body('![x][r]\n\n[r]: https://example.com/a.png')).toEqual(twice('UNSAFE_URL'));
  });
  it('LINK_BROKEN', () => {
    for (const url of ['./x.md', '#nope', '/th/lessons/nope/', '/th/lessons/a/#nope', '/fr/']) {
      expect(body(`## S {#s}\n\n[x](${url})`), url).toEqual(twice('LINK_BROKEN'));
    }
    expect(body('![x](/missing.png)')).toEqual(twice('LINK_BROKEN'));
  });
});

it('VIZ_ASSET_MISSING points at the registry', () => {
  const [issue] = validate([], { ...registry, publicFiles: new Set() });
  expect(issue).toEqual({
    code: 'VIZ_ASSET_MISSING',
    filePath: 'src/visualizations/meta.ts',
    id: 'flow',
    detail: 'diagram src "/d/flow.svg" not found in public/',
  });
});

it('reports every issue at once, sorted by file then code', () => {
  const issues = validate(pair('a', { body: '# H\n\n<i>x</i>' }), registry);
  const keys = issues.map((issue) => `${issue.filePath} ${issue.code}`);
  expect(keys).toEqual([...keys].sort());
  expect(issues.length).toBeGreaterThan(2);
});
