// Real `astro build` runs on a temporary copy, so the shared workspace content is never edited.
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { REPO_ROOT, findLessonFile } from '../support/content.ts';
import type { Locale } from '../../src/contracts/core.ts';

const NOT_COPIED = new Set([
  'node_modules', 'dist', 'dist-chat', '.cache', '.astro', '.git', '.agent-team', 'test-results', 'playwright-report',
]);

export interface BuildResult { exitCode: number; output: string }

export function createProjectCopy(): string {
  const root = mkdtempSync(join(tmpdir(), 'ml-atlas-build-'));
  cpSync(REPO_ROOT, root, {
    recursive: true,
    filter: (source) => {
      const top = relative(REPO_ROOT, source).split(sep)[0] ?? '';
      return !NOT_COPIED.has(top) && !top.startsWith('.env');
    },
  });
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}

export const removeProjectCopy = (root: string): void => rmSync(root, { recursive: true, force: true });

export function buildProject(root: string, extraEnv: Record<string, string> = {}): Promise<BuildResult> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(CHAT_|OMNIROUTE_)/.test(key)),
  );
  return new Promise((resolve) => {
    execFile(
      'npm',
      ['run', 'build'],
      {
        cwd: root,
        env: { ...env, ASTRO_TELEMETRY_DISABLED: '1', FORCE_COLOR: '0', ...extraEnv },
        timeout: 180_000,
        maxBuffer: 20 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const exitCode = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
        resolve({ exitCode, output: stripVTControlCharacters(`${stdout}\n${stderr}`) });
      },
    );
  });
}

/** Rewrite a lesson file and fail loudly if the edit did not change anything. */
export function editLesson(root: string, id: string, locale: Locale, edit: (source: string) => string): string {
  const file = findLessonFile(root, id, locale);
  const source = readFileSync(join(root, file), 'utf8');
  const edited = edit(source);
  if (edited === source) throw new Error(`edit did not change ${file}`);
  writeFileSync(join(root, file), edited);
  return file;
}

export function replaceRelations(source: string, relations: readonly string[]): string {
  const [, frontMatter, ...body] = source.split(/^---[ \t]*$/m);
  if (frontMatter === undefined) throw new Error('lesson has no front matter');
  const withoutRelations = frontMatter.replace(/^relations:.*\n(?:[ \t-].*\n)*/m, '').trimEnd();
  return ['', `${withoutRelations}\nrelations:\n${relations.join('\n')}\n`, ...body].join('---');
}

/** Every file below `directory`, as forward-slash paths relative to it. */
export function listFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'));
}
