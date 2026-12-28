// Splits one lesson into the plain-text sections of the chat index.
import type { Nodes, Root, RootContent } from 'mdast';
import { toString } from 'mdast-util-to-string';
import type { ChatSection } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';
import { lessonPath } from '../i18n/paths.ts';
import { anchorOf, isVisualization, parseLesson } from './markdown.ts';

export interface SectionSource {
  id: string;
  locale: Locale;
  slug: string;
  title: string;
  summary: string;
  aliases: readonly string[];
  body: string;
}

export function chatSections(lesson: SectionSource): ChatSection[] {
  const url = lessonPath(lesson.locale, lesson.slug);
  return splitAtHeadings(parseLesson(lesson.body)).map(({ anchor, heading, nodes }) => ({
    lessonId: lesson.id,
    locale: lesson.locale,
    anchor,
    title: lesson.title,
    heading: heading ?? lesson.title,
    aliases: [...lesson.aliases],
    url: anchor === null ? url : `${url}#${anchor}`,
    text: [anchor === null ? lesson.summary : '', ...nodes.map(plainText)].filter(Boolean).join('\n'),
  }));
}

interface Section {
  anchor: string | null;
  heading: string | null;
  nodes: RootContent[];
}

function splitAtHeadings(tree: Root): Section[] {
  let current: Section = { anchor: null, heading: null, nodes: [] };
  const sections = [current];
  tree.children.forEach((node) => {
    const anchor = node.type === 'heading' && (node.depth === 2 || node.depth === 3) ? anchorOf(node) : null;
    if (anchor === null) {
      current.nodes.push(node);
      return;
    }
    current = { anchor, heading: toString(node).trim(), nodes: [] };
    sections.push(current);
  });
  return sections;
}

function plainText(node: Nodes): string {
  if (isVisualization(node) || node.type === 'definition') return '';
  if (node.type === 'table') {
    return node.children.map((row) => row.children.map(plainText).join(' | ')).join('\n');
  }
  if (node.type === 'list' || node.type === 'listItem' || node.type === 'blockquote') {
    return node.children.map(plainText).filter(Boolean).join('\n');
  }
  // Everything else is a leaf or holds inline content, which joins without separators.
  return toString(node);
}
