import type { SnapshotEntry } from '../contracts/chat.ts';

const INDEXED = /^(.*?)\d+$/;

/** Numbered labels that follow each other share one name: `x = 1, 2, 3 · w = 0.2, 0.3, 0.5`. */
export function compactEntries(entries: readonly SnapshotEntry[]): string {
  const groups: { name: string; indexed: boolean; values: string[] }[] = [];
  for (const { label, value } of entries) {
    const stem = INDEXED.exec(label)?.[1];
    const name = stem || label;
    const indexed = Boolean(stem);
    const last = groups.at(-1);
    if (indexed && last?.indexed && last.name === name) last.values.push(value);
    else groups.push({ name, indexed, values: [value] });
  }
  return groups.map(({ name, values }) => `${name} = ${values.join(', ')}`).join(' · ');
}
