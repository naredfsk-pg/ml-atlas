import type { SimulationSnapshot } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { visualizations } from '../visualizations/meta.ts';
import { compactEntries } from './compactEntries.ts';
import type { AttachableLesson } from './useChat.ts';

interface Props {
  locale: Locale;
  lesson: AttachableLesson | null;
  snapshot: SimulationSnapshot | null;
  /** Present when the lesson on screen was taken off and can be put back. */
  onAttachLesson: (() => void) | null;
  onRemoveLesson: () => void;
  onRemoveSnapshot: () => void;
}

export function ContextChips({ locale, lesson, snapshot, onAttachLesson, onRemoveLesson, onRemoveSnapshot }: Props) {
  if (!lesson && !snapshot && !onAttachLesson) return null;

  return (
    <div className="chat-context">
      {(lesson || snapshot) && <p>{t(locale, 'chat.context')}</p>}
      {/* The values just asked about come first: on a short screen only the top of this box shows. */}
      {snapshot && (
        <div className="chat-chip" data-testid="chat-context-snapshot">
          <span>
            {t(locale, 'chat.contextSnapshot', {
              viz: visualizations[snapshot.vizId]?.label[locale] ?? snapshot.vizId,
              step: snapshot.stepIndex + 1,
              count: snapshot.stepCount,
              name: snapshot.stepName,
            })}
            <span className="chat-chip-detail">{compactEntries([...snapshot.inputs, ...snapshot.values])}</span>
          </span>
          <Remove label={t(locale, 'chat.removeSnapshot')} onClick={onRemoveSnapshot} />
        </div>
      )}
      {lesson && (
        <div className="chat-chip" data-testid="chat-context-lesson">
          <span>{t(locale, 'chat.contextLesson', { title: lesson.title })}</span>
          <Remove label={t(locale, 'chat.removeLesson')} onClick={onRemoveLesson} />
        </div>
      )}
      {onAttachLesson && (
        <button type="button" className="button" data-testid="chat-attach-lesson" onClick={onAttachLesson}>
          {t(locale, 'chat.attachLesson')}
        </button>
      )}
    </div>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="button chat-remove" data-testid="chat-context-remove" aria-label={label} onClick={onClick}>
      <span aria-hidden="true">×</span>
    </button>
  );
}
