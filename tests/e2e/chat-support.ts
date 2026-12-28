import type { APIRequestContext, Locator, Page } from '@playwright/test';
import type { ChatSource } from '../../src/contracts/chat.ts';
import { MOCK_MODEL_URL } from './env.ts';
import { expect } from './support.ts';

export interface MockStats { requests: number; aborted: number }
export interface ModelRequest {
  model: string;
  stream: boolean;
  messages: { role: string; content: string }[];
}

export async function openChat(page: Page): Promise<Locator> {
  await page.getByTestId('chat-open').click();
  const panel = page.getByTestId('chat-panel');
  await expect(panel).toBeVisible();
  return panel;
}

export async function openReadyChat(page: Page): Promise<Locator> {
  const panel = await openChat(page);
  await expect(page.locator('html')).toHaveAttribute('data-chat', 'ready');
  await expect(page.getByTestId('chat-input')).toBeEnabled();
  return panel;
}

export const answers = (page: Page): Locator => page.locator('[data-testid="chat-message"][data-role="assistant"]');
export const questions = (page: Page): Locator => page.locator('[data-testid="chat-message"][data-role="user"]');

export async function ask(page: Page, question: string): Promise<void> {
  await page.getByTestId('chat-input').fill(question);
  await page.getByTestId('chat-send').click();
}

export async function askAndWait(page: Page, question: string): Promise<Locator> {
  const before = await answers(page).count();
  await ask(page, question);
  await expect(answers(page)).toHaveCount(before + 1);
  const answer = answers(page).last();
  await expect(answer).toHaveAttribute('data-state', 'done');
  return answer;
}

/** Replaces the model: the next answers are exactly this text, followed by these sources. */
export async function answerWith(page: Page, text: string, sources: readonly ChatSource[] = []): Promise<void> {
  const event = (name: string, data: unknown): string => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const body = event('delta', { text }) + event('sources', { sources }) + event('done', {});
  await page.route('**/api/chat', (route) => route.fulfill({ contentType: 'text/event-stream', body }));
}

export async function mockStats(request: APIRequestContext): Promise<MockStats> {
  const response = await request.get(`${MOCK_MODEL_URL}/__mock/stats`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as MockStats;
}

export async function lastModelRequest(request: APIRequestContext): Promise<ModelRequest> {
  const response = await request.get(`${MOCK_MODEL_URL}/__mock/last-request`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as ModelRequest;
}
