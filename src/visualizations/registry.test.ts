import { expect, it } from 'vitest';
import { visualizations } from './meta.ts';
import { simulationLoaders } from './registry.ts';

it('has a component for every simulation in meta.ts', () => {
  const simulations = Object.values(visualizations).filter((meta) => meta.kind === 'simulation');
  expect(Object.keys(simulationLoaders).sort()).toEqual(simulations.map((meta) => meta.id).sort());
});
