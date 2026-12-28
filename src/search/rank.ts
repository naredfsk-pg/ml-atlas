import { normalizeText, TRACKS, type Locale, type Track } from '../contracts/core.ts';

export interface SearchIndex {
  version: 1;
  lessons: SearchLesson[];
}

export interface SearchLesson {
  id: string;
  track: Track;
  order: number;
  locales: Record<
    Locale,
    {
      title: string;
      summary: string;
      aliases: string[];
      url: string;
      headings: { anchor: string; text: string }[];
    }
  >;
}

export interface SearchResult {
  lessonId: string;
  tier: 1 | 2 | 3 | 4 | 5;
  title: string;
  summary: string;
  url: string;
  heading: string | null;
  /** The alias a name match rests on; null when a title matched just as well or the tier is 4 or 5. */
  alias: string | null;
}

const NAME_TIERS = [
  [1, (name: string, needle: string) => name === needle],
  [2, (name: string, needle: string) => name.startsWith(needle)],
  [3, (name: string, needle: string) => name.includes(needle)],
] as const;

// tradeoff: the whole query is matched as one substring in a linear scan, with no word splitting or fuzzy
// matching. If the library grows or multi-word queries fall short, add a tokenized index.
export function rank(index: SearchIndex, query: string, locale: Locale): SearchResult[] {
  const needle = normalizeText(query);
  if (!needle) return [];
  return index.lessons
    .flatMap((lesson) => {
      const result = matchLesson(lesson, needle, locale);
      return result ? [{ lesson, result }] : [];
    })
    .sort(
      (a, b) =>
        a.result.tier - b.result.tier ||
        TRACKS.indexOf(a.lesson.track) - TRACKS.indexOf(b.lesson.track) ||
        a.lesson.order - b.lesson.order ||
        a.lesson.id.localeCompare(b.lesson.id, 'en'),
    )
    .map(({ result }) => result);
}

function matchLesson(lesson: SearchLesson, needle: string, locale: Locale): SearchResult | null {
  const current = lesson.locales[locale];
  const versions = [current, ...Object.values(lesson.locales).filter((version) => version !== current)];
  const titles = versions.map((version) => normalizeText(version.title));
  const aliases = versions.flatMap((version) => version.aliases);
  const result = (
    tier: SearchResult['tier'],
    { anchor = null, alias = null }: { anchor?: string | null; alias?: string | null } = {},
  ): SearchResult => {
    const heading = current.headings.find((candidate) => candidate.anchor === anchor);
    return {
      lessonId: lesson.id,
      tier,
      title: current.title,
      summary: current.summary,
      url: heading ? `${current.url}#${heading.anchor}` : current.url,
      heading: heading?.text ?? null,
      alias,
    };
  };

  for (const [tier, matches] of NAME_TIERS) {
    if (titles.some((title) => matches(title, needle))) return result(tier);
    const alias = aliases.find((candidate) => matches(normalizeText(candidate), needle));
    if (alias !== undefined) return result(tier, { alias });
  }
  // The reader's language comes first; anchors are shared, so a match in the other one still links.
  const headings = versions.flatMap((version) => version.headings);
  const heading = headings.find((candidate) => normalizeText(candidate.text).includes(needle));
  if (heading) return result(4, { anchor: heading.anchor });
  return versions.some((version) => normalizeText(version.summary).includes(needle)) ? result(5) : null;
}
