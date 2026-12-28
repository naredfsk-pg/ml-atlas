import { useState } from 'react';
import { ASK_STEP_EVENT, type SimulationSnapshot } from '../../../contracts/chat.ts';
import type { Locale } from '../../../contracts/core.ts';
import { t } from '../../../i18n/ui.ts';
import { PlaybackControls } from '../../PlaybackControls.tsx';
import type { WidgetProps } from '../../registry.ts';
import { formatValue, type SimulationInput } from '../../simulation.ts';
import { usePlayback } from '../../usePlayback.ts';
import { INDEXES, INPUT_HINT, ROW_LABELS, TABLE_LABEL, weightedSum, type Index, type Key } from './model.ts';

type Params = Record<Key, number>;
type Drafts = Record<Key, string>;

const byKey = <T,>(value: (input: SimulationInput<Key>) => T) =>
  Object.fromEntries(weightedSum.inputs.map((input) => [input.key, value(input)])) as Record<Key, T>;
const defaultParams = (): Params => byKey((input) => input.defaultValue);
const defaultDrafts = (): Drafts => byKey((input) => String(input.defaultValue));

export default function WeightedSum({ meta, locale }: WidgetProps) {
  const [params, setParams] = useState(defaultParams);
  const [drafts, setDrafts] = useState(defaultDrafts);
  const [invalid, setInvalid] = useState<ReadonlySet<Key>>(new Set());
  const steps = weightedSum.compute(params);
  const playback = usePlayback(steps.length);
  const step = steps[playback.step]!;
  const shown = new Map(step.values.map((value) => [value.key, formatValue(value.value)]));
  const output = shown.get('output');

  // A valid entry counts at once; an invalid one is only flagged when the reader leaves the field,
  // so half-typed numbers such as "-" are not reported as errors.
  const edit = (input: SimulationInput<Key>, draft: string) => {
    setDrafts((current) => ({ ...current, [input.key]: draft }));
    const value = parseEntry(input, draft);
    if (value === null) return;
    setParams((current) => ({ ...current, [input.key]: value }));
    setInvalid((current) => new Set([...current].filter((key) => key !== input.key)));
  };
  const check = (input: SimulationInput<Key>, draft: string) => {
    if (parseEntry(input, draft) === null) setInvalid((current) => new Set([...current, input.key]));
  };
  const reset = () => {
    setParams(defaultParams());
    setDrafts(defaultDrafts());
    setInvalid(new Set());
    playback.reset();
  };
  const ask = () => {
    const snapshot: SimulationSnapshot = {
      vizId: meta.id,
      stepIndex: playback.step,
      stepCount: steps.length,
      stepName: step.name[locale],
      inputs: weightedSum.inputs.map((input) => ({ label: input.label[locale], value: formatValue(params[input.key]) })),
      values: step.values.map((value) => ({ label: value.label[locale], value: formatValue(value.value) })),
    };
    window.dispatchEvent(new CustomEvent(ASK_STEP_EVENT, { detail: snapshot }));
  };

  const inputCell = (row: 'x' | 'w', index: Index) => {
    const input = weightedSum.inputs.find((candidate) => candidate.key === `${row}${index}`)!;
    return (
      <td key={index}>
        <input
          type="number"
          inputMode="decimal"
          min={input.min}
          max={input.max}
          step={input.step}
          value={drafts[input.key]}
          aria-label={input.label[locale]}
          aria-invalid={invalid.has(input.key)}
          aria-describedby={invalid.has(input.key) ? `${meta.id}-errors` : undefined}
          data-testid={`sim-input-${input.key}`}
          onChange={(event) => edit(input, event.currentTarget.value)}
          onBlur={(event) => check(input, event.currentTarget.value)}
          // A focused number input turns the wheel into steps. Letting go of focus gives the wheel back to
          // the page; cancelling the event instead would stop the page from scrolling too.
          onWheel={(event) => event.currentTarget.blur()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') check(input, event.currentTarget.value);
          }}
        />
      </td>
    );
  };

  return (
    <div className="sim">
      <div className="sim-status" aria-live="polite">
        <p>
          <span className="sim-count">
            {t(locale, 'sim.step')} <span data-testid="sim-step-index">{`${playback.step + 1} / ${steps.length}`}</span>
          </span>
          <strong data-testid="sim-step-name">{step.name[locale]}</strong>
          {playback.playing && <span className="sim-playing">{t(locale, 'sim.playing')}</span>}
        </p>
        <div className="sim-progress" aria-hidden="true">
          {steps.map((candidate, index) => (
            <span key={candidate.id} data-reached={index <= playback.step || undefined} />
          ))}
        </div>
      </div>

      <table className="sim-table" aria-label={TABLE_LABEL[locale]}>
        <tbody>
          {(['x', 'w'] as const).map((row) => (
            <tr key={row} data-active={step.id === 'inputs' || undefined}>
              <th scope="row">{ROW_LABELS[row][locale]}</th>
              {INDEXES.map((index) => inputCell(row, index))}
            </tr>
          ))}
          <tr data-active={step.id === 'multiply' || undefined}>
            <th scope="row">{ROW_LABELS.p[locale]}</th>
            {INDEXES.map((index) => (
              <td key={index}>
                <Result locale={locale} name={`p${index}`} value={shown.get(`p${index}`)} />
              </td>
            ))}
          </tr>
          <tr data-active={step.id === 'sum' || undefined}>
            <th scope="row">{ROW_LABELS.output[locale]}</th>
            <td colSpan={INDEXES.length}>
              <Result locale={locale} name="output" value={output} />
            </td>
          </tr>
        </tbody>
      </table>

      <p className="sim-formula">{formula(locale, step.id, params, shown)}</p>

      <div id={`${meta.id}-errors`} className="sim-errors" role="status">
        {weightedSum.inputs
          .filter((input) => invalid.has(input.key))
          .map((input) => (
            <p key={input.key}>
              {t(locale, 'sim.invalid', {
                name: input.label[locale],
                min: input.min,
                max: input.max,
                value: formatValue(params[input.key]),
              })}
            </p>
          ))}
      </div>

      <PlaybackControls locale={locale} playback={playback} stepCount={steps.length} onReset={reset} />
      <button type="button" className="button sim-ask" data-testid="sim-ask-step" onClick={ask}>
        {t(locale, 'sim.ask')}
      </button>
    </div>
  );
}

function Result({ locale, name, value }: { locale: Locale; name: string; value: string | undefined }) {
  if (value !== undefined) return <span data-testid={`sim-value-${name}`}>{value}</span>;
  return (
    <span className="sim-pending">
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">{t(locale, 'sim.notComputed')}</span>
    </span>
  );
}

/** The arithmetic of the current step, written with the same numbers the table shows. */
function formula(locale: Locale, stepId: string, params: Params, shown: ReadonlyMap<string, string>): string {
  const operand = (n: number) => (n < 0 ? `(${formatValue(n)})` : formatValue(n));
  if (stepId === 'multiply') {
    return INDEXES.map((i) => `${operand(params[`w${i}`])} × ${operand(params[`x${i}`])} = ${shown.get(`p${i}`)}`).join(' ·  ');
  }
  if (stepId === 'sum') {
    return `${INDEXES.map((i) => shown.get(`p${i}`)).join(' + ')} = ${shown.get('output')}`;
  }
  return INPUT_HINT[locale];
}

function parseEntry(input: SimulationInput<Key>, draft: string): number | null {
  if (draft.trim() === '') return null;
  const value = Number(draft);
  return Number.isFinite(value) && value >= input.min && value <= input.max ? value : null;
}
