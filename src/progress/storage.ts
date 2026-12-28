export interface RecentLesson {
  lessonId: string;
  /** The latest h2/h3 the reader scrolled past; null above the first one. */
  anchor: string | null;
}

export interface ProgressV1 {
  version: 1;
  lastLessonId: string | null;
  readLessonIds: string[];
  /** Newest first. Absent in data saved before it existed. */
  recent?: RecentLesson[];
}

export const PROGRESS_KEY = 'ml-atlas:progress';

export interface ProgressStore {
  load(): ProgressV1;
  /** Returns false when the change is kept in memory only because storage refused it. */
  save(change: (current: ProgressV1) => ProgressV1): boolean;
}

type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;
type Warn = (message: string, cause?: unknown) => void;

const RECENT_LIMIT = 3;

// `getStorage` is a function because reading `window.localStorage` itself can throw.
export function createProgressStore(getStorage: StorageAccess, warn: Warn = console.warn): ProgressStore {
  let memory = emptyProgress();
  // After a failed write the stored copy is older than memory, so it must not be read back over it.
  let unsaved = false;

  const load = (): ProgressV1 => {
    if (unsaved) return memory;
    try {
      memory = parseProgress(getStorage().getItem(PROGRESS_KEY), warn);
    } catch (error) {
      warn('[ml-atlas] cannot read reading progress', error);
    }
    return memory;
  };

  return {
    load,
    save(change) {
      memory = change(load());
      try {
        getStorage().setItem(PROGRESS_KEY, JSON.stringify(memory));
        unsaved = false;
      } catch (error) {
        warn('[ml-atlas] cannot save reading progress', error);
        unsaved = true;
      }
      return !unsaved;
    },
  };
}

/** Puts the lesson first in the history. An `undefined` anchor keeps the place saved for it before. */
export function recordVisit(current: ProgressV1, lessonId: string, anchor: string | null | undefined): ProgressV1 {
  const previous = current.recent ?? [];
  const entry = { lessonId, anchor: anchor !== undefined ? anchor : anchorOf(current, lessonId) };
  return {
    ...current,
    lastLessonId: lessonId,
    recent: [entry, ...previous.filter((other) => other.lessonId !== lessonId)].slice(0, RECENT_LIMIT),
  };
}

export const anchorOf = (progress: ProgressV1, lessonId: string): string | null =>
  progress.recent?.find((entry) => entry.lessonId === lessonId)?.anchor ?? null;

/**
 * Where to send a returning reader: the last lesson, or the first unfinished one after it; nowhere once the
 * rest of the track is finished. `nextOf` answers undefined for a lesson that is not published any more,
 * and null at the end of a track.
 */
export function resumePlan(
  progress: ProgressV1,
  nextOf: (lessonId: string) => string | null | undefined,
): { resume: RecentLesson | null; others: RecentLesson[] } {
  let target = progress.lastLessonId;
  while (target !== null && progress.readLessonIds.includes(target)) target = nextOf(target) ?? null;
  return {
    resume:
      target === null || nextOf(target) === undefined
        ? null
        : { lessonId: target, anchor: anchorOf(progress, target) },
    others: (progress.recent ?? []).filter(
      (entry) => entry.lessonId !== target && nextOf(entry.lessonId) !== undefined,
    ),
  };
}

const emptyProgress = (): ProgressV1 => ({ version: 1, lastLessonId: null, readLessonIds: [] });

function parseProgress(raw: string | null, warn: Warn): ProgressV1 {
  if (raw === null) return emptyProgress();
  try {
    const value: unknown = JSON.parse(raw);
    if (isProgress(value)) return value;
    warn('[ml-atlas] ignoring reading progress with an unknown shape or version');
  } catch (error) {
    warn('[ml-atlas] ignoring reading progress that is not valid JSON', error);
  }
  return emptyProgress();
}

function isProgress(value: unknown): value is ProgressV1 {
  if (typeof value !== 'object' || value === null) return false;
  const { version, lastLessonId, readLessonIds, recent } = value as Partial<Record<keyof ProgressV1, unknown>>;
  return (
    version === 1 &&
    (lastLessonId === null || typeof lastLessonId === 'string') &&
    Array.isArray(readLessonIds) &&
    readLessonIds.every((id) => typeof id === 'string') &&
    (recent === undefined || (Array.isArray(recent) && recent.every(isRecent)))
  );
}

function isRecent(value: unknown): boolean {
  const { lessonId, anchor } = (value ?? {}) as Partial<Record<keyof RecentLesson, unknown>>;
  return typeof lessonId === 'string' && (anchor === null || typeof anchor === 'string');
}
