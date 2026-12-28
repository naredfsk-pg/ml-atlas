// Read-only helpers over the fixture Markdown, shared by the E2E and build suites.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale } from '../../src/contracts/core.ts';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Repo-relative path of the lesson with this id and locale. File names are not part of the contract. */
export function findLessonFile(root: string, id: string, locale: Locale): string {
  const lessons = 'src/content/lessons';
  const match = readdirSync(join(root, lessons), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(`.${locale}.md`))
    .find((file) => new RegExp(`^id:\\s*["']?${id}["']?\\s*$`, 'm').test(readFileSync(join(root, lessons, file), 'utf8')));
  if (!match) throw new Error(`no ${locale} lesson file with id ${id}`);
  return `${lessons}/${match.split('\\').join('/')}`;
}

export function relationReason(fromId: string, type: string, targetId: string, locale: Locale): string {
  const file = findLessonFile(REPO_ROOT, fromId, locale);
  const frontMatter = readFileSync(join(REPO_ROOT, file), 'utf8').split(/^---\s*$/m)[1] ?? '';
  const item = frontMatter
    .split(/^\s*-\s+(?=\{|type:|target:|reason:)/m)
    .find((part) => part.includes(`type: ${type}`) && new RegExp(`target:\\s*${targetId}\\b`).test(part));
  const reason = item?.match(/reason:\s*(.+)/)?.[1];
  if (!reason) throw new Error(`no ${type} -> ${targetId} reason in ${file}`);
  return reason.replace(/\s*\}\s*$/, '').replace(/^["']|["']$/g, '').trim();
}
