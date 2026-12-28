// Pure: no `astro:*` imports and no disk access, so every rule can be tested with in-memory sources.
import type { Root } from 'mdast';
import { KEBAB, LOCALES, TRACKS, type Locale } from '../contracts/core.ts';
import { homePath, lessonPath, searchPath, trackPath } from '../i18n/paths.ts';
import type { VisualizationMeta } from '../visualizations/meta.ts';
import {
  headingsOf,
  isReservedAnchor,
  isRootRelative,
  isVisualization,
  lineOf,
  parseLesson,
  sectionHeadings,
  type LessonHeading,
  visitNodes,
} from './markdown.ts';
import { frontMatterSchema, type FrontMatter, type Relation } from './schema.ts';

export interface LessonSource {
  filePath: string; // repo-relative: 'src/content/lessons/llm/attention.th.md'
  data: unknown; // parsed front matter, not yet checked
  body: string; // Markdown without front matter
}

export interface ValidationRegistry {
  visualizations: Readonly<Record<string, VisualizationMeta>>;
  publicFiles: ReadonlySet<string>; // root-relative: '/diagrams/attention-flow.svg'
}

export type IssueCode =
  | 'FRONTMATTER_INVALID'
  | 'PATH_MISMATCH'
  | 'DUPLICATE_ID_LOCALE'
  | 'DUPLICATE_SLUG_LOCALE'
  | 'LOCALE_PAIR_INCOMPLETE'
  | 'LOCALE_META_MISMATCH'
  | 'RELATION_TARGET_MISSING'
  | 'RELATION_TARGET_DRAFT'
  | 'RELATION_SELF'
  | 'RELATION_DUPLICATE'
  | 'RELATION_SET_MISMATCH'
  | 'PREREQUISITE_CYCLE'
  | 'HEADING_H1'
  | 'ANCHOR_MISSING'
  | 'ANCHOR_INVALID'
  | 'ANCHOR_DUPLICATE'
  | 'ANCHOR_SET_MISMATCH'
  | 'VIZ_UNKNOWN'
  | 'VIZ_BAD_DIRECTIVE'
  | 'VIZ_DUPLICATE'
  | 'VIZ_ASSET_MISSING'
  | 'RAW_HTML'
  | 'UNSAFE_URL'
  | 'LINK_BROKEN';

export interface ValidationIssue {
  code: IssueCode;
  filePath: string;
  id: string | null; // lesson id or visualization id
  detail: string;
}

interface LessonFile {
  filePath: string;
  data: FrontMatter;
  tree: Root;
  headings: LessonHeading[];
  published: boolean;
}

type Report = (code: IssueCode, file: { filePath: string; id: string | null }, detail: string) => void;

export function validate(sources: readonly LessonSource[], registry: ValidationRegistry): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const report: Report = (code, { filePath, id }, detail) => issues.push({ code, filePath, id, detail });

  const files = [...sources]
    .sort((a, b) => compare(a.filePath, b.filePath))
    .flatMap((source) => readLessonFile(source, report));

  checkDuplicates(files, report);
  files.forEach((file) => {
    checkPath(file, report);
    checkRelations(file, files, report);
    checkHeadings(file, Object.keys(registry.visualizations), report);
    checkNodes(file, registry, report);
  });
  checkLocalePairs(files, report);
  checkPrerequisiteCycles(files, report);
  checkLinks(files, registry, report);
  checkDiagramAssets(registry, report);

  return issues.sort((a, b) => compare(a.filePath, b.filePath) || compare(a.code, b.code));
}

export function formatIssue(issue: ValidationIssue): string {
  return `[ml-atlas] ${issue.code} file=${issue.filePath} id=${issue.id ?? '?'}: ${issue.detail}`;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const ref = (file: LessonFile) => ({ filePath: file.filePath, id: file.data.id });
const relationKey = (relation: Relation): string => `${relation.type} ${relation.target}`;

function readLessonFile(source: LessonSource, report: Report): LessonFile[] {
  const parsed = frontMatterSchema.safeParse(source.data);
  if (!parsed.success) {
    const rawId = (source.data as { id?: unknown } | null)?.id;
    const byField = new Map<string, string>();
    parsed.error.issues.forEach((issue) => {
      const fields = issue.code === 'unrecognized_keys' ? issue.keys : [issue.path.join('.') || '(root)'];
      fields.forEach((field) => byField.set(field, byField.get(field) ?? issue.message));
    });
    byField.forEach((message, field) =>
      report(
        'FRONTMATTER_INVALID',
        { filePath: source.filePath, id: typeof rawId === 'string' ? rawId : null },
        `${field}: ${message}`,
      ),
    );
    return [];
  }
  const tree = parseLesson(source.body);
  return [
    {
      filePath: source.filePath,
      data: parsed.data,
      tree,
      headings: headingsOf(tree),
      published: parsed.data.status === 'published',
    },
  ];
}

function checkPath(file: LessonFile, report: Report): void {
  const directory = file.filePath.split('/').at(-2);
  const locale = /\.([^./]+)\.md$/.exec(file.filePath)?.[1];
  if (file.data.track !== directory) {
    report('PATH_MISMATCH', ref(file), `track "${file.data.track}" does not match path`);
  }
  if (file.data.locale !== locale) {
    report('PATH_MISMATCH', ref(file), `locale "${file.data.locale}" does not match path`);
  }
}

function checkDuplicates(files: readonly LessonFile[], report: Report): void {
  const rules = [
    { code: 'DUPLICATE_ID_LOCALE', name: 'id+locale', value: (file: LessonFile) => file.data.id },
    { code: 'DUPLICATE_SLUG_LOCALE', name: 'slug+locale', value: (file: LessonFile) => file.data.slug },
  ] as const;
  rules.forEach(({ code, name, value }) => {
    const seen = new Map<string, string>();
    files.forEach((file) => {
      const key = `${value(file)}+${file.data.locale}`;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, file.filePath);
      else report(code, ref(file), `${name} "${key}" also used by ${first}`);
    });
  });
}

function checkRelations(file: LessonFile, files: readonly LessonFile[], report: Report): void {
  const seen = new Set<string>();
  file.data.relations.forEach((relation) => {
    const key = relationKey(relation);
    if (seen.has(key)) report('RELATION_DUPLICATE', ref(file), `duplicate relation "${key}"`);
    seen.add(key);

    if (relation.target === file.data.id) {
      report('RELATION_SELF', ref(file), 'relation targets itself');
      return;
    }
    const targets = files.filter((other) => other.data.id === relation.target);
    if (targets.length === 0) {
      report('RELATION_TARGET_MISSING', ref(file), `relation target "${relation.target}" does not exist`);
    } else if (file.published && !targets.some((target) => target.published)) {
      report('RELATION_TARGET_DRAFT', ref(file), `relation target "${relation.target}" is not published`);
    }
  });
}

function checkHeadings(file: LessonFile, visualizationIds: readonly string[], report: Report): void {
  const seen = new Set<string>();
  file.headings.forEach(({ depth, anchor, text, line }) => {
    if (depth === 1) report('HEADING_H1', ref(file), `h1 not allowed in body (body line ${line})`);
    if (anchor === null) {
      if (file.published && (depth === 2 || depth === 3)) {
        report('ANCHOR_MISSING', ref(file), `h2/h3 "${text}" needs {#anchor} (body line ${line})`);
      }
      return;
    }
    if (!KEBAB.test(anchor) || isReservedAnchor(anchor, visualizationIds)) {
      report('ANCHOR_INVALID', ref(file), `invalid anchor "${anchor}" (body line ${line})`);
    }
    if (seen.has(anchor)) report('ANCHOR_DUPLICATE', ref(file), `duplicate anchor "${anchor}" (body line ${line})`);
    seen.add(anchor);
  });
}

/** Rules that look at single nodes: raw HTML, URL safety and visualization directives. */
function checkNodes(file: LessonFile, registry: ValidationRegistry, report: Report): void {
  const imageReferences = new Set<string>();
  visitNodes(file.tree, (node) => {
    if (node.type === 'imageReference') imageReferences.add(node.identifier);
  });

  const used = new Map<string, number>();
  visitNodes(file.tree, (node) => {
    const line = lineOf(node);
    if (node.type === 'html') report('RAW_HTML', ref(file), `raw HTML not allowed (body line ${line})`);

    if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
      const isImage = node.type === 'image' || (node.type === 'definition' && imageReferences.has(node.identifier));
      const safe = isImage ? isRootRelative(node.url) : hasSafeProtocol(node.url);
      if (!safe) report('UNSAFE_URL', ref(file), `unsafe URL "${node.url}" (body line ${line})`);
      else if (isImage && file.published && !registry.publicFiles.has(node.url)) {
        report('LINK_BROKEN', ref(file), `broken link "${node.url}" (body line ${line})`);
      }
    }

    if (isVisualization(node)) {
      const attributes = node.attributes ?? {};
      const id = attributes.id;
      if (!id || Object.keys(attributes).length !== 1 || node.children.length > 0) {
        report('VIZ_BAD_DIRECTIVE', ref(file), `::visualization requires only id="..." (body line ${line})`);
        return;
      }
      if (!Object.hasOwn(registry.visualizations, id)) {
        report('VIZ_UNKNOWN', ref(file), `unknown visualization "${id}"`);
      }
      used.set(id, (used.get(id) ?? 0) + 1);
    }
  });
  used.forEach((count, id) => {
    if (count > 1) report('VIZ_DUPLICATE', ref(file), `visualization "${id}" used more than once`);
  });
}

function hasSafeProtocol(url: string): boolean {
  const parsed = URL.parse(url, 'https://ml-atlas.invalid/');
  return parsed !== null && ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
}

/** Every published id needs both locales, and the two files must agree on everything but the language. */
function checkLocalePairs(files: readonly LessonFile[], report: Report): void {
  const byId = Map.groupBy(
    files.filter((file) => file.published),
    (file) => file.data.id,
  );
  byId.forEach((published) => {
    const pair = LOCALES.flatMap((locale) => published.find((file) => file.data.locale === locale) ?? []);
    LOCALES.filter((locale) => !pair.some((file) => file.data.locale === locale)).forEach((locale) =>
      pair.forEach((file) =>
        report('LOCALE_PAIR_INCOMPLETE', ref(file), `missing published locale "${locale}"`),
      ),
    );

    const [first, second] = pair.sort((a, b) => compare(a.filePath, b.filePath));
    if (!first || !second) return;
    (['track', 'order'] as const)
      .filter((field) => first.data[field] !== second.data[field])
      .forEach((field) => report('LOCALE_META_MISMATCH', ref(second), `${field} differs from ${first.filePath}`));
    checkSameSet(first, second, report);
    checkSameSet(second, first, report);
  });
}

function checkSameSet(file: LessonFile, other: LessonFile, report: Report): void {
  const otherRelations = new Set(other.data.relations.map(relationKey));
  new Set(file.data.relations.map(relationKey)).forEach((key) => {
    if (!otherRelations.has(key)) {
      report('RELATION_SET_MISMATCH', ref(file), `relation "${key}" missing in ${other.filePath}`);
    }
  });
  const otherAnchors = new Set(sectionHeadings(other.tree).map((heading) => heading.anchor));
  new Set(sectionHeadings(file.tree).map((heading) => heading.anchor)).forEach((anchor) => {
    if (!otherAnchors.has(anchor)) {
      report('ANCHOR_SET_MISMATCH', ref(file), `anchor "${anchor}" missing in ${other.filePath}`);
    }
  });
}

// tradeoff: depth-first search reports one cycle per back edge, not every overlapping cycle. All cycles still
// fail the build; after fixing the reported ones a rebuild shows any that remain.
function checkPrerequisiteCycles(files: readonly LessonFile[], report: Report): void {
  const published = files.filter((file) => file.published);
  const edges = new Map<string, Set<string>>();
  published.forEach((file) => {
    const targets = edges.get(file.data.id) ?? new Set<string>();
    file.data.relations
      .filter((relation) => relation.type === 'prerequisite' && relation.target !== file.data.id)
      .forEach((relation) => targets.add(relation.target));
    edges.set(file.data.id, targets);
  });

  const done = new Set<string>();
  const path: string[] = [];
  const reported = new Set<string>();
  const walk = (id: string): void => {
    if (done.has(id)) return;
    const start = path.indexOf(id);
    if (start >= 0) {
      const cycle = path.slice(start);
      const smallest = cycle.indexOf([...cycle].sort(compare)[0]!);
      const ordered = [...cycle.slice(smallest), ...cycle.slice(0, smallest)];
      const detail = [...ordered, ordered[0]].join(' -> ');
      const file = published.find((candidate) => candidate.data.id === ordered[0]);
      if (file && !reported.has(detail)) report('PREREQUISITE_CYCLE', ref(file), detail);
      reported.add(detail);
      return;
    }
    path.push(id);
    [...(edges.get(id) ?? [])].sort(compare).forEach(walk);
    path.pop();
    done.add(id);
  };
  [...edges.keys()].sort(compare).forEach(walk);
}

function checkLinks(files: readonly LessonFile[], registry: ValidationRegistry, report: Report): void {
  const published = files.filter((file) => file.published);
  const anchorsOf = (file: LessonFile) => new Set(file.headings.flatMap((heading) => heading.anchor ?? []));
  const routes = new Map<string, ReadonlySet<string>>();
  LOCALES.forEach((locale: Locale) => {
    [homePath(locale), searchPath(locale), ...TRACKS.map((track) => trackPath(locale, track))].forEach((path) =>
      routes.set(path, new Set()),
    );
  });
  published.forEach((file) => routes.set(lessonPath(file.data.locale, file.data.slug), anchorsOf(file)));

  published.forEach((file) => {
    const ownAnchors = anchorsOf(file);
    visitNodes(file.tree, (node) => {
      if (node.type !== 'link' && node.type !== 'definition') return;
      // External links and unsafe protocols are handled by the URL safety rule.
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(node.url)) return;
      const [beforeHash = '', ...hashParts] = node.url.split('#');
      const hash = hashParts.join('#');
      const path = beforeHash.split('?')[0] ?? '';
      const resolves = node.url.startsWith('#')
        ? ownAnchors.has(hash)
        : registry.publicFiles.has(path) ||
          (routes.has(path) && (!node.url.includes('#') || routes.get(path)!.has(hash)));
      if (!resolves) report('LINK_BROKEN', ref(file), `broken link "${node.url}" (body line ${lineOf(node)})`);
    });
  });
}

function checkDiagramAssets(registry: ValidationRegistry, report: Report): void {
  Object.values(registry.visualizations).forEach((meta) => {
    if (meta.kind === 'diagram' && !registry.publicFiles.has(meta.src)) {
      report(
        'VIZ_ASSET_MISSING',
        { filePath: 'src/visualizations/meta.ts', id: meta.id },
        `diagram src "${meta.src}" not found in public/`,
      );
    }
  });
}
