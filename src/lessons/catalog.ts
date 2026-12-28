// The single entry point to lesson content: pages and both indexes read from here, so none of them can
// be built from content that did not pass validation.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getCollection, type CollectionEntry } from 'astro:content';
import { LOCALES, TRACKS, type Locale, type Track } from '../contracts/core.ts';
import { visualizations } from '../visualizations/meta.ts';
import { parseLesson, sectionHeadings } from './markdown.ts';
import { frontMatterSchema, type FrontMatter } from './schema.ts';
import { formatIssue, validate, type LessonSource } from './validate.ts';

export interface LessonDoc extends FrontMatter {
  body: string;
  headings: { depth: number; anchor: string; text: string }[];
  entry: CollectionEntry<'lessons'>;
}

/** A published lesson with both language versions. */
export interface Lesson {
  id: string;
  track: Track;
  order: number;
  locales: Record<Locale, LessonDoc>;
}

let cached: Promise<readonly Lesson[]> | undefined;

export function getCatalog(): Promise<readonly Lesson[]> {
  // The dev server must see content edits, so only production builds reuse the result.
  if (import.meta.env.DEV) return loadCatalog();
  cached ??= loadCatalog();
  return cached;
}

async function loadCatalog(): Promise<readonly Lesson[]> {
  const entries = await getCollection('lessons');
  const sources: LessonSource[] = entries.map((entry) => ({
    filePath: entry.filePath ?? entry.id,
    data: entry.data,
    body: entry.body ?? '',
  }));
  const issues = validate(sources, { visualizations, publicFiles: listPublicFiles() });
  if (issues.length > 0) {
    throw new Error(
      [`[ml-atlas] content validation failed: ${issues.length} issue(s)`, ...issues.map(formatIssue)].join('\n'),
    );
  }

  const docs = entries
    .map((entry) => toDoc(entry))
    .filter((doc) => doc.status === 'published');
  return [...Map.groupBy(docs, (doc) => doc.id).values()]
    .map((pair) => {
      const locales = Object.fromEntries(
        LOCALES.map((locale) => [locale, pair.find((doc) => doc.locale === locale)!]),
      ) as Record<Locale, LessonDoc>;
      return { id: locales.th.id, track: locales.th.track, order: locales.th.order, locales };
    })
    .sort(
      (a, b) =>
        TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track) || a.order - b.order || a.id.localeCompare(b.id, 'en'),
    );
}

function toDoc(entry: CollectionEntry<'lessons'>): LessonDoc {
  const body = entry.body ?? '';
  return {
    ...frontMatterSchema.parse(entry.data),
    body,
    headings: sectionHeadings(parseLesson(body)).map(({ depth, anchor, text }) => ({ depth, anchor, text })),
    entry,
  };
}

// Resolved from the working directory: this module is bundled, so its own location says nothing about public/.
function listPublicFiles(): ReadonlySet<string> {
  const root = resolve('public');
  if (!existsSync(root)) return new Set();
  return new Set(
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => statSync(join(root, path)).isFile())
      .map((path) => `/${path.replaceAll('\\', '/')}`),
  );
}
