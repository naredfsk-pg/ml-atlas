// Show/hide for the contents panels on narrow screens. CSS decides at which widths a panel can collapse.
document.querySelectorAll<HTMLButtonElement>('button[data-disclosure]').forEach((button) => {
  const panel = document.getElementById(button.getAttribute('aria-controls') ?? '');
  if (!panel) throw new Error('[ml-atlas] disclosure button without a panel');

  const isOpen = (): boolean => button.getAttribute('aria-expanded') === 'true';
  const isPart = (node: EventTarget | null): boolean => button.contains(node as Node) || panel.contains(node as Node);
  const setOpen = (open: boolean): void => {
    button.setAttribute('aria-expanded', String(open));
    panel.toggleAttribute('data-open', open);
  };
  button.addEventListener('click', () => setOpen(!isOpen()));
  // Following a link is what the panel was opened for.
  panel.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setOpen(false);
  });

  // An open panel covers the text, so it goes as soon as focus or a press lands somewhere else. What lies
  // between the button and the panel is not "somewhere else": Tab passes through it to reach the panel.
  const isOnTheWay = (node: Node): boolean =>
    Boolean(button.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    Boolean(panel.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING);
  document.addEventListener('focusin', ({ target }) => {
    if (!isPart(target) && !isOnTheWay(target as Node)) setOpen(false);
  });
  document.addEventListener('pointerdown', ({ target }) => {
    if (!isPart(target)) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    // The assistant's panel takes Escape for itself and says so.
    if (event.key !== 'Escape' || event.defaultPrevented || !isOpen()) return;
    setOpen(false);
    button.focus();
  });
});
