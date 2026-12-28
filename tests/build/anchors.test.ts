// Contract section 4: a heading anchor must not collide with an id the pages already use.
import { describe, expect, test } from 'vitest';
import { validate } from '../../src/lessons/validate.ts';

const issuesFor = (anchor: string) =>
  validate(
    [{
      filePath: 'src/content/lessons/llm/example.th.md',
      data: {
        id: 'example', slug: 'example', locale: 'th', title: 'ตัวอย่าง', summary: 'สรุป', track: 'llm', order: 9,
        status: 'draft',
      },
      body: `## หัวข้อ {#${anchor}}\n`,
    }],
    { visualizations: {}, publicFiles: new Set() },
  );

describe('reserved anchors', () => {
  test('AC-05 control: an ordinary anchor is accepted', () => {
    expect(issuesFor('overview')).toEqual([]);
  });

  for (const anchor of ['content', 'site-nav', 'chat-panel']) {
    test(`AC-05 the anchor "${anchor}" is rejected because a page already uses that id`, () => {
      expect(issuesFor(anchor)).toMatchObject([{ code: 'ANCHOR_INVALID', detail: expect.stringContaining(anchor) }]);
    });
  }
});
