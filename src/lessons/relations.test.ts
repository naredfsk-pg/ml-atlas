import { expect, it } from 'vitest';
import { nextInTrack, relationGroups, type RelationLink, type RelationNode } from './relations.ts';
import type { Relation } from './schema.ts';

function node(id: string, order: number, relations: Relation[] = [], track: RelationNode['track'] = 'llm'): RelationNode {
  return { id, order, track, locales: { th: { relations }, en: { relations } } };
}

const link = (type: Relation['type'], target: string, reason: string): Relation => ({ type, target, reason });

const lessons = [
  node('transformer', 2, [link('prerequisite', 'attention', 'T needs A'), link('related', 'dot', 'T~D')]),
  node('attention', 1, [
    link('prerequisite', 'dot', 'A needs D'),
    link('application', 'transformer', 'A used in T'),
    link('related', 'extra', 'own reason'),
  ]),
  node('dot', 1, [], 'ml'),
  node('extra', 3, [link('related', 'attention', 'their reason')]),
];

const summary = (id: string) =>
  Object.fromEntries(
    (Object.entries(relationGroups(id, 'th', lessons)) as [string, RelationLink<RelationNode>[]][]).map(([group, links]) => [
      group,
      links.map(({ lesson, reason }) => `${lesson.id}: ${reason}`),
    ]),
  );

it('derives unlocks from prerequisites pointing back', () => {
  expect(summary('attention')).toEqual({
    prerequisite: ['dot: A needs D'],
    unlocks: ['transformer: T needs A'],
    related: ['extra: own reason'],
    application: ['transformer: A used in T'],
  });
});

it('shows related links from both directions and application only from its owner', () => {
  expect(summary('dot')).toEqual({
    prerequisite: [],
    unlocks: ['attention: A needs D'],
    related: ['transformer: T~D'],
    application: [],
  });
  expect(summary('transformer').application).toEqual([]);
});

it('offers the next lesson of the same track only', () => {
  const lessons = [
    { id: 'a', track: 'ml' as const },
    { id: 'b', track: 'ml' as const },
    { id: 'c', track: 'llm' as const },
  ];
  expect(nextInTrack(lessons, 'a')?.id).toBe('b');
  expect(nextInTrack(lessons, 'b')).toBeUndefined();
  expect(nextInTrack(lessons, 'c')).toBeUndefined();
  expect(nextInTrack(lessons, 'ghost')).toBeUndefined();
});
