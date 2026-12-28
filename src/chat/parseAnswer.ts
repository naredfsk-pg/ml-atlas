// Reads an answer's Markdown (contract section 9): within limits that keep the tab alive, accepting LaTeX's
// own delimiters, and keeping as written whatever is not going to become markup.
import type { Definition, Nodes, Parent, Root } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

// tradeoff: fixed ceilings, far above a real answer; past them it is shown as plain text. Formatting more
// than this safely would take a worker that can be stopped.
const LIMIT = { text: 10_000, depth: 32, cells: 2000 };
const CITATION_LABEL = /^s\d+$/;
/** `\(..\)` and `\[..\]` with its closing punctuation. A second backslash means the delimiter is text. */
const BRACKET_MATH = /(?<!\\)(?:\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]((?:[ \t]*[.,;:])*))/g;
/** What these hold is not Markdown, so it holds no math delimiters either. */
const VERBATIM = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html']);

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

export function parseAnswer(text: string): Root {
  if (text.length > LIMIT.text) throw new Error('answer too long to format');
  const source = dollarMath(text);
  const tree = parse(source);
  keepLiteral(tree, source, webDefinitions(tree));
  return tree;
}

/** The host of a web address, in punycode, or null for anything else. */
export function webHost(url: string): string | null {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** Rewrites LaTeX's delimiters to the dollar forms the parser knows. */
function dollarMath(text: string): string {
  if (!/\\[([]/.test(text)) return text;
  let result = '';
  let copied = 0;
  for (const match of blankVerbatim(text).matchAll(BRACKET_MATH)) {
    const [found, inline, display, punctuation = ''] = match;
    const end = match.index + found.length;
    // The blanked copy only locates the delimiters; the formula is taken from the text itself.
    const replacement =
      inline !== undefined
        ? // Two dollars, so that a price written earlier in the sentence cannot pair with the formula.
          `$$ ${text.slice(match.index + 2, end - 2)} $$`
        : displayMath(text, match.index, end, display!.length, punctuation);
    if (replacement === null) continue;
    result += text.slice(copied, match.index) + replacement;
    copied = end;
  }
  return result + text.slice(copied);
}

/** The text with code, math and HTML blanked out and every offset unchanged. */
function blankVerbatim(text: string): string {
  let result = text;
  const visit = (node: Nodes): void => {
    if (!VERBATIM.has(node.type)) {
      if ('children' in node) node.children.forEach(visit);
      return;
    }
    const start = node.position!.start.offset!;
    const end = node.position!.end.offset!;
    result = result.slice(0, start) + result.slice(start, end).replace(/[^\n]/g, ' ') + result.slice(end);
  };
  visit(parse(text));
  return result;
}

/**
 * `\[..\]` is an equation only when it stands alone on its lines: inside a sentence it is an escaped
 * bracket, as in `f\[i\]`, and `\[S1\]` is a citation written out.
 */
function displayMath(text: string, start: number, end: number, length: number, punctuation: string): string | null {
  const lead = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
  const trail = text.slice(end).split('\n', 1)[0]!;
  const body = text.slice(start + 2, start + 2 + length);
  const alone = /^[\s>]*(?:(?:[-*+]|\d+\.)\s+)?$/.test(lead) && /^\s*$/.test(trail);
  if (!alone || /\]\(|\[S\d+\]|^\s*S\d+\s*$/.test(body)) return null;

  // Every line of the block has to stay inside the quote or list item the formula was written in.
  const prefix = lead.replace(/[-*+]|\d+\./, (marker) => ' '.repeat(marker.length));
  const margin = lead.includes('>') ? /^[\s>]*/ : /^\s*/;
  const lines = body.split('\n').map((line) => line.replace(margin, '').trimEnd()).filter(Boolean);
  if (lines.length === 0) return null;
  lines[lines.length - 1] += punctuation.trim();
  return ['$$', ...[...lines, '$$'].map((line) => prefix + line)].join('\n');
}

function parse(source: string): Root {
  const tree = parser.parse(source);
  checkShape(tree);
  return tree;
}

/** Walks with its own stack: the trees it rejects are the ones too deep to recurse over. */
function checkShape(tree: Root): void {
  const stack: [Nodes, number][] = [[tree, 0]];
  let cells = 0;
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    if (depth > LIMIT.depth) throw new Error('answer nested too deeply');
    // Short rows are padded to the header's width, so the text's length does not bound a table.
    if (node.type === 'table') cells += node.children.length * (node.align?.length ?? 0);
    if ('children' in node) node.children.forEach((child) => stack.push([child, depth + 1]));
  }
  if (cells > LIMIT.cells) throw new Error('answer has too large a table');
}

/** The definitions a link to the web resolves to: the first of its name, as Markdown reads it. */
function webDefinitions(tree: Root): Map<string, Definition> {
  const referenced = new Set<string>();
  const first = new Map<string, Definition>();
  const visit = (node: Nodes): void => {
    if (node.type === 'linkReference') referenced.add(node.identifier);
    if (node.type === 'definition' && !first.has(node.identifier)) first.set(node.identifier, node);
    if ('children' in node) node.children.forEach(visit);
  };
  visit(tree);
  // `[S1]: ...` would otherwise turn every `[S1]` into a link of the model's choosing.
  return new Map(
    [...first].filter(
      ([name, { url }]) => referenced.has(name) && !CITATION_LABEL.test(name) && webHost(url) !== null,
    ),
  );
}

/** Rewrites, in place, the Markdown that must show as written instead of becoming markup or vanishing. */
function keepLiteral(parent: Parent, source: string, definitions: Map<string, Definition>): void {
  const inFlow = parent.type === 'root' || parent.type === 'blockquote' || parent.type === 'listItem';
  const asWritten = (node: Nodes) => source.slice(node.position?.start.offset, node.position?.end.offset);
  parent.children = parent.children.map((child) => {
    const node = child as Nodes;
    if (node.type === 'html') {
      // A block of HTML keeps its line breaks as a code block; a tag inside a sentence stays in it.
      return inFlow ? { type: 'code', value: node.value } : { type: 'text', value: node.value };
    }
    if (node.type === 'image' || node.type === 'imageReference') return { type: 'text', value: node.alt ?? '' };
    const leadsNowhere =
      node.type === 'footnoteReference' ||
      (node.type === 'link' && webHost(node.url) === null) ||
      (node.type === 'linkReference' && !definitions.has(node.identifier));
    if (leadsNowhere) return { type: 'text', value: asWritten(node) };
    // A definition shows nothing by itself, so one that no link uses would silently drop a line.
    const unused =
      node.type === 'footnoteDefinition' ||
      (node.type === 'definition' && definitions.get(node.identifier) !== node);
    if (unused) return { type: 'paragraph', children: [{ type: 'text', value: asWritten(node) }] };
    if ('children' in node) keepLiteral(node, source, definitions);
    return child;
  });
}
