import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { rank, type SearchIndex, type SearchResult } from '../search/rank.ts';

const locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'th';
const input = find<HTMLInputElement>('[data-testid="search-input"]');
const list = find<HTMLOListElement>('[data-testid="search-results"]');
const empty = find<HTMLDivElement>('[data-testid="search-empty"]');
const emptyText = find<HTMLParagraphElement>('[data-search-empty-text]');
const count = find<HTMLParagraphElement>('[data-search-count]');
const failure = find<HTMLParagraphElement>('[data-search-error]');
const template = find<HTMLTemplateElement>('[data-search-result-template]');

let index: SearchIndex | null = null;

input.value = new URLSearchParams(location.search).get('q') ?? '';
input.addEventListener('input', () => {
  // Results first: a browser may refuse to rewrite the address after many edits in a short time.
  render();
  const url = new URL(location.href);
  if (input.value) url.searchParams.set('q', input.value);
  else url.searchParams.delete('q');
  history.replaceState(history.state, '', url);
});
input.form?.addEventListener('submit', (event) => event.preventDefault());
// Arriving without a query means the reader came to type one.
if (!input.value) input.focus();

try {
  const response = await fetch('/search-index.json');
  if (!response.ok) throw new Error(`search index request failed with status ${response.status}`);
  index = (await response.json()) as SearchIndex;
  render();
} catch (error) {
  console.error('[ml-atlas] cannot load the search index', error);
  failure.hidden = false;
}

function render(): void {
  if (!index) return;
  const query = input.value.trim();
  const results = rank(index, query, locale);
  list.replaceChildren(...results.map(resultItem));
  count.textContent = results.length > 0 ? t(locale, 'search.count', { count: results.length }) : '';
  empty.hidden = query === '' || results.length > 0;
  emptyText.textContent = empty.hidden ? '' : t(locale, 'search.empty', { query });
}

function resultItem(result: SearchResult): DocumentFragment {
  const item = template.content.cloneNode(true) as DocumentFragment;
  const link = item.querySelector('a')!;
  link.href = result.url;
  link.dataset.lessonId = result.lessonId;
  item.querySelector('[data-result-title]')!.textContent = result.title;
  item.querySelector('[data-result-summary]')!.textContent = result.summary;
  const alias = item.querySelector<HTMLElement>('[data-testid="search-match"]')!;
  if (result.alias === null) alias.remove();
  else alias.textContent = t(locale, 'search.aliasMatch', { alias: result.alias });
  const heading = item.querySelector<HTMLElement>('[data-result-heading]')!;
  if (result.heading === null) heading.remove();
  else heading.textContent = t(locale, 'search.headingMatch', { heading: result.heading });
  return item;
}

function find<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`[ml-atlas] search page is missing ${selector}`);
  return element;
}
