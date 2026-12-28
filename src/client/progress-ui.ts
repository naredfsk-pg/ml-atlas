// Reflects reading progress: visit history, "finished" toggle, read marks and the home page's way back in.
import {
  createProgressStore,
  PROGRESS_KEY,
  recordVisit,
  resumePlan,
  type ProgressV1,
  type RecentLesson,
} from '../progress/storage.ts';
import { currentSection, watchSection } from './current-section.ts';

/** What the home page embeds about each published lesson, keyed by id. */
export interface LessonEntry {
  url: string;
  title: string;
  next: string | null;
  /** Heading text by anchor. */
  sections: Record<string, string>;
}

const store = createProgressStore(() => window.localStorage);
const article = document.querySelector<HTMLElement>('[data-progress-lesson]');
const lessonId = article?.dataset.progressLesson;
const markButton = article?.querySelector<HTMLButtonElement>('[data-testid="mark-read"]');
const warning = article?.querySelector<HTMLElement>('[data-testid="storage-warning"]');

// Opening a lesson at its top must not forget how far it was read before.
const syncPosition = lessonId
  ? watchSection((anchor, initial) => visit(initial ? (anchor ?? undefined) : anchor))
  : undefined;

markButton?.addEventListener('click', () => {
  if (!lessonId) return;
  // Written now, not a frame later: a late write from this tab could undo what another tab saves next.
  syncPosition?.();
  // What the button shows decides, not what storage holds: another tab may have changed it since.
  const finished = markButton.getAttribute('aria-pressed') !== 'true';
  showWarning(
    store.save((progress) => {
      const others = progress.readLessonIds.filter((id) => id !== lessonId);
      return { ...progress, readLessonIds: finished ? [...others, lessonId] : others };
    }),
  );
  render();
});

window.addEventListener('storage', (event) => {
  if (event.key === PROGRESS_KEY || event.key === null) render();
});
// A page restored from the back/forward cache still shows the state from when it was left.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) revisit();
});
// Coming back to a lesson's tab is reading it again, whatever was looked up in another tab meanwhile.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') revisit();
});

render();

function revisit(): void {
  visit(currentSection() ?? undefined);
  render();
}

function visit(anchor: string | null | undefined): void {
  if (lessonId) showWarning(store.save((progress) => recordVisit(progress, lessonId, anchor)));
}

function render(): void {
  const progress = store.load();
  const { readLessonIds } = progress;
  document.querySelectorAll<HTMLAnchorElement>('[data-testid="lesson-link"]').forEach((link) => {
    link.toggleAttribute('data-read', readLessonIds.includes(link.dataset.lessonId ?? ''));
  });
  markButton?.setAttribute('aria-pressed', String(readLessonIds.includes(lessonId ?? '')));
  renderResume(progress);
}

/** The home page's links back into the lessons. Lessons that are not published any more are left out. */
function renderResume(progress: ProgressV1): void {
  const slot = document.querySelector<HTMLElement>('[data-continue]');
  const data = document.querySelector('[data-lessons]');
  if (!slot || !data) return;
  const lessons = JSON.parse(data.textContent ?? '') as Record<string, LessonEntry>;
  const published = (id: string) => (Object.hasOwn(lessons, id) ? lessons[id] : undefined);
  const { resume, others } = resumePlan(progress, (id) => published(id)?.next);
  // Another tab can trigger this while one of these links has focus.
  const focused = slot.contains(document.activeElement) ? (document.activeElement as HTMLAnchorElement) : null;
  slot.replaceChildren();

  if (resume) {
    const block = cloneTemplate('[data-resume-template]');
    const link = block.querySelector('a')!;
    // Both wordings travel in the template, so that reading pages need not download the whole string table.
    const label = block.querySelector<HTMLElement>('[data-resume-label]')!;
    const { continued, next } = label.dataset;
    label.textContent = (resume.lessonId === progress.lastLessonId ? continued : next)!;
    fillPlace(link, block.querySelector('[data-resume-place]')!, resume, published(resume.lessonId)!);
    slot.append(block);
  }
  if (others.length > 0) {
    const block = cloneTemplate('[data-recent-template]');
    block.querySelector('ul')!.append(
      ...others.map((entry) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.dataset.testid = 'recent-lesson';
        fillPlace(link, link, entry, published(entry.lessonId)!);
        item.append(link);
        return item;
      }),
    );
    slot.append(block);
  }
  if (!focused) return;
  const links = [...slot.querySelectorAll('a')];
  (links.find((link) => link.pathname === focused.pathname) ?? links[0])?.focus({ preventScroll: true });
}

function fillPlace(link: HTMLAnchorElement, label: Element, place: RecentLesson, lesson: LessonEntry): void {
  // An anchor saved before the lesson was edited may no longer exist.
  const section = place.anchor === null ? undefined : lesson.sections[place.anchor];
  link.href = section === undefined ? lesson.url : `${lesson.url}#${place.anchor}`;
  label.textContent = section === undefined ? lesson.title : `${lesson.title} › ${section}`;
}

// A declaration, not a `const`: the first render runs above this line.
function cloneTemplate(selector: string): DocumentFragment {
  return document.querySelector<HTMLTemplateElement>(selector)!.content.cloneNode(true) as DocumentFragment;
}

function showWarning(persisted: boolean): void {
  if (warning && !persisted) warning.hidden = false;
}
