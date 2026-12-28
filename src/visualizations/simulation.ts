import type { LocalizedText } from '../contracts/core.ts';

export interface SimulationInput<K extends string> {
  key: K;
  label: LocalizedText;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
}

export interface SimulationValue {
  key: string;
  label: LocalizedText;
  value: number; // full precision
}

export interface SimulationStep {
  id: string;
  name: LocalizedText;
  values: readonly SimulationValue[]; // everything computed up to and including this step
}

export interface SimulationModel<K extends string> {
  inputs: readonly SimulationInput<K>[];
  compute(params: Readonly<Record<K, number>>): readonly SimulationStep[]; // no DOM, no clock
}

/** Rounding happens only here, at display time. */
export const formatValue = (n: number): string => String(Number(n.toFixed(4)));
