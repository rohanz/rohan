// The gallery home page's behaviour (pages/gallery/index.astro; styles/gallery/home.css). On the stage (desktop)
// every layer and slide carries data-at: 0 in its frame, -1 gone out of the top, 1 waiting below. show() sets it
// and CSS does the rest (slides and menus travel, drawings draw, text rolls), so scrolling back reverses by
// itself and an interrupted change simply retargets. Scrolling and snapping are the browser's own: this file
// reads how far the page has been scrolled and never sets a position. It starts a scroll in three places only,
// all scrollIntoView() on a stop: a chip, a closed menu row, and a jump that stopped short.
//
// Lifecycle (AGENTS.md, "Gallery theme"): attached on astro:page-load when the page is home, taken off on
// astro:before-swap. A change of stop is announced as `gl:stop` on document for the sound script.

import { inGallery } from './here';

interface Stop {
  id: string;
  group: number;
  /** the project's place in its category (0 or 1); undefined on the first and closing screens */
  k?: number;
}

/** Going down, a stop is shown once the page is LEAD of a stop's height past the one before it (going up, that
 *  far above the one after it), so a change starts as the scroll does and not when the next stop is half in.
 *  LEAD is never less than LEAD_PX: one wheel notch (about 120px) is pulled back by the snap and must not start
 *  a change that is then undone. The direction turns only after TURN of a stop the other way, and within one
 *  direction the stop only moves that way, so a page held near a threshold cannot flicker. LEAD > TURN, so a
 *  small scroll the snap pulls back turns round on the way back and returns the first stop. */
const LEAD = 0.14, LEAD_PX = 130, TURN = 0.03;
/** A trackpad goes on sending wheel events for a second after the fingers lift: for CLICK_WINS ms after a click
 *  on a link to a stop a wheel does not take the page back, and a scroll that ends short is started again. A
 *  jump always ends, at the latest after GOAL_MAX ms (for a browser with no scrollend event). */
const CLICK_WINS = 1200, GOAL_MAX = 3000;
/** How long the visitor must be still before the "next" chip shows. */
const HINT_AFTER = 1500;

let teardown: Array<() => void> = [];
function on<T extends EventTarget>(target: T, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) {
  target.addEventListener(type, fn, opts);
  teardown.push(() => target.removeEventListener(type, fn, opts));
}

function init() {
  const home = document.querySelector<HTMLElement>('.home');
  if (!home || !inGallery()) return; // another page (transit's home has a .home too)
  const stage = home.querySelector<HTMLElement>('.stage')!;

  const stopEls = [...home.querySelectorAll<HTMLElement>('.stop')];
  const STOPS: Stop[] = stopEls.map((el) => ({ id: el.id, group: +el.dataset.group!, k: el.dataset.k === undefined ? undefined : +el.dataset.k }));
  const last = STOPS.length - 1;
  const clamp = (n: number) => Math.min(last, Math.max(0, n));
  const stopsOf = (g: number) => STOPS.map((s, i) => ({ ...s, i })).filter((s) => s.group === g);

  // ---------- the drawings' dash ----------
  // shared.css draws a stroke by moving one dash along it. With non-scaling strokes Chrome measures the dash on
  // screen, so a dash of 1 covers a whole stroke only while the drawing is at most 400px (its viewBox): above
  // that the strokes stopped part drawn. --dash is the drawing's size on screen over 400, and a hundredth more
  // so that rounding never leaves a gap; set before the first stop is shown and whenever a drawing changes size.
  // .sizing switches the strokes' transitions off meanwhile (a dash changing length under a moving offset
  // flickers).
  const motifs = [...home.querySelectorAll<SVGSVGElement>('.motif')];
  const fit = () => {
    home.classList.add('sizing');
    for (const el of motifs) {
      const box = el.getBoundingClientRect(), d = ((Math.min(box.width, box.height) / 400) * 1.01).toFixed(3);
      if (box.width && el.style.getPropertyValue('--dash') !== d) el.style.setProperty('--dash', d);
    }
    void home.offsetWidth;
    home.classList.remove('sizing');
  };
  fit();
  const sized = new ResizeObserver(fit);
  motifs.forEach((el) => sized.observe(el));
  teardown.push(() => sized.disconnect());

  // Stacked layout: each stop's drawing is drawn once, when the stop reaches the middle of the window.
  const mid = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); mid.unobserve(e.target); }
  }, { rootMargin: '-50% 0px -50% 0px' });
  stopEls.forEach((el) => mid.observe(el));
  teardown.push(() => mid.disconnect());

  // ---------- the stacked layout's progress line ----------
  // Its fill is how far down the page the visitor is (--reach, 0 to 1, one write per scroll event); its ticks sit
  // where each stop comes under the menu bar (its scroll margin), as a share of the page's scroll, so they are
  // as unevenly spaced as the stops are tall. Laid out again when the page changes height (paintings load).
  // Nothing to do on the stage, which has the rail.
  const track = home.querySelector<HTMLElement>('.track')!;
  const marks = [...track.querySelectorAll<HTMLElement>('b')];
  let span = 0;
  const along = () => { if (span) track.style.setProperty('--reach', Math.min(1, Math.max(0, scrollY / span)).toFixed(4)); };
  const lay = () => {
    span = track.offsetHeight ? Math.max(1, document.documentElement.scrollHeight - innerHeight) : 0;
    if (!span) return;
    marks.forEach((b, k) => {
      const at = stopEls[k].offsetTop - parseFloat(getComputedStyle(stopEls[k]).scrollMarginTop);
      b.style.setProperty('--i', Math.min(1, Math.max(0, at / span)).toFixed(4));
    });
    along();
  };
  lay();
  on(window, 'scroll', along, { passive: true });
  on(window, 'resize', lay);
  const regrown = new ResizeObserver(lay);
  regrown.observe(home);
  teardown.push(() => regrown.disconnect());

  // ---------- the stop shown: the one mechanism everything on the stage hangs off ----------
  const frame = (name: string) => [...stage.querySelector(`[data-frame="${name}"]`)!.children] as HTMLElement[];
  const lefts = frame('left'), slides = frame('centre'), rights = frame('right');
  const rows = [...stage.querySelectorAll<HTMLElement>('.dish[data-row]')];
  const rail = stage.querySelector<HTMLElement>('.rail')!;
  let active = -1;

  function place(els: HTMLElement[], to: number, from: number) {
    els.forEach((el, i) => {
      const at = Math.sign(i - to);
      if (+el.dataset.at! === at) return;
      // Only the one leaving and the one arriving may be seen moving; anything else changing sides (a jump over
      // several stops) is put there at once, or it would cross the frame on its way.
      const unseen = i !== to && i !== from;
      if (unseen) el.classList.add('still');
      el.dataset.at = String(at);
      el.inert = at !== 0; // out of the frame: out of the tab order and the accessibility tree too
      if (unseen) { void el.offsetWidth; el.classList.remove('still'); }
    });
  }

  function show(next: number, instant = false) {
    if (next === active) return;
    const to = STOPS[next], from = STOPS[active] ?? { group: -1 }, forward = next > active;
    const focused = stage.contains(document.activeElement) ? document.activeElement : null;
    const was = active;
    active = next;
    stage.classList.toggle('still', instant);
    // The rail's line is drawn to this stop at the panels' pace, and its ticks inked as it reaches them
    // (home.css, .rail).
    rail.style.setProperty('--reach', String(next / last));
    stage.classList.toggle('at-top', next === 0);
    // A step to another category moves all three panels a beat apart; within one, only two move, together.
    stage.style.setProperty('--beat', to.group === from.group ? '0ms' : '70ms');
    if (!instant) {
      document.dispatchEvent(new CustomEvent('gl:stop', { detail: { forward, opens: to.group !== from.group, group: to.group } }));
    }
    // Menu rows: in the current category the current project is open; in the others the row nearest this stop,
    // so a menu arrives already as it will be seen. An open row links to its project, a closed one to its stop.
    for (const row of rows) {
      const i = +row.dataset.row!, s = STOPS[i], mates = stopsOf(s.group);
      const open = i === Math.min(Math.max(next, mates[0].i), mates.at(-1)!.i);
      row.classList.toggle('is-open', open);
      // What a closed row folds away (placing, line, "read more") is only faded and clipped by CSS, and the pill
      // stays visible while it fades: all of it is taken out of reach here, at once.
      for (const part of row.querySelectorAll<HTMLElement>('.dish-more')) part.inert = !open;
      const more = row.querySelector('.more')!;
      row.querySelector('.dish-name a')!.setAttribute('href', open ? more.getAttribute('href')! : `#${s.id}`);
      if (open) row.closest<HTMLElement>('.layer')!.style.setProperty('--row', String(s.k));
    }
    // Rows animate only inside the menu in its frame (home.css); flushing styles here applies the changes above
    // to the arriving menu while it is still out of it.
    void stage.offsetWidth;
    place(lefts, to.group, from.group);
    place(slides, next, was);
    place(rights, to.group, from.group);
    if (instant) { void stage.offsetWidth; stage.classList.remove('still'); }
    // The stage's paintings are lazy (the stage is hidden on phones), and one waiting outside its frame is
    // clipped by it, so lazy loading alone fetched it only as it slid in (a blurred preview arrived first).
    // The stops either side of the one shown are asked for now.
    for (const slide of [slides[next - 1], slides[next + 1]]) slide?.querySelector('img')?.setAttribute('loading', 'eager');
    // What had the focus may have just left its frame or closed (now inert): the browser would drop the focus to
    // the page and the next Tab start from the top. The stage takes it, so Tab goes on into the stop now shown.
    if (focused?.closest('[inert]')) stage.focus({ preventScroll: true });
  }

  // ---------- following the scroll ----------
  // The stops' geometry is read once per layout (on load, resize and a restored page), not on every scroll
  // event. stopH is 0 in the stacked layout, which has no stage.
  let stopTop = 0, stopH = 0;
  const height = () => (stage.offsetHeight ? stopEls[0].offsetHeight : 0);
  const measure = () => { stopH = height(); stopTop = stopEls[0].offsetTop; };
  // The stops can change size with no resize: WebKit applies the stylesheet the router has just added a moment
  // after astro:page-load, so on arriving by the router the first measure saw the stacked layout (a stop about
  // 7000px tall) and the stage then followed the scroll at a seventh of its pace. A scroll or a change of the
  // first stop's size that finds the measure out of date places the stage again, at once (settle(), below).
  const stale = () => height() !== stopH;
  /** How far the page is scrolled, in stops; undefined in the stacked layout. */
  const where = () => (stopH ? (scrollY - stopTop) / stopH : undefined);
  let dir = 1, edge = 0; // the way the page is going, and the furthest it has been that way (in stops)

  // A link to another stop (a rail tick, a first-screen drawing, a closed menu row, a chip) scrolls there
  // smoothly, through every stop between; following that scroll showed each of them for a tenth of a second,
  // drawings half drawn. So a click on such a link shows its stop at once, as one change, and `goal` holds it
  // until the scroll gets there. If the visitor scrolls meanwhile, the page goes back to following them.
  // `goal` always ends: the scroll arrives (follow()), the visitor takes over, the scroll ends elsewhere
  // (scrollend), a resize or restore (settle()), or GOAL_MAX. All but arrival go through release().
  let goal: number | null = null, clicked = -Infinity, overdue: ReturnType<typeof setTimeout> | undefined;
  let held = false; // a chip has just been pressed: the "next" chip stays (below)
  teardown.push(() => clearTimeout(overdue));
  const release = () => {
    goal = null;
    clearTimeout(overdue);
    const p = where();
    if (p === undefined) return; // stacked by now: there is no stage to set
    edge = p;
    show(clamp(Math.round(p)));
  };

  on(home, 'click', (e) => {
    const a = (e.target as Element).closest('a'), p = where();
    if (!a || p === undefined) return;
    // A chip means the stop after the one shown, whatever address it carries at that moment: a second click may
    // come before the first has changed anything it could read from the link.
    const chip = a.matches('.chip');
    const to = chip ? clamp(active + 1) : STOPS.findIndex((s) => `#${s.id}` === a.getAttribute('href'));
    if (to < 0) return;
    // For a chip and a closed menu row the scroll is started here and the link is not followed (the router
    // leaves a click whose default is prevented alone). The row: show() turns its link into its project's
    // during this click, and the link's address is read after this handler.
    if (chip || a.closest('.dish')) { e.preventDefault(); stopEls[to].scrollIntoView(); }
    if (Math.abs(p - to) >= 0.01) {
      goal = to;
      clicked = performance.now();
      clearTimeout(overdue);
      overdue = setTimeout(() => { if (goal !== null) release(); }, GOAL_MAX);
      show(to);
    }
    if (chip) { held = true; rest(); }
  });
  for (const type of ['wheel', 'touchstart', 'keydown']) {
    on(window, type, () => {
      if (type === 'wheel' && performance.now() - clicked < CLICK_WINS) return;
      held = false;
      if (goal !== null) release();
    }, { passive: true });
  }
  on(window, 'scrollend', () => {
    const p = where();
    if (goal === null || p === undefined || Math.abs(p - goal) < 0.01) return;
    if (performance.now() - clicked < CLICK_WINS) stopEls[goal].scrollIntoView();
    else release();
  });

  function follow() {
    if (stale()) return settle();
    const p = where();
    if (p === undefined) return;
    if (goal !== null) {
      if (Math.abs(p - goal) < 0.01) { goal = null; edge = p; }
      return;
    }
    if ((p - edge) * dir >= 0) edge = p;
    else if (Math.abs(p - edge) > TURN) { dir = -dir; edge = p; }
    else return;
    const lead = Math.max(LEAD, LEAD_PX / stopH);
    show(dir > 0 ? Math.max(active, clamp(Math.ceil(p - lead))) : Math.min(active, clamp(Math.floor(p + lead))));
  }
  /** The first placing, after a resize, and on a page restored from the back/forward cache: measured again, any
   *  jump forgotten, the nearest stop shown at once. */
  function settle() {
    measure();
    goal = null;
    clearTimeout(overdue);
    const p = where();
    if (p === undefined) return;
    edge = p;
    show(clamp(Math.round(p)), true);
  }

  // ---------- the "next" chip ----------
  // Past the first screen only the rail says more follows, so once the visitor has been still a moment a small
  // "next" chip shows under the panels; it goes when they scroll and is never on the last stop. After a chip is
  // pressed it is `held`: it stays (or comes at once after the first screen's chip) and points one past the stop
  // being travelled to, so pressing again and again at one place walks down the page a stop a press.
  const hint = stage.querySelector<HTMLAnchorElement>('.chip.hint')!;
  let still: ReturnType<typeof setTimeout> | undefined;
  teardown.push(() => clearTimeout(still));
  function aim() {
    const shown = active >= 1 && active < last;
    if (shown) hint.href = `#${STOPS[active + 1].id}`;
    hint.classList.toggle('is-on', shown);
  }
  function rest() {
    clearTimeout(still);
    if (held) return aim();
    hint.classList.remove('is-on');
    still = setTimeout(aim, HINT_AFTER);
  }

  // A page opened at a stop's address is scrolled there by the browser after this runs: start there.
  const linked = STOPS.findIndex((s) => `#${s.id}` === location.hash);
  measure();
  if (linked > 0 && where() !== undefined) show(linked, true);
  else settle();
  on(window, 'scroll', follow, { passive: true });
  on(window, 'scroll', rest, { passive: true });
  on(window, 'resize', settle);
  on(window, 'pageshow', (e) => { if ((e as PageTransitionEvent).persisted) settle(); });
  // (stale(): only a real change, so the first callback cannot undo a stop opened from the address)
  const relaid = new ResizeObserver(() => { if (stale()) settle(); });
  relaid.observe(stopEls[0]);
  teardown.push(() => relaid.disconnect());
  rest();
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => {
  for (const off of teardown) off();
  teardown = [];
});
