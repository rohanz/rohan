// Transit's theme menu (components/TransitThemeSwitch.astro), as gallery's ThemeMenu behaves: the pill opens
// and closes it; Escape, a press elsewhere, the focus leaving it and choosing a theme close it; ArrowDown and
// ArrowUp open it and walk its links, round at the ends. The header is replaced on every router swap, so the
// listeners are delegated from the document, installed once, and look the menu up when an event comes.

function parts(from: EventTarget | null) {
  const root = from instanceof Element ? from.closest<HTMLElement>('.tt-themes') : null;
  if (!root) return null;
  return {
    root,
    box: root.querySelector<HTMLButtonElement>('.tt-theme-box')!,
    list: root.querySelector<HTMLUListElement>('.tt-theme-menu')!,
    links: [...root.querySelectorAll<HTMLAnchorElement>('.tt-theme-menu a')],
  };
}

function setOpen(m: NonNullable<ReturnType<typeof parts>>, open: boolean) {
  m.list.hidden = !open;
  m.box.setAttribute('aria-expanded', String(open));
}

function closeAll(except?: Element) {
  for (const root of document.querySelectorAll<HTMLElement>('.tt-themes')) {
    if (root === except) continue;
    const m = parts(root);
    if (m && !m.list.hidden) setOpen(m, false);
  }
}

document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const m = parts(target);
  if (!m) return;
  if (target.closest('.tt-theme-box')) setOpen(m, m.box.getAttribute('aria-expanded') !== 'true');
  else if (target.closest('.tt-theme-menu a')) setOpen(m, false);
});

document.addEventListener('pointerdown', (e) => {
  closeAll(parts(e.target)?.root);
});

document.addEventListener('focusout', (e) => {
  const m = parts(e.target);
  if (m && !m.root.contains((e as FocusEvent).relatedTarget as Node | null)) setOpen(m, false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const open = [...document.querySelectorAll<HTMLElement>('.tt-themes')].map(parts).find((m) => m && !m.list.hidden);
    if (!open) return;
    setOpen(open, false);
    open.box.focus();
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const m = parts(document.activeElement);
  if (!m) return;
  e.preventDefault();
  setOpen(m, true);
  // from the pill: the first link (down) or the last (up); in the list: the next or previous, round
  const at = m.links.indexOf(document.activeElement as HTMLAnchorElement);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  m.links[at < 0 ? (step > 0 ? 0 : m.links.length - 1) : (at + step + m.links.length) % m.links.length]?.focus();
});

// a page restored from the back/forward cache comes back as it was left: closed, not open on the link chosen
addEventListener('pageshow', (e) => { if (e.persisted) closeAll(); });
document.addEventListener('astro:before-swap', () => closeAll());
