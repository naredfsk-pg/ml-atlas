import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { ChatIndex, ChatSection, ChatTurn } from '../../src/contracts/chat.ts';
import { LOCALES, normalizeText } from '../../src/contracts/core.ts';
import type { Locale } from '../../src/contracts/core.ts';

export const MAX_SECTIONS = 6;
export const MAX_TEXT_CHARS = 8000;
const MIN_USEFUL_CHARS = 200;

export interface RetrievalQuery {
  readonly question: string;
  readonly locale: Locale;
  readonly lessonId: string | null;
  readonly history?: readonly ChatTurn[];
}

export interface Library {
  hasLesson(lessonId: string): boolean;
  // Sections come back in the page locale, text already cut to the shared budget.
  select(query: RetrievalQuery): ChatSection[];
}

interface Variant {
  readonly section: ChatSection;
  readonly labelText: string;
  readonly labelWords: ReadonlySet<string>;
  readonly bodyText: string;
  readonly bodyWords: ReadonlySet<string>;
}

interface Entry {
  readonly lessonId: string;
  readonly anchor: string | null;
  readonly position: number;
  readonly variants: Partial<Record<Locale, Variant>>;
}

const sectionSchema = z.strictObject({
  lessonId: z.string().min(1),
  locale: z.enum(LOCALES),
  anchor: z.string().min(1).nullable(),
  title: z.string(),
  heading: z.string(),
  aliases: z.array(z.string()),
  url: z.string().startsWith('/'),
  text: z.string(),
});
const indexSchema = z.strictObject({ version: z.literal(1), sections: z.array(sectionSchema) });

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

const STOPWORDS: ReadonlySet<string> = new Set(
  [
    'a an the is are am was were be been being of to in on for and or but nor with by at from as',
    'it its this that these those what which who whom how why when where do does did done can could',
    'would should will shall may might must have has had i you we they he she me my your our their',
    'them us about into than then so if not no yes please explain tell describe more some any there',
    'here just also between vs very much many get got use used using me mean means',
    'คือ อะไร และ หรือ ที่ ของ ใน การ ความ เป็น ได้ ให้ มี ไม่ จะ กับ จาก ว่า นี้ นั้น อย่างไร ยังไง ทำไม',
    'ไหม มั้ย ครับ ค่ะ คะ นะ บ้าง หน่อย ช่วย อธิบาย เรื่อง แล้ว ก็ แต่ เมื่อ ถ้า โดย เพื่อ ต่อ อยู่ มา ไป ขอ',
    'คุณ ผม ฉัน เรา เขา มัน ซึ่ง อัน ตัว ใช้ ต้อง ควร อีก ด้วย เลย สิ ล่ะ เหรอ หรือเปล่า หมายถึง ทำ อย่าง แบบ',
    'ยัง ไง เท่าไร เท่าไหร่ กี่ ไหน ใด บาง ทุก มาก น้อย กว่า ที่สุด คง อาจ เคย กำลัง ระหว่าง ตาม เอา ดู',
    'ดี วันนี้ ตอนนี้ แนะนำ ที',
  ]
    .join(' ')
    .split(' ')
    .flatMap((word) => [stem(normalizeText(word)), ...words(word)]),
);

export function loadLibrary(path: string): Library {
  const parsed = indexSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.success) throw new Error(`invalid chat index: ${z.prettifyError(parsed.error)}`);
  return createLibrary(parsed.data);
}

export function createLibrary(index: ChatIndex): Library {
  const entries = new Map<string, Entry>();
  const names = new Map<string, Set<string>>();
  index.sections.forEach((section, position) => {
    const key = entryKey(section.lessonId, section.anchor);
    const entry = entries.get(key) ?? { lessonId: section.lessonId, anchor: section.anchor, position, variants: {} };
    entry.variants[section.locale] = toVariant(section);
    entries.set(key, entry);

    const lessonNames = names.get(section.lessonId) ?? new Set<string>();
    for (const name of [section.title, ...section.aliases]) {
      const normalized = normalizeText(name);
      if (normalized !== '') lessonNames.add(normalized);
    }
    names.set(section.lessonId, lessonNames);
  });

  return {
    hasLesson: (lessonId) => names.has(lessonId),
    select: (query) => {
      const sections = selectSections(entries, names, query);
      if (sections.length > 0 || query.lessonId !== null) return sections;
      // A short follow-up ("why is that?") takes its topic from the previous user turn. Never from
      // assistant text, and never further back, so an off-topic exchange stays empty.
      const previous = query.history?.findLast((turn) => turn.role === 'user');
      if (previous === undefined) return sections;
      return selectSections(entries, names, { ...query, question: `${previous.content} ${query.question}` });
    },
  };
}

// tradeoff: linear scan with word overlap (plus substring for longer Thai words), no IDF, synonyms or
// embeddings; a follow-up borrows the previous user turn only when its own words match nothing. If
// the library grows past a few hundred lessons or recall is poor, move to BM25 or embeddings.
function selectSections(
  entries: ReadonlyMap<string, Entry>,
  names: ReadonlyMap<string, ReadonlySet<string>>,
  { question, locale, lessonId }: RetrievalQuery,
): ChatSection[] {
  const normalized = normalizeText(question);
  const terms = [...new Set(words(question))].filter((word) => [...word].length > 1 && !STOPWORDS.has(word));
  const named = [...names]
    .filter(([, lessonNames]) => [...lessonNames].some((name) => containsName(normalized, name)))
    .map(([id]) => id);

  const scored = [...entries.values()]
    .map((entry) => ({ entry, score: scoreEntry(entry, terms) }))
    .sort((a, b) => b.score - a.score || a.entry.position - b.entry.position);

  // One best section for the attached lesson and for each named lesson goes first, so a long
  // attached lesson cannot crowd out a lesson the user asked about by name.
  const guaranteed = [...new Set([...(lessonId === null ? [] : [lessonId]), ...named])];
  const lead = guaranteed.flatMap((id) => {
    const best = scored.find((item) => item.entry.lessonId === id);
    return best ? [best.entry] : [];
  });
  const attached = scored.filter((item) => item.entry.lessonId === lessonId).map((item) => item.entry);
  const matched = scored.filter((item) => item.score > 0).map((item) => item.entry);

  const chosen = new Map<ChatSection, boolean>(); // section -> is a lead pick
  for (const entry of [...lead, ...attached, ...matched]) {
    if (chosen.size === MAX_SECTIONS) break;
    const section =
      entry.variants[locale]?.section ?? entries.get(entryKey(entry.lessonId, null))?.variants[locale]?.section;
    if (section && !chosen.has(section)) chosen.set(section, lead.includes(entry));
  }
  return fitBudget(chosen);
}

function fitBudget(chosen: ReadonlyMap<ChatSection, boolean>): ChatSection[] {
  const result: ChatSection[] = [];
  let remaining = MAX_TEXT_CHARS;
  let leadsLeft = [...chosen.values()].filter(Boolean).length;
  for (const [section, isLead] of chosen) {
    if (!isLead && remaining < Math.min(MIN_USEFUL_CHARS, section.text.length)) break;
    const cap = isLead ? Math.floor(remaining / leadsLeft) : remaining;
    if (isLead) leadsLeft -= 1;
    // Never end on half of a surrogate pair.
    const text = section.text.slice(0, cap).replace(/[\uD800-\uDBFF]$/, '');
    remaining -= text.length;
    result.push({ ...section, text });
  }
  return result;
}

function scoreEntry(entry: Entry, terms: readonly string[]): number {
  return Math.max(
    ...Object.values(entry.variants).map((variant) =>
      terms.reduce((score, term) => {
        if (matches(term, variant.labelText, variant.labelWords)) return score + 3;
        return matches(term, variant.bodyText, variant.bodyWords) ? score + 1 : score;
      }, 0),
    ),
  );
}

// Thai segmentation depends on context, so longer Thai terms also match as substrings. Short ones
// must be whole words, or "ตำ" would match "ตำแหน่ง".
function matches(term: string, text: string, textWords: ReadonlySet<string>): boolean {
  return textWords.has(term) || ([...term].length >= 4 && /\p{Script=Thai}/u.test(term) && text.includes(term));
}

function containsName(question: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = /^[a-z0-9]/.test(name) ? '(?<![a-z0-9])' : '';
  const tail = /[a-z0-9]$/.test(name) ? '(?:e?s)?(?![a-z0-9])' : '';
  return new RegExp(`${head}${escaped}${tail}`).test(question);
}

function toVariant(section: ChatSection): Variant {
  const labels = [section.title, section.heading, ...section.aliases].join(' ');
  return {
    section,
    labelText: normalizeText(labels),
    labelWords: new Set(words(labels)),
    bodyText: normalizeText(section.text),
    bodyWords: new Set(words(section.text)),
  };
}

// NFKC splits "ำ" in two, which the Thai dictionary does not know: rejoin it for segmentation only.
function words(text: string): string[] {
  return [...segmenter.segment(normalizeText(text).replaceAll('\u0e4d\u0e32', '\u0e33'))]
    .filter((part) => part.isWordLike)
    .map((part) => stem(normalizeText(part.segment)));
}

// Just enough for English plurals ("weights" / "weight").
function stem(word: string): string {
  return /^[a-z]{3,}[^s]s$/.test(word) ? word.slice(0, -1) : word;
}

function entryKey(lessonId: string, anchor: string | null): string {
  return `${lessonId}#${anchor ?? ''}`;
}
