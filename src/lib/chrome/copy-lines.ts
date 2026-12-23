// Copy buttons for install commands written into article markdown as
// <div class="copy-lines"> blocks. One delegated listener serves every page and
// every theme, so client-side navigations need no re-binding. The styles
// (styles/copy-lines.css) load from each layout's head, not from here: a
// script-imported sheet is dropped when the router swaps the head on back/forward.

const RESET_MS = 1600;
let installed = false;

// "Copied" is said through a polite live region: a changed aria-label on the focused button is not reliably read.
// The router replaces <body>, so the region is put back on each page; it must be in the page before its words
// change, or the change is not announced.
const STATUS_CLASS = 'copy-lines-status';
function statusRegion(): HTMLElement {
  let region = document.body.querySelector<HTMLElement>(`:scope > .${STATUS_CLASS}`);
  if (!region) {
    region = document.createElement('span');
    region.className = STATUS_CLASS;
    region.setAttribute('role', 'status');
    region.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.append(region);
  }
  return region;
}

export function installCopyLines(): void {
  if (installed) return;
  installed = true;
  statusRegion();
  document.addEventListener('astro:page-load', () => statusRegion());
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('.copy-line-btn');
    const code = button?.closest('.copy-line')?.querySelector('code');
    if (!button || !code) return;
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      // For the classic theme's sound (scripts/swiss/sound.ts); nothing listens elsewhere.
      document.dispatchEvent(new CustomEvent('sw-copied', { detail: { ok: true } }));
      // the gallery writes its interface in lower case; the other themes keep their sentence case
      const copied = document.documentElement.classList.contains('theme-gallery') ? 'copied' : 'Copied';
      const region = statusRegion();
      button.classList.add('is-copied');
      button.setAttribute('aria-label', copied);
      region.textContent = copied;
      window.setTimeout(() => {
        button.classList.remove('is-copied');
        button.setAttribute('aria-label', 'Copy command');
        region.textContent = '';
      }, RESET_MS);
    } catch {
      document.dispatchEvent(new CustomEvent('sw-copied', { detail: { ok: false } }));
      getSelection()?.selectAllChildren(code);
    }
  });
}
