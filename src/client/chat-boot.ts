// On every page: the header button, the "ask about this step" event and the chat status. The panel itself
// (and React) is only fetched when the reader first asks for it.
import { refreshStatus } from '../chat/api.ts';
import type { ChatPanelHandle } from '../chat/mount.tsx';
import { ASK_STEP_EVENT } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';

const locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'th';
const opener = document.querySelector<HTMLButtonElement>('[data-testid="chat-open"]')!;
let panel: Promise<ChatPanelHandle> | undefined;
let loaded = false;

opener.addEventListener('click', () => {
  // A second press while the panel is still on its way would only close it again as soon as it arrives.
  if (panel && !loaded) return;
  void withPanel((chat) => chat.toggle());
});
document.querySelectorAll('[data-open-chat]').forEach((button) => {
  button.addEventListener('click', () => void withPanel((chat) => chat.open()));
});
window.addEventListener(ASK_STEP_EVENT, (event) => void withPanel((chat) => chat.attach(event.detail)));
// After the listeners: the status is what makes the "ask about this step" buttons visible.
void refreshStatus();

async function withPanel(use: (chat: ChatPanelHandle) => void): Promise<void> {
  opener.setAttribute('aria-busy', 'true');
  try {
    panel ??= import('../chat/mount.tsx').then(({ mountChatPanel }) => mountChatPanel(locale, lessonOnPage(), opener));
    const chat = await panel;
    loaded = true;
    removeLoadFailure();
    use(chat);
  } catch (error) {
    panel = undefined;
    console.warn('[ml-atlas] cannot open the assistant', error);
    showLoadFailure();
  } finally {
    opener.removeAttribute('aria-busy');
  }
}

function lessonOnPage() {
  const article = document.querySelector<HTMLElement>('[data-progress-lesson]');
  if (!article) return null;
  return {
    id: article.dataset.progressLesson!,
    title: article.querySelector('[data-testid="lesson-title"]')!.textContent,
  };
}

function showLoadFailure(): void {
  const message = document.createElement('p');
  message.className = 'chat-load-error';
  message.setAttribute('role', 'alert');
  // The text travels on the button so that reading pages need not download the whole string table.
  message.textContent = opener.dataset.loadFailed!;
  removeLoadFailure();
  opener.closest('header')!.after(message);
}

function removeLoadFailure(): void {
  document.querySelector('.chat-load-error')?.remove();
}
