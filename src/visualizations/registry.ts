// Browser only. Each widget is its own chunk, fetched when a lesson actually shows it.
import type { ComponentType } from 'react';
import type { Locale } from '../contracts/core.ts';
import type { VisualizationMeta } from './meta.ts';

export interface WidgetProps {
  meta: VisualizationMeta;
  locale: Locale;
}

type Loader = () => Promise<{ default: ComponentType<WidgetProps> }>;

export const simulationLoaders: Readonly<Record<string, Loader>> = {
  'weighted-sum': () => import('./simulations/weighted-sum/WeightedSum.tsx'),
};

export function loadWidget(meta: VisualizationMeta): ReturnType<Loader> {
  if (meta.kind === 'diagram') return import('./DiagramViewport.tsx');
  const load = simulationLoaders[meta.id];
  return load ? load() : Promise.reject(new Error(`no component registered for simulation "${meta.id}"`));
}
