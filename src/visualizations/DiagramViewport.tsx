import { useLayoutEffect, useRef, useState } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { DiagramStage, type DiagramMeta } from './DiagramStage.tsx';
import type { WidgetProps } from './registry.ts';

export default function DiagramViewport({ meta, locale }: WidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  if (meta.kind !== 'diagram') throw new Error(`"${meta.id}" is not a diagram`);

  return (
    <>
      <DiagramStage meta={meta} locale={locale} expand={{ ref: expandButton, open: () => setExpanded(true) }} />
      {expanded && (
        <ExpandedDiagram
          meta={meta}
          locale={locale}
          onClose={() => {
            setExpanded(false);
            expandButton.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function ExpandedDiagram({ meta, locale, onClose }: { meta: DiagramMeta; locale: Locale; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => dialog.current!.showModal(), []);
  const titleId = `${meta.id}-dialog-title`;

  return (
    <dialog ref={dialog} className="diagram-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="diagram-dialog-header">
        <p id={titleId} className="viz-label">
          {meta.label[locale]}
        </p>
        <button type="button" className="button" data-testid="diagram-close" onClick={() => dialog.current!.close()}>
          {t(locale, 'diagram.close')}
        </button>
      </div>
      <DiagramStage meta={meta} locale={locale} />
    </dialog>
  );
}
