import { useRef } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { useKeepFocus } from './useKeepFocus.ts';
import type { Playback } from './usePlayback.ts';

interface Props {
  locale: Locale;
  playback: Playback;
  stepCount: number;
  onReset: () => void;
}

export function PlaybackControls({ locale, playback, stepCount, onReset }: Props) {
  const container = useRef<HTMLDivElement>(null);
  useKeepFocus(container);
  const { step, playing } = playback;

  return (
    <div className="viz-toolbar" role="group" aria-label={t(locale, 'sim.controls')} ref={container}>
      <button
        type="button"
        className="button"
        data-testid="sim-prev"
        data-focus-fallback="sim-next"
        disabled={step === 0}
        onClick={playback.previous}
      >
        {t(locale, 'sim.prev')}
      </button>
      <button
        type="button"
        className="button button--primary"
        data-testid="sim-next"
        data-focus-fallback="sim-prev"
        disabled={step === stepCount - 1}
        onClick={playback.next}
      >
        {t(locale, 'sim.next')}
      </button>
      <button
        type="button"
        className="button"
        data-testid="sim-play"
        data-focus-fallback="sim-pause"
        disabled={playing}
        onClick={playback.play}
      >
        {t(locale, 'sim.play')}
      </button>
      <button
        type="button"
        className="button"
        data-testid="sim-pause"
        data-focus-fallback="sim-play"
        disabled={!playing}
        onClick={playback.pause}
      >
        {t(locale, 'sim.pause')}
      </button>
      <button type="button" className="button" data-testid="sim-reset" onClick={onReset}>
        {t(locale, 'sim.reset')}
      </button>
    </div>
  );
}
