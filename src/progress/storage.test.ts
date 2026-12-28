import { expect, it, vi } from 'vitest';
import { createProgressStore, PROGRESS_KEY, recordVisit, resumePlan, type ProgressV1 } from './storage.ts';

function memoryStorage(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[PROGRESS_KEY, initial]]);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const read = (id: string) => (progress: ReturnType<ReturnType<typeof createProgressStore>['load']>) => ({
  ...progress,
  lastLessonId: id,
  readLessonIds: [...progress.readLessonIds, id],
});

it('persists progress across stores', () => {
  const storage = memoryStorage();
  expect(createProgressStore(() => storage).save(read('attention'))).toBe(true);
  expect(createProgressStore(() => storage).load()).toEqual({
    version: 1,
    lastLessonId: 'attention',
    readLessonIds: ['attention'],
  });
});

it.each(['not json', '{"version":2}', '{"version":1,"lastLessonId":null,"readLessonIds":[1]}', 'null'])(
  'treats %s as empty with a warning and overwrites it',
  (raw) => {
    const storage = memoryStorage(raw);
    const warn = vi.fn();
    const store = createProgressStore(() => storage, warn);
    expect(store.load()).toEqual({ version: 1, lastLessonId: null, readLessonIds: [] });
    expect(warn).toHaveBeenCalled();
    store.save(read('a'));
    expect(JSON.parse(storage.data.get(PROGRESS_KEY)!)).toMatchObject({ lastLessonId: 'a' });
  },
);

it('keeps state in memory when writing throws', () => {
  const storage = {
    ...memoryStorage(),
    setItem: () => {
      throw new Error('quota');
    },
  };
  const warn = vi.fn();
  const store = createProgressStore(() => storage, warn);
  expect(store.save(read('a'))).toBe(false);
  expect(store.save(read('b'))).toBe(false);
  expect(store.load().readLessonIds).toEqual(['a', 'b']);
  expect(warn).toHaveBeenCalled();
});

it('works when storage itself is unavailable', () => {
  const store = createProgressStore(
    () => {
      throw new Error('denied');
    },
    () => {},
  );
  expect(store.save(read('a'))).toBe(false);
  expect(store.load().lastLessonId).toBe('a');
});

const empty: ProgressV1 = { version: 1, lastLessonId: null, readLessonIds: [] };
const visit = (...ids: string[]) => ids.reduce((progress, id) => recordVisit(progress, id, null), empty);
const nextOf = (id: string) => ({ a: 'b', b: null, c: null, d: null })[id];

it('keeps the three latest lessons, newest first and without repeats', () => {
  expect(visit('a', 'b', 'c', 'a', 'd').recent?.map((entry) => entry.lessonId)).toEqual(['d', 'a', 'c']);
  expect(visit('a', 'b').lastLessonId).toBe('b');
});

it('keeps the saved place when a lesson is reopened at its top', () => {
  const read = recordVisit(empty, 'a', 'limits');
  expect(recordVisit(read, 'a', undefined).recent).toEqual([{ lessonId: 'a', anchor: 'limits' }]);
  expect(recordVisit(read, 'a', null).recent).toEqual([{ lessonId: 'a', anchor: null }]);
});

it('offers the next lesson once the last one is finished, unless that is finished too', () => {
  const progress = { ...visit('c', 'a'), readLessonIds: ['a'] };
  expect(resumePlan(progress, nextOf)).toEqual({
    resume: { lessonId: 'b', anchor: null },
    others: [{ lessonId: 'a', anchor: null }, { lessonId: 'c', anchor: null }],
  });
  expect(resumePlan({ ...progress, readLessonIds: ['b'] }, nextOf).resume?.lessonId).toBe('a');
});

const track = (id: string) => ({ a: 'b', b: 'c', c: 'd', d: null })[id];
const finished = (last: string, ...read: string[]) => resumePlan({ ...visit(last), readLessonIds: read }, track);

it('passes over every finished lesson on the way to the next one', () => {
  expect(finished('a', 'a', 'b').resume?.lessonId).toBe('c');
  expect(finished('a', 'a', 'b', 'c').resume?.lessonId).toBe('d');
});

it('offers nothing to continue once the rest of the track is finished', () => {
  for (const plan of [finished('d', 'd'), finished('b', 'b', 'c', 'd')]) {
    expect(plan.resume).toBeNull();
    expect(plan.others).toHaveLength(1);
  }
});

it('leaves out lessons that are not published any more', () => {
  expect(resumePlan(visit('a', 'ghost'), nextOf)).toEqual({ resume: null, others: [{ lessonId: 'a', anchor: null }] });
});
