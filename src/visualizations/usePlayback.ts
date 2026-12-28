import { useEffect, useState } from 'react';

const STEP_MS = 1000;

export interface Playback {
  step: number;
  playing: boolean;
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
  reset(): void;
}

export function usePlayback(stepCount: number): Playback {
  const [{ step, playing }, setState] = useState({ step: 0, playing: false });
  const last = stepCount - 1;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setState((state) => {
        const following = Math.min(state.step + 1, last);
        return { step: following, playing: following < last };
      });
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [playing, last]);

  // Stepping by hand stops playback, so the timer never moves the reader off the step they chose.
  const goTo = (target: number) => setState({ step: Math.min(Math.max(target, 0), last), playing: false });

  return {
    step,
    playing,
    play: () => setState({ step: step >= last ? 0 : step, playing: true }),
    pause: () => setState({ step, playing: false }),
    previous: () => goTo(step - 1),
    next: () => goTo(step + 1),
    reset: () => goTo(0),
  };
}
