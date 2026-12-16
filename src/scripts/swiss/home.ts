// The classic home page (src/pages/index.astro, styles/swiss-home.css).
// Everything is a function of the scroll position (or of what is on screen), so
// scrolling back up undoes it; the only thing that runs on time is the hero
// figure's trace-in on load. Reduced motion runs none of it except the scroll
// indicator: the page is then fully built by CSS.
//
// Wipes: each [data-home-wipe] section lies over the one before it (its box
// reaches a screen up, so the circle is never cut), clipped to a circle. At
// rest the circle is its seed (the small disc at its top, or the hero disc for
// the first section; CSS draws that state). As the section climbs the screen
// the circle grows until it covers the screen, and the clip is dropped.
//
// Hero figure: it lives in the first section, behind its content. It traces in
// on load. As that section's disc grows, the same construction is continued
// outward at the same size (--reach, see swiss-home.css): nothing scales or
// moves, more is drawn. It fades to a faint backdrop for the heading and is
// gone as the first project row arrives.
//
// Motifs get --q (0 undrawn, 1 drawn) from the scroll position. That is Rohan's
// choice: a motif is drawn by scrolling, not played on a timer.
//
// Where a field's disc rests, and when it opens, has two modes:
// - 900px and wider: one line down the middle of the page with a ball on it.
//   Each resting disc is a checkpoint on the line and the field opens when the
//   ball reaches it.
// - narrower: a row of circles at each section's foot, one per field, traced
//   in; the next field's resting disc is the filled one among them.
// The styles switch on the same width (the two media queries in the motion
// block of swiss-home.css); `lineMode` here must agree with them.
//
// Card contacts (line mode only): each project card has a node where the centre line crosses its top edge
// (swiss-home.css). When the ball reaches it the card is `.is-lit`: its drawing plays (initRows) and 'sw-home-tick'
// is sent for the sound script. The card's outline is then traced by the ball's own travel: as the ball moves down
// through the card, the stroke runs at a steady speed out along the top edge, down both sides and in along the
// foot, closing as the ball leaves (--surge). A first version traced it on a timer when the ball touched; Rohan found
// that jarring. Scrolling back undoes all of it.
//
// Scroll indicator (initBar): replaces the native scrollbar for mouse users.
//
// Rows (initRows): the text fades in when the row is a third in view. The
// drawing plays at a speed set per drawing so each takes about two seconds,
// with no replay on hover. In line mode it plays when the ball lights its card
// and un-plays when the ball goes back above it; below 900px it plays when
// most of it is in view. Either way it resets once the row has left.

// What this script tells listeners (the sound script, home-sound.ts) through events on the page.
// `quiet` marks a report that is not the visitor scrolling: the first draw of a page (which may load part-way
// down), a redraw after the window was resized, the answer to 'sw-home-ask', or this script shutting down. A listener
// may bring what it holds up to date from one (a held pad, say) but makes no one-off sound for it.
/** 'sw-home-field', sent from a field: `open` is how far its disc is open, 0 to 1; `reach` how far its ripple is
 *  drawn, in the ripple drawing's units (null: it has no ripple). */
export type HomeField = { open: number; reach: number | null; quiet: boolean };
/** 'sw-home-hit', sent from a field as it starts to open: in line mode, the ball meeting its checkpoint. */
export type HomeHit = { quiet: boolean };
/** 'sw-home-play', sent from a card's drawing as it starts to play. */
export type HomePlay = { quiet: boolean };
/** 'sw-home-tick', sent from a project card: the ball has lit it (`on`) or gone back above it. */
export type HomeTick = { on: boolean; quiet: boolean };

const CUE_GLIDE_MS = 1400; // the cue's glide down to the first field
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

// Every scroll-driven draw on the page (the wipes and the scroll indicator) runs from one frame callback that reads
// the scroll position once, before any of them writes a style. Reading window.scrollY makes the browser bring style
// and layout up to date first, so when each draw read it for itself, the second read came after the first draw's
// writes and forced an extra style pass on every frame of a scroll (measured: three style passes a frame instead of
// two, and the page script's own time on a 6x-throttled scroll fell from about 560ms to 220ms). Draws called outside
// a scroll frame (measure, the trace-in, focus) read it themselves.
const onFrame = new Set<(y: number) => void>();
let frameRaf = 0;
const frame = () => { frameRaf = 0; const y = window.scrollY; onFrame.forEach((draw) => draw(y)); };
let scrolledAt = -1e9; // when the page last scrolled
const wake = () => { frameRaf ||= requestAnimationFrame(frame); };
const onScroll = () => { scrolledAt = performance.now(); wake(); };

function initScroll(): () => void {
  if (reduce()) return () => {};
  const wipes = Array.from(document.querySelectorAll<HTMLElement>('[data-home-wipe]'));
  const slots = Array.from(document.querySelectorAll<HTMLElement>('[data-home-slot]'));
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-home-seeds]'));
  // The ball on the centre line: one copy per field, all moved alike. Only shown and moved in line mode.
  const balls = Array.from(document.querySelectorAll<HTMLElement>('.sw-home-path > i'));
  const wide = window.matchMedia('(min-width: 900px)');
  let lineMode = false;
  // Where the ball is on the screen (shares of its height): it meets each checkpoint at HIT, rides up with it to
  // TOP while that field opens, then runs ahead of the page down to HIT again for the next. A ball held at one
  // height on a plain line did not look as if it moved at all.
  const HIT = 0.62, TOP = 0.2;
  // The motifs keep the timing they had when the checkpoint was at 72%: the checkpoint was then moved later (tuned
  // by eye) with the drawings to stay where they were, so a drawing is further along by the time its disc clears it.
  // HIT and DRAW_HIT differ on purpose; do not merge them.
  const DRAW_HIT = 0.72;
  let stops: number[] = []; // the scroll positions at which the ball meets a checkpoint
  // Card contacts: the project cards, the page position of each one's node (its top edge), and whether it is lit.
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-home-row]'));
  let cardTops: number[] = [];
  let cardBoxes: { w: number; h: number; surge: string }[] = []; // each card's size, and the --surge last written
  // The outline's traced angle for a ball `p` of the way down a card (0 at its top edge, 1 at its foot). --surge is
  // the angle swept each side of the node, seen from the card's centre: 0 nothing, 180 the whole outline. The stroke
  // runs at one steady speed the whole way round (half the top edge, a side, half the foot), so p is simply how far
  // along that path it is. An earlier version kept the stroke level with the ball down the sides, which left the long
  // top edge only an eighth of the ball's way: it shot across at once, and Rohan found that odd.
  const surgeAt = (p: number, w: number, h: number) => {
    const deg = (rise: number, run: number) => (Math.atan(rise / run) * 180) / Math.PI;
    const along = p * (w + h); // distance travelled from the node
    if (along <= w / 2) return deg(along, h / 2); // out along the top edge
    if (along <= w / 2 + h) return 90 + deg(along - w / 2 - h / 2, w / 2); // down the side
    return 180 - deg(w + h - along, h / 2); // in along the foot
  };
  const lit = cards.map(() => false);
  // True while `measure` redraws (on load and after a resize): what changes then was not scrolled to.
  let settling = false;
  const light = (i: number, on: boolean, quiet = settling) => {
    if (lit[i] === on) return;
    lit[i] = on;
    cards[i].classList.toggle('is-lit', on);
    cards[i].dispatchEvent(new CustomEvent<HomeTick>('sw-home-tick', { bubbles: true, detail: { on, quiet } }));
  };
  let ballY = -1;
  const fig = document.querySelector<HTMLElement>('[data-home-fig]');
  const cue = document.querySelector<HTMLElement>('[data-home-cue]');
  const firstRow = document.querySelector<HTMLElement>('[data-home-row]');
  // from/to: scroll positions the growth runs between; cx, cy, r: the seed, in the section's own box.
  let plan: { from: number; to: number; cx: number; cy: number; r: number; full: number; clip: string }[] = [];
  let slotMids: number[] = [];
  let rowTops: number[] = [];
  let slotOpen: number[] = []; // the scroll position at which each field's disc has uncovered most of its motif
  let figUnit = 1;   // one unit of the figure's drawing, in px
  let figOff = 0;    // from the disc's centre to the middle of the figure, in px
  let figFar = 0;    // the reach at which its whole continuation is drawn
  let figGone = 1;   // the scroll position by which it has faded out
  let intro = 0;     // the figure's trace-in on load, 0 to 1
  let vh = 0;
  // The trace-in has its own frame handle (the scroll draw runs from the shared frame), so cleanup can cancel it.
  // `disposed` stops a callback that was already due from touching a page that has gone.
  let introRaf = 0;
  let disposed = false;
  let last = { reach: -1, q: -1 };
  // ripple: the rings round each later field's checkpoint (svg[data-home-ripple], one per field after
  // the first; styles in swiss-home.css). `unit` is one unit of its drawing in px, `gone` the scroll by which it has faded out; `reach` and `opacity` are what was
  // last written, so a field that is not changing costs nothing.
  const ripples = wipes.map((el) => {
    const svg = el.querySelector<SVGSVGElement>('[data-home-ripple]');
    return svg && { svg, unit: 1, gone: 1, reach: -1, opacity: '' };
  });
  let end = 0; // how far the page scrolls. Read in measure: reading it in draw, after the writes, forced a layout.

  // Tells whoever listens how a field now stands (see HomeField). `opens` keeps what was last drawn, so a listener
  // that starts after the first draw can ask for it with 'sw-home-ask': a field that is already fully open would
  // otherwise never be reported, since nothing about it changes again.
  const opens = wipes.map(() => 0);
  const reachOf = (i: number) => (ripples[i] ? (lineMode ? Math.max(0, ripples[i]!.reach) : 0) : null);
  const report = (i: number, quiet = settling) =>
    wipes[i].dispatchEvent(new CustomEvent<HomeField>('sw-home-field', { bubbles: true, detail: { open: opens[i], reach: reachOf(i), quiet } }));
  const onAsk = () => wipes.forEach((_, i) => report(i, true));
  document.addEventListener('sw-home-ask', onAsk);

  const draw = (y: number) => {
    if (disposed) return;
    wipes.forEach((el, i) => {
      const w = plan[i];
      const p = clamp((y - w.from) / (w.to - w.from));
      // '' hands back to the CSS rest state; past the end the section is clipped to its own box only (which is what
      // keeps its copy of the scroll indicator to itself, see swiss-home.css).
      const clip = p === 0 ? '' : p === 1 ? 'inset(0)' : `circle(${(w.r + (w.full - w.r) * p ** 1.6).toFixed(1)}px at ${w.cx}px ${w.cy}px)`;
      const moved = clip !== w.clip;
      if (moved) {
        el.style.clipPath = w.clip = clip;
        // Rows wait for .is-open (their text in swiss-home.css, their drawings in initRows), so nothing plays under the old field.
        if (el.classList.toggle('is-open', p === 1)) el.dispatchEvent(new Event('sw-home-open', { bubbles: true }));
        // checkpoint in front of the line, see swiss-home.css. 'sw-home-hit' tells the sound script (home-sound.ts)
        // the moment a field starts to open, which in line mode is the ball meeting its checkpoint.
        const wasOpening = el.classList.contains('is-opening');
        el.classList.toggle('is-opening', p > 0);
        if (p > 0 && !wasOpening) el.dispatchEvent(new CustomEvent<HomeHit>('sw-home-hit', { bubbles: true, detail: { quiet: settling } }));
      }
      // ripple. --reach is the disc's radius in the drawing's units: each ring draws once the disc
      // holds it (the .sw-home-far rule), so the rings run outward with the disc and back in when scrolling up.
      // Like the hero figure they dim to a faint backdrop as the disc grows, then are gone by `rip.gone` (see measure).
      const rip = ripples[i];
      if (rip && lineMode) {
        const grown = p ** 1.6;
        const reach = Math.round((w.r + (w.full - w.r) * grown) / rip.unit);
        const opacity = (lerp(1, 0.3, grown) * (1 - clamp((y - w.to) / (rip.gone - w.to)))).toFixed(3);
        if (reach !== rip.reach) rip.svg.style.setProperty('--reach', String((rip.reach = reach)));
        if (opacity !== rip.opacity) rip.svg.style.opacity = rip.opacity = opacity;
      }
      opens[i] = p;
      if (moved) report(i);
    });
    slots.forEach((s, i) => {
      // A motif is drawn by scroll, and where it can be seen. Two limits, whichever is behind:
      // - its place on the screen: it starts as its middle comes up to 88% of the screen's height and would be done
      //   by half way (this is the one that counts for the first field, which is open long before its motif arrives);
      // - its field's disc: nothing before the disc has uncovered most of it (slotOpen), then the whole draw over
      //   the next 20% of a screen. In the later fields the disc only clears the motif as the motif reaches the
      //   middle of the screen, so this is the one that counts there. Starting any earlier draws it under the old
      //   colour (measured: 92-95% drawn by the time it was uncovered); running longer ends too near the top.
      const q = Math.min(clamp((y + vh * 0.88 - slotMids[i]) / (vh * 0.38)), clamp((y - slotOpen[i]) / (vh * 0.2)));
      s.style.setProperty('--q', q.toFixed(3));
      s.classList.toggle('is-done', q === 1);
    });

    // The row of circles at a section's foot traces in over the last 20% of the screen it enters by.
    rows.forEach((s, i) => {
      const q = clamp((y + vh - rowTops[i]) / (vh * 0.2));
      s.style.setProperty('--q', q.toFixed(3));
      s.classList.toggle('is-done', q === 1);
    });

    if (lineMode) {
      const hit = vh * HIT, top = vh * TOP, ride = hit - top;
      let k = -1;
      while (k + 1 < stops.length && stops[k + 1] <= y) k++;
      const s = k < 0 ? -ride : stops[k]; // before the first checkpoint it runs from TOP at the top of the page
      const next = stops[k + 1] ?? end;
      const at = Math.round(y < s + ride ? hit - (y - s) : lerp(top, hit, clamp((y - s - ride) / (next - s - ride))));
      if (at !== ballY) { ballY = at; for (const b of balls) b.style.transform = `translateY(${at}px)`; }
      // The ball is `at` down the screen, so y + at down the page: it has reached a card once that passes the card's node.
      cardTops.forEach((top, i) => {
        light(i, y + at >= top);
        const box = cardBoxes[i];
        const surge = `${surgeAt(clamp((y + at - top) / box.h), box.w, box.h).toFixed(1)}deg`;
        if (surge !== box.surge) cards[i].style.setProperty('--surge', (box.surge = surge));
      });
    }
    if (fig) {
      const first = plan[0];
      const grown = clamp((y - first.from) / (first.to - first.from)) ** 1.6; // the disc's own growth curve
      // On load the reach runs out from the middle with the trace-in, so what the resting disc already holds is drawn too, not just there.
      const reach = Math.round(((lerp(first.r, first.full, grown) - figOff) / figUnit) * intro);
      const leaving = clamp((y - first.to) / (figGone - first.to));
      fig.style.opacity = (Math.min(clamp(intro * 3), lerp(1, 0.3, grown)) * (1 - leaving)).toFixed(3);
      if (reach !== last.reach) { fig.style.setProperty('--reach', String((last.reach = reach))); fig.classList.toggle('is-far-done', reach >= figFar); }
      if (intro !== last.q) { fig.style.setProperty('--q', (last.q = intro).toFixed(3)); fig.classList.toggle('is-done', intro === 1); }
    }
    if (cue) { const o = 1 - clamp(y / (vh * 0.12)); cue.style.opacity = o.toFixed(2); cue.style.visibility = o ? '' : 'hidden'; }
  };
  const measure = () => {
    lineMode = wide.matches;
    vh = window.innerHeight;
    const w = document.documentElement.clientWidth;
    plan = wipes.map((el, i) => {
      const first = el.classList.contains('sw-home-first');
      const seed = el.querySelector<HTMLElement>('[data-home-seed]')!;
      const r = seed.offsetWidth / 2;
      const cx = seed.offsetLeft + r;
      const cy = seed.offsetTop + r;
      // The first section starts under the hero and grows over the first 60% of a
      // screen. The others finish with their seed 3% of a screen from the top
      // (--under in swiss-home.css is worked out from that 3%, in lvh: `vh` here is
      // never more than that, whatever a phone's toolbar is doing). They start once the seed
      // is whole on screen, and not before the last row of the section above has
      // been read: the seed sits right under that row, so the circle waits until
      // the row's middle has climbed to 30% of the screen, then opens quickly.
      const to = first ? vh * 0.6 : el.offsetTop + cy - r - vh * 0.03;
      const whole = el.offsetTop + cy + r + vh * 0.02 - vh;
      const above = Array.from(wipes[i - 1]?.querySelectorAll<HTMLElement>('[data-home-row]') ?? []).pop()?.getBoundingClientRect();
      const read = above ? above.top + above.height / 2 + window.scrollY - vh * 0.3 : whole;
      // With the line and ball, the field opens at the moment the ball reaches its resting disc instead.
      const from = first ? 0 : lineMode ? el.offsetTop + cy - vh * HIT : Math.min(Math.max(whole, read), to - vh * 0.3); // never less than 30% of a screen to open in
      // Radius that reaches the far corner of the screen when the growth ends, wherever the seed is.
      const y = el.offsetTop + cy - to;
      const full = Math.hypot(Math.max(cx, w - cx), Math.max(y, vh - y)) * 1.02;
      return { from, to, cx, cy, r, full, clip: plan[i]?.clip ?? '' };
    });
    stops = plan.slice(1).map((w) => w.from);
    end = document.documentElement.scrollHeight - vh;
    slotMids = slots.map((s) => { const b = s.getBoundingClientRect(); return b.top + b.height / 2 + window.scrollY; });
    rowTops = rows.map((s) => s.getBoundingClientRect().top + window.scrollY);
    cardTops = lineMode ? cards.map((c) => c.getBoundingClientRect().top + window.scrollY) : [];
    cardBoxes = cards.map((c, i) => ({ w: c.offsetWidth, h: c.offsetHeight, surge: cardBoxes[i]?.surge ?? '' }));
    if (!lineMode) cards.forEach((_, i) => light(i, false, true)); // no ball below 900px: cards play as they come into view
    slotOpen = slots.map((s) => {
      const el = s.closest<HTMLElement>('[data-home-wipe]')!;
      const w = plan[wipes.indexOf(el)];
      const b = s.getBoundingClientRect(), e = el.getBoundingClientRect();
      // The disc's radius when it has all but reached the motif's far side (its middle plus 0.4 of its width: the
      // motifs are round, so their boxes' corners are empty), turned back into scroll through the growth curve.
      const m = s.querySelector('svg')!.getBoundingClientRect();
      const far = Math.hypot((b.left + b.right) / 2 - e.left - w.cx, (b.top + b.bottom) / 2 - e.top - w.cy) + m.width * 0.4;
      const from = w.from && lineMode ? el.offsetTop + w.cy - vh * DRAW_HIT : w.from; // see DRAW_HIT
      return from + clamp((far - w.r) / (w.full - w.r)) ** (1 / 1.6) * (w.to - from);
    });
    if (fig && firstRow) {
      figUnit = fig.offsetWidth / 250; // the figure's viewBox is 250 wide
      figOff = Math.hypot(fig.offsetLeft + fig.offsetWidth / 2 - plan[0].cx, fig.offsetTop + fig.offsetHeight / 2 - plan[0].cy);
      // 90: the units of reach a part takes to draw (the .0116 in swiss-home.css).
      figFar = 90 + Math.max(0, ...Array.from(fig.querySelectorAll<SVGElement>('.sw-home-far'), (p) => Number(p.style.getPropertyValue('--far'))));
      figGone = Math.max(plan[0].to + 1, firstRow.getBoundingClientRect().top + window.scrollY - vh * 0.85);
    }
    // ripple: each fades out over the same stretch of scroll after its field opens as the hero figure does after the
    // first (Rohan's choice: the first one's pace everywhere), cut short only by the end of the page.
    ripples.forEach((rip, i) => {
      if (!rip) return;
      rip.unit = rip.svg.getBoundingClientRect().width / rip.svg.viewBox.baseVal.width || 1;
      rip.gone = Math.max(plan[i].to + 1, Math.min(plan[i].to + figGone - plan[0].to, end));
    });
    settling = true;
    draw(window.scrollY);
    settling = false;
  };
  measure(); // before any scroll event can draw
  const began = performance.now();
  const traceIn = (now: number) => {
    introRaf = 0;
    if (disposed) return;
    intro = clamp((now - began) / 1100);
    draw(window.scrollY);
    if (intro < 1) introRaf = requestAnimationFrame(traceIn);
  };
  introRaf = requestAnimationFrame(traceIn);
  const ro = new ResizeObserver(measure);
  ro.observe(document.body);
  onFrame.add(draw);
  window.addEventListener('resize', measure);
  // The cue glides just far enough for the first field to open, instead of jumping to its heading as a plain
  // anchor would (without this script, or with reduced motion, it stays a plain anchor).
  // Eased by hand: the browser's own smooth scroll has no ease-out to speak of and a length that varies by browser.
  // The visitor taking over the scroll ends it.
  let glide = 0;
  const stopGlide = () => cancelAnimationFrame(glide);
  const onCue = (e: Event) => {
    e.preventDefault();
    stopGlide();
    // Just past the end of the first field's growth, so its last ring is drawn (and its last note played): a stop
    // exactly on the end can land a fraction of a pixel short of it.
    const from = window.scrollY, to = Math.ceil(plan[0].to) + window.innerHeight * 0.22, t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / CUE_GLIDE_MS);
      window.scrollTo({ top: from + (to - from) * (1 - (1 - t) ** 4), behavior: 'instant' });
      if (t < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };
  cue?.addEventListener('click', onCue);
  for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(type, stopGlide, { passive: true });
  // Keyboard focus on a link in a field that is still closed (a card further down, an end card): the browser only
  // scrolls the link to the edge of the screen, where the field's disc has not reached it, so it would be focused
  // and unseen. Bring its card to the middle, and far enough for the field to be open. Not for a mouse press, which
  // focuses too: that link is already under the pointer.
  const onFocus = (e: FocusEvent) => {
    const link = e.target as HTMLElement;
    const i = wipes.findIndex((el) => el.contains(link));
    if (i < 0 || !link.matches(':focus-visible')) return;
    (link.closest('[data-home-row]') ?? link).scrollIntoView({ block: 'center', behavior: 'instant' });
    if (window.scrollY < plan[i].to) window.scrollTo({ top: Math.ceil(plan[i].to), behavior: 'instant' });
    draw(window.scrollY);
  };
  document.addEventListener('focusin', onFocus);
  return () => {
    disposed = true;
    ro.disconnect();
    cue?.removeEventListener('click', onCue);
    stopGlide();
    for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(type, stopGlide);
    document.removeEventListener('focusin', onFocus);
    onFrame.delete(draw);
    cancelAnimationFrame(introRaf);
    window.removeEventListener('resize', measure);
    // Hand everything this script set back to the stylesheet: the page may stay up without it (reduced motion
    // switched on while it is open), and its static layout must not keep a half-grown clip.
    wipes.forEach((el, i) => {
      el.style.clipPath = '';
      el.classList.remove('is-open', 'is-opening');
      // Nothing is open any more: a listener holding a sound for it lets go.
      opens[i] = 0;
      if (ripples[i]) ripples[i]!.reach = -1;
      report(i, true);
    });
    document.removeEventListener('sw-home-ask', onAsk);
    for (const rip of ripples) if (rip) { rip.svg.style.opacity = ''; rip.svg.style.removeProperty('--reach'); } // ripple
    for (const el of [...slots, ...rows]) { el.style.removeProperty('--q'); el.classList.remove('is-done'); }
    for (const b of balls) b.style.transform = '';
    cards.forEach((_, i) => light(i, false, true));
    for (const c of cards) c.style.removeProperty('--surge');
    if (fig) { fig.style.opacity = ''; fig.style.removeProperty('--reach'); fig.style.removeProperty('--q'); fig.classList.remove('is-done', 'is-far-done'); }
    if (cue) { cue.style.opacity = ''; cue.style.visibility = ''; }
  };
}

// How long a row's drawing should take on this page, whatever its own timing: short ones are slowed, long ones sped up.
const DRAWING_MS = [1600, 2400];

function initRows(): () => void {
  if (reduce()) return () => {};
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-home-row]'));
  const artOf = (row: Element) => row.querySelector<HTMLElement>('.sw-home-art');
  // .is-hover is the class the project drawings animate on (src/styles/swiss-cards.css and each drawing's own CSS).
  const play = (art: HTMLElement) => {
    art.classList.add('is-hover');
    // A drawing only starts because of a scroll (the ball, coming into view, its field opening), a frame or two
    // after it. One that starts otherwise (the page set up again, a resize) is quiet: its sounds are not wanted.
    art.dispatchEvent(new CustomEvent<HomePlay>('sw-home-play', { bubbles: true, detail: { quiet: performance.now() - scrolledAt > 400 } }));
    // Once the class has started its transitions and animations, retime them all by one factor, so the drawing keeps its own rhythm.
    requestAnimationFrame(() => {
      const anims = art.getAnimations({ subtree: true }).filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime as number));
      const total = Math.max(0, ...anims.map((a) => a.effect!.getComputedTiming().endTime as number));
      if (!total) return;
      const rate = total / Math.min(DRAWING_MS[1], Math.max(DRAWING_MS[0], total));
      anims.forEach((a) => { a.playbackRate = rate; });
    });
  };
  // Due to play: with the centre line (900px and wider) once the ball has lit its card and the card is on screen;
  // without it, once most of the drawing is on screen. Either way its field's disc must have finished opening (see
  // initScroll) and it must not have played yet.
  const wide = window.matchMedia('(min-width: 900px)');
  const ready = (art: HTMLElement) => {
    const row = art.closest('[data-home-row]')!;
    const due = wide.matches ? row.classList.contains('is-lit') && row.classList.contains('is-in') : art.hasAttribute('data-home-seen');
    return due && !!art.closest('.is-open') && !art.classList.contains('is-hover');
  };
  // Back to the start in one step: without .sw-home-snap the drawing would animate its way back.
  const reset = (art: HTMLElement) => {
    // A drawing that never played is already at rest. Without this, the observer's first report (every row, most of
    // them off screen) forced a style and layout pass per row on load.
    if (!art.classList.contains('is-hover')) return;
    art.classList.add('sw-home-snap');
    art.classList.remove('is-hover');
    void art.offsetWidth;
    art.classList.remove('sw-home-snap');
  };
  // Scrolling back up past a card's node: the drawing un-animates. Taking the class off without .sw-home-snap lets
  // each drawing run its own way back to the start (Rohan's choice, over a fade or a hard cut).
  const unplay = (art: HTMLElement) => art.classList.remove('is-hover');
  const text = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const on = e.intersectionRatio >= 0.3;
      if (!on && e.isIntersecting) continue; // partly in view: leave it as it is
      e.target.classList.toggle('is-in', on);
      const art = artOf(e.target);
      // Fully gone, without the centre line: ready to play again next time. With the line a played drawing holds
      // its end state off screen too, so scrolling back up finds it finished; only the ball going back above the
      // card's node un-plays it (onTick).
      if (!on && art && !wide.matches) reset(art);
      if (on && art && ready(art)) play(art); // a lit card coming back on screen
    }
  }, { threshold: [0, 0.3] });
  // The drawing plays once 70% of it is on screen, so its whole run is watched; it then holds its end state.
  const arts = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const art = e.target as HTMLElement;
      art.toggleAttribute('data-home-seen', e.intersectionRatio >= 0.7);
      if (ready(art)) play(art);
    }
  }, { threshold: 0.7 });
  // A field that has just finished opening plays the drawings that were waiting for it.
  const onOpen = (e: Event) => (e.target as Element).querySelectorAll<HTMLElement>('.sw-home-art').forEach((art) => { if (ready(art)) play(art); });
  document.addEventListener('sw-home-open', onOpen);
  // The ball has reached a card's node (or gone back above it): play its drawing, or put it back to the start.
  const onTick = (e: Event) => {
    const art = artOf(e.target as Element);
    if (!art) return;
    const { on, quiet } = (e as CustomEvent<HomeTick>).detail;
    // A quiet unlight is not the ball going back up: the window went below 900px, where there is no ball. The
    // drawing stays as it is, or plays if it was waiting on the ball and is on screen.
    if (!on && !quiet) unplay(art);
    else if (ready(art)) play(art);
  };
  document.addEventListener('sw-home-tick', onTick);
  rows.forEach((row) => {
    text.observe(row);
    const art = artOf(row);
    if (art) arts.observe(art);
  });
  return () => {
    document.removeEventListener('sw-home-open', onOpen);
    document.removeEventListener('sw-home-tick', onTick);
    text.disconnect();
    arts.disconnect();
    rows.forEach((row) => {
      row.classList.remove('is-in');
      const art = artOf(row);
      if (art) { art.removeAttribute('data-home-seen'); reset(art); }
    });
  };
}

// The scroll indicator: one thumb per field (see swiss-home.css), all moved alike. The page scrolls natively; this only
// shows where it is, and lets the thumb be dragged or the track clicked, as a scrollbar would.
function initBar(): () => void {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {};
  const thumbs = Array.from(document.querySelectorAll<HTMLElement>('[data-home-bar] > i'));
  const PAD = 8;       // the track's inset from the top and bottom of the screen
  let travel = 0;      // how far the thumb can move, in px
  let max = 1;         // how far the page can scroll
  let size = 0;
  let grab: number | null = null; // while dragging: where on the thumb it was taken
  const draw = (y: number) => {
    const move = `translateY(${(PAD + (y / max) * travel).toFixed(1)}px)`;
    thumbs.forEach((t) => { t.style.transform = move; });
  };
  const measure = () => {
    const vh = window.innerHeight;
    max = Math.max(1, document.documentElement.scrollHeight - vh);
    size = Math.max(32, ((vh - PAD * 2) * vh) / document.documentElement.scrollHeight);
    travel = vh - PAD * 2 - size;
    thumbs.forEach((t) => { t.style.height = `${size.toFixed(0)}px`; });
    draw(window.scrollY);
  };
  const scrollFor = (clientY: number, held: number) => window.scrollTo({ top: ((clientY - PAD - held) / travel) * max, behavior: 'instant' });
  const onDown = (e: PointerEvent) => {
    const target = e.target as Element;
    if (!target.closest?.('[data-home-bar]')) return;
    e.preventDefault(); // no text selection while dragging
    // On the thumb: keep hold of it where it was taken. On the track: bring the thumb's middle there.
    grab = target.tagName === 'I' ? e.clientY - target.getBoundingClientRect().top : size / 2;
    scrollFor(e.clientY, grab);
  };
  const onMove = (e: PointerEvent) => { if (grab !== null) scrollFor(e.clientY, grab); };
  const onUp = () => { grab = null; };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(document.body);
  onFrame.add(draw);
  window.addEventListener('resize', measure);
  document.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  return () => {
    ro.disconnect();
    onFrame.delete(draw);
    window.removeEventListener('resize', measure);
    document.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
}

let cleanups: (() => void)[] = [];
const stop = () => {
  cleanups.forEach((c) => c()); cleanups = [];
  window.removeEventListener('scroll', onScroll);
  cancelAnimationFrame(frameRaf); frameRaf = 0;
};
const start = () => {
  stop();
  if (!document.body.classList.contains('sw-home')) return;
  scrolledAt = -1e9; // a new page: nothing has been scrolled to yet
  cleanups = [initScroll(), initRows(), initBar()];
  window.addEventListener('scroll', onScroll, { passive: true });
};
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', stop);
// initScroll and initRows read the motion preference once, so a change while the page is open starts them again:
// the cleanups hand the page back to the stylesheet, and the new run does nothing if motion is now reduced.
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', start);

export {}; // a module, so its names stay out of the other page scripts
