// Whether the document is showing a gallery page now. Gallery's scripts are modules that live for the visit, and
// their listeners are on document and window, so they outlive a gallery page if the router ever swaps in another
// theme's page (transit's home also has a `.home`). Every listener of theirs asks this first; a theme hop is a
// full page load (data-astro-reload), so normally the answer never changes within a visit.
export const inGallery = () => document.documentElement.classList.contains('theme-gallery');
