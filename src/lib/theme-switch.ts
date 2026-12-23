import { blueprintEntryFor, defaultPathFor, galleryEntryFor, THEME_PREF_KEY } from './theme-paths';

/** A ride changes the URL without rendering a new transit header. */
export function updateTransitThemeLinks(): void {
  document.querySelectorAll<HTMLAnchorElement>('a.transit-theme-switch').forEach((link) => {
    link.href = defaultPathFor(location.pathname);
  });
  document.querySelectorAll<HTMLAnchorElement>('a.blueprint-theme-switch').forEach((link) => {
    link.href = blueprintEntryFor(location.pathname);
  });
  document.querySelectorAll<HTMLAnchorElement>('a.gallery-theme-switch').forEach((link) => {
    link.href = galleryEntryFor(location.pathname);
  });
}

function bindThemePreferenceLinks(): void {
  updateTransitThemeLinks();
  document.querySelectorAll<HTMLElement>('[data-theme-pref]').forEach((link) => {
    if (link.dataset.themePrefBound === '1') return;
    link.dataset.themePrefBound = '1';
    link.addEventListener('click', () => {
      const preference = link.dataset.themePref;
      // Stored only: no page reads it to redirect (a stored preference never moves a visitor off the address
      // they asked for; theme-switch.spec.ts).
      if (preference !== 'default' && preference !== 'transit' && preference !== 'blueprint' && preference !== 'gallery') return;
      try {
        localStorage.setItem(THEME_PREF_KEY, preference);
      } catch {
        // Navigation must still work when storage is unavailable.
      }
    });
  });
}

document.addEventListener('astro:page-load', bindThemePreferenceLinks);
if (document.readyState !== 'loading') bindThemePreferenceLinks();
else document.addEventListener('DOMContentLoaded', bindThemePreferenceLinks, { once: true });
