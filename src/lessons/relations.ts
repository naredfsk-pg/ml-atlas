import { TRACKS, type Locale, type Track } from '../contracts/core.ts';
import type { Relation } from './schema.ts';

export interface RelationNode {
  id: string;
  track: Track;
  order: number;
  locales: Record<Locale, { relations: readonly Relation[] }>;
}

export interface RelationLink<T> {
  lesson: T;
  reason: string;
}

export interface RelationGroups<T> {
  prerequisite: RelationLink<T>[];
  unlocks: RelationLink<T>[];
  related: RelationLink<T>[];
  application: RelationLink<T>[];
}

/** The published lesson after this one in its track. `lessons` must be in catalog order. */
export function nextInTrack<T extends { id: string; track: Track }>(lessons: readonly T[], id: string): T | undefined {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  const next = index < 0 ? undefined : lessons[index + 1];
  return next?.track === lessons[index]?.track ? next : undefined;
}

export function relationGroups<T extends RelationNode>(
  lessonId: string,
  locale: Locale,
  lessons: readonly T[],
): RelationGroups<T> {
  const ordered = [...lessons].sort(
    (a, b) =>
      TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track) || a.order - b.order || a.id.localeCompare(b.id, 'en'),
  );
  const own = ordered.find((lesson) => lesson.id === lessonId)?.locales[locale].relations ?? [];
  const reasonOf = (relations: readonly Relation[], type: Relation['type'], target: string) =>
    relations.find((relation) => relation.type === type && relation.target === target)?.reason;
  const collect = (reasonFor: (lesson: T) => string | undefined): RelationLink<T>[] =>
    ordered.flatMap((lesson) => {
      const reason = lesson.id === lessonId ? undefined : reasonFor(lesson);
      return reason === undefined ? [] : [{ lesson, reason }];
    });

  return {
    prerequisite: collect((other) => reasonOf(own, 'prerequisite', other.id)),
    unlocks: collect((other) => reasonOf(other.locales[locale].relations, 'prerequisite', lessonId)),
    related: collect(
      (other) =>
        reasonOf(own, 'related', other.id) ?? reasonOf(other.locales[locale].relations, 'related', lessonId),
    ),
    application: collect((other) => reasonOf(own, 'application', other.id)),
  };
}
