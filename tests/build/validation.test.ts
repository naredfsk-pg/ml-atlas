import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { findLessonFile } from '../support/content.ts';
import { buildProject, createProjectCopy, editLesson, removeProjectCopy, replaceRelations } from './project.ts';

const TIMEOUT = { timeout: 240_000 };

async function withProject(run: (root: string) => Promise<void>): Promise<void> {
  const root = createProjectCopy();
  try {
    await run(root);
  } finally {
    removeProjectCopy(root);
  }
}

async function expectBuildFailure(root: string, ...expected: (string | RegExp)[]): Promise<void> {
  const { exitCode, output } = await buildProject(root);
  expect(exitCode, output).not.toBe(0);
  for (const text of expected) {
    if (typeof text === 'string') expect(output).toContain(text);
    else expect(output).toMatch(text);
  }
}

describe('content validation in a real build', () => {
  // Without this control, every failure below could be caused by a build that never works.
  test('AC-05 control: the unmodified copy builds', TIMEOUT, () =>
    withProject(async (root) => {
      const { exitCode, output } = await buildProject(root);
      expect(exitCode, output).toBe(0);
      expect(existsSync(join(root, 'dist/th/lessons/attention/index.html'))).toBe(true);
    }),
  );

  test('AC-05 a duplicate id names both files', TIMEOUT, () =>
    withProject(async (root) => {
      const original = findLessonFile(root, 'attention', 'th');
      const copy = original.replace('.th.md', '-copy.th.md');
      writeFileSync(
        join(root, copy),
        readFileSync(join(root, original), 'utf8').replace(/^slug:.*$/m, 'slug: attention-copy'),
      );
      await expectBuildFailure(root, /\[ml-atlas\] DUPLICATE_ID_LOCALE file=\S+ id=attention:/, original, copy);
    }),
  );

  test('AC-05 a broken relation names the file and the missing target', TIMEOUT, () =>
    withProject(async (root) => {
      const files = (['th', 'en'] as const).map((locale) =>
        editLesson(root, 'attention', locale, (source) => source.replace(/(target:\s*)dot-product\b/, '$1no-such-lesson')),
      );
      await expectBuildFailure(
        root,
        ...files.map((file) =>
          `[ml-atlas] RELATION_TARGET_MISSING file=${file} id=attention: relation target "no-such-lesson" does not exist`),
      );
    }),
  );

  test('AC-05 a prerequisite cycle names every lesson in it', TIMEOUT, () =>
    withProject(async (root) => {
      for (const locale of ['th', 'en'] as const) {
        editLesson(root, 'dot-product', locale, (source) =>
          replaceRelations(source, ['  - type: prerequisite', '    target: transformer', '    reason: cycle probe']));
      }
      const { exitCode, output } = await buildProject(root);
      expect(exitCode, output).not.toBe(0);
      const cycle = output.split('\n').find((line) => line.includes('[ml-atlas] PREREQUISITE_CYCLE'));
      for (const id of ['dot-product', 'attention', 'transformer']) expect(cycle, output).toContain(id);
    }),
  );

  test('AC-05 a prerequisite on a draft lesson fails', TIMEOUT, () =>
    withProject(async (root) => {
      for (const locale of ['th', 'en'] as const) {
        editLesson(root, 'dot-product', locale, (source) =>
          replaceRelations(source, ['  - type: prerequisite', '    target: lora', '    reason: draft probe']));
      }
      await expectBuildFailure(root, /\[ml-atlas\] RELATION_TARGET_DRAFT file=\S+ id=dot-product: relation target "lora"/);
    }),
  );

  test('AC-05 an unknown visualization names the lesson and the visualization', TIMEOUT, () =>
    withProject(async (root) => {
      const file = editLesson(root, 'attention', 'th', (source) =>
        source.replace('::visualization{id="weighted-sum"}', '::visualization{id="nope"}'));
      await expectBuildFailure(
        root, `[ml-atlas] VIZ_UNKNOWN file=${file} id=attention: unknown visualization "nope"`,
      );
    }),
  );

  test('AC-05 raw script, script URLs and broken links are all reported in one run', TIMEOUT, () =>
    withProject(async (root) => {
      const file = editLesson(root, 'attention', 'en', (source) =>
        `${source}\n\n<script>alert(1)</script>\n\n[run](javascript:alert(1))\n\n[gone](/en/lessons/no-such-lesson/)\n`);
      await expectBuildFailure(
        root,
        `[ml-atlas] RAW_HTML file=${file} id=attention:`,
        `[ml-atlas] UNSAFE_URL file=${file} id=attention:`,
        `[ml-atlas] LINK_BROKEN file=${file} id=attention:`,
        /\[ml-atlas\] content validation failed: 3 issue\(s\)/,
      );
    }),
  );

  for (const [missing, kept] of [['en', 'th'], ['th', 'en']] as const) {
    test(`AC-16 a published lesson without "${missing}" names the id and locale, and passes once restored`, TIMEOUT, () =>
      withProject(async (root) => {
        const removed = findLessonFile(root, 'attention', missing);
        const remaining = findLessonFile(root, 'attention', kept);
        const backup = join(root, 'removed-lesson.bak');
        copyFileSync(join(root, removed), backup);
        rmSync(join(root, removed));
        await expectBuildFailure(
          root,
          `[ml-atlas] LOCALE_PAIR_INCOMPLETE file=${remaining} id=attention: missing published locale "${missing}"`,
        );

        copyFileSync(backup, join(root, removed));
        const restored = await buildProject(root);
        expect(restored.exitCode, restored.output).toBe(0);
      }),
    );
  }

  test('AC-16 a draft counterpart counts as missing', TIMEOUT, () =>
    withProject(async (root) => {
      editLesson(root, 'attention', 'en', (source) => source.replace(/^status:\s*published\s*$/m, 'status: draft'));
      await expectBuildFailure(
        root,
        /LOCALE_PAIR_INCOMPLETE file=\S+\.th\.md id=attention: missing published locale "en"/,
      );
    }),
  );
});
