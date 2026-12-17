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
// The line and ball: one line runs the length of the page with a ball on it. Each later field's resting disc is a
// checkpoint on the line and the field opens when the ball reaches it. Where the line is, is the stylesheet's
// business alone (down the middle at 900px and wider, down the left margin below that, with the content beside it):
// this script reads each checkpoint's and card's box and works the same either way.
//
// Card contacts: each project card has a node where the line meets its top edge (swiss-home.css): across the edge
// where the centre line crosses the card, or a short bar reaching out to the card's top left corner from the line in
// the margin. When the ball reaches it the card is `.is-lit`: its drawing plays (initRows) and 'sw-home-tick' is sent
// for the sound script. The card's outline is then traced by the ball's own travel: as the ball moves down through
// the card, two strokes run at one steady speed from the node, one each way round the outline, and close on the far
// side as the ball leaves (--from, --surge, --surge-back). A first version traced it on a timer when the ball
// touched; Rohan found that jarring. Scrolling back undoes all of it.
//
// Scroll indicator (initBar): replaces the native scrollbar for mouse users.
//
// Rows (initRows): the text fades in when the row is a third in view. The
// drawing plays at a speed set per drawing so each takes about two seconds,
// with no replay on hover. It plays when the ball lights its card and
// un-plays when the ball goes back above it.

// What this script tells listeners (the sound script, home-sound.ts) through events on the page.
// `quiet` marks a report that is not the visitor scrolling: the first draw of a page (which may load part-way
// down), a redraw after the window was resized, the answer to 'sw-home-ask', or this script shutting down. A listener
// may bring what it holds up to date from one (a held pad, say) but makes no one-off sound for it.
/** 'sw-home-field', sent from a field: `open` is how far its disc is open, 0 to 1; `reach` how far its ripple is
 *  drawn, in the ripple drawing's units (null: it has no ripple). */
export type HomeField = { open: number; reach: number | null; quiet: boolean };
/** 'sw-home-hit', sent from a field as it starts to open: the ball meeting its checkpoint. */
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
  // The ball on the line: one copy per field, all moved alike.
  const balls = Array.from(document.querySelectorAll<HTMLElement>('.sw-home-path > i'));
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
  // Each card's size, where its node is along its top edge (px from its left: the middle with the centre line, 0 with
  // the line in the margin), and the outline last written.
  type CardBox = { w: number; h: number; node: number; outline: string };
  let cardBoxes: CardBox[] = [];
  // The outline for a ball `p` of the way down a card (0 at its top edge, 1 at its foot). Two strokes leave the node,
  // one each way round, at one steady speed, and meet on the far side as the ball leaves: each has run p of half the
  // outline. The mask in swiss-home.css is a cone from the card's centre, so each stroke's end is given as an angle
  // seen from there: --from is the node's (clockwise from straight up), --surge how far the clockwise stroke has
  // swept, --surge-back the other, 0 to 180 each. With the node in the middle of the top edge the two are equal.
  // An earlier version kept the stroke level with the ball down the sides, which left the long top edge only an
  // eighth of the ball's way: it shot across at once, and Rohan found that odd.
  const outlineAt = (p: number, { w, h, node }: CardBox) => {
    const round = 2 * (w + h);
    // The angle of the point `d` along the outline, clockwise from the top left corner.
    const angle = (d: number) => {
      d = ((d % round) + round) % round;
      const [x, y] = d <= w ? [d, 0] : d <= w + h ? [w, d - w] : d <= 2 * w + h ? [2 * w + h - d, h] : [0, round - d];
      return (Math.atan2(x - w / 2, h / 2 - y) * 180) / Math.PI;
    };
    const turn = (deg: number) => ((deg % 360) + 360) % 360;
    const along = p * (w + h);
    const from = angle(node);
    // Nothing swept is 0, not a full turn that float error could make of it.
    const [cw, ccw] = along > 0 ? [turn(angle(node + along) - from), turn(from - angle(node - along))] : [0, 0];
    return [from, cw, ccw].map((deg) => `${deg.toFixed(1)}deg`);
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
  // Where the hero's copy lies over the line (below 900px; see --cover-top in swiss-home.css): the hero's own line
  // stops behind the name, the sentence and the chips, the first field's behind the name alone.
  const name = document.querySelector<HTMLElement>('.sw-home-name');
  const ways = document.querySelector<HTMLElement>('.sw-home-ways');
  const covered = [
    { line: document.querySelector<HTMLElement>('.sw-home-hero > .sw-home-path'), to: ways },
    { line: document.querySelector<HTMLElement>('.sw-home-first > .sw-home-path'), to: name },
  ];
  const fig = document.querySelector<HTMLElement>('[data-home-fig]');
  const cue = document.querySelector<HTMLElement>('[data-home-cue]');
  const firstRow = document.querySelector<HTMLElement>('[data-home-row]');
  // from/to: scroll positions the growth runs between; cx, cy, r: the seed, in the section's own box.
  let plan: { from: number; to: number; cx: number; cy: number; r: number; full: number; clip: string }[] = [];
  let slotMids: number[] = [];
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
  const reachOf = (i: number) => (ripples[i] ? Math.max(0, ripples[i]!.reach) : null);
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
        // the moment a field starts to open, which is the ball meeting its checkpoint.
        const wasOpening = el.classList.contains('is-opening');
        el.classList.toggle('is-opening', p > 0);
        if (p > 0 && !wasOpening) el.dispatchEvent(new CustomEvent<HomeHit>('sw-home-hit', { bubbles: true, detail: { quiet: settling } }));
      }
      // ripple. --reach is the disc's radius in the drawing's units: each ring draws once the disc
      // holds it (the .sw-home-far rule), so the rings run outward with the disc and back in when scrolling up.
      // Like the hero figure they dim to a faint backdrop as the disc grows, then are gone by `rip.gone` (see measure).
      const rip = ripples[i];
      if (rip) {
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
      const [from, cw, ccw] = outlineAt(clamp((y + at - top) / box.h), box);
      const outline = `${from} ${cw} ${ccw}`;
      if (outline === box.outline) return;
      box.outline = outline;
      cards[i].style.setProperty('--from', from);
      cards[i].style.setProperty('--surge', cw);
      cards[i].style.setProperty('--surge-back', ccw);
    });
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
    vh = window.innerHeight;
    const w = document.documentElement.clientWidth;
    plan = wipes.map((el, i) => {
      const first = el.classList.contains('sw-home-first');
      const seed = el.querySelector<HTMLElement>('[data-home-seed]')!;
      const r = seed.offsetWidth / 2;
      const cx = seed.offsetLeft + r;
      const cy = seed.offsetTop + r;
      // The first section starts under the hero and grows over the first 60% of a screen. The others start the
      // moment the ball reaches their resting disc, and finish with it 3% of a screen from the top (--under in
      // swiss-home.css is worked out from that 3%, in lvh: `vh` here is never more than that, whatever a phone's
      // toolbar is doing).
      const to = first ? vh * 0.6 : el.offsetTop + cy - r - vh * 0.03;
      const from = first ? 0 : el.offsetTop + cy - vh * HIT;
      // Radius that reaches the far corner of the screen when the growth ends, wherever the seed is.
      const y = el.offsetTop + cy - to;
      const full = Math.hypot(Math.max(cx, w - cx), Math.max(y, vh - y)) * 1.02;
      return { from, to, cx, cy, r, full, clip: plan[i]?.clip ?? '' };
    });
    stops = plan.slice(1).map((w) => w.from);
    end = document.documentElement.scrollHeight - vh;
    slotMids = slots.map((s) => { const b = s.getBoundingClientRect(); return b.top + b.height / 2 + window.scrollY; });
    cardTops = cards.map((c) => c.getBoundingClientRect().top + window.scrollY);
    cardBoxes = cards.map((c, i) => {
      // The node is where the line meets the card's top edge, or its nearest corner when the line passes beside it.
      const box = c.getBoundingClientRect();
      const line = c.closest('[data-home-wipe]')!.querySelector(':scope > .sw-home-path')!.getBoundingClientRect();
      const node = Math.min(box.width, Math.max(0, line.left + line.width / 2 - box.left));
      return { w: c.offsetWidth, h: c.offsetHeight, node, outline: cardBoxes[i]?.outline ?? '' };
    });
    // The name's line height is under 1, so its letters reach a little past its box: the gap does too. Only read
    // here; the gaps are written below, after every other box has been read, so the writes force no second layout.
    const spill = name ? parseFloat(getComputedStyle(name).fontSize) * 0.1 : 0;
    const coverFrom = name ? name.getBoundingClientRect().top - spill : 0;
    const gaps = covered.map(({ line, to }) => name && line && to && { line, top: line.getBoundingClientRect().top, end: to.getBoundingClientRect().bottom + spill });
    slotOpen = slots.map((s) => {
      const el = s.closest<HTMLElement>('[data-home-wipe]')!;
      const w = plan[wipes.indexOf(el)];
      const b = s.getBoundingClientRect(), e = el.getBoundingClientRect();
      // The disc's radius when it has all but reached the motif's far side (its middle plus 0.4 of its width: the
      // motifs are round, so their boxes' corners are empty), turned back into scroll through the growth curve.
      const m = s.querySelector('svg')!.getBoundingClientRect();
      const far = Math.hypot((b.left + b.right) / 2 - e.left - w.cx, (b.top + b.bottom) / 2 - e.top - w.cy) + m.width * 0.4;
      const from = w.from ? el.offsetTop + w.cy - vh * DRAW_HIT : 0; // see DRAW_HIT (the first field opens from the top)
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
    const at = window.scrollY; // read before the writes below, so they force no layout
    for (const gap of gaps) {
      if (!gap) continue;
      gap.line.style.setProperty('--cover-top', `${(coverFrom - gap.top).toFixed(1)}px`);
      gap.line.style.setProperty('--cover-end', `${(gap.end - gap.top).toFixed(1)}px`);
    }
    settling = true;
    draw(at);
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
  // The hero's copy changes size when its fonts load (a re-wrapped sentence moves the name up or down too), while the
  // page's height does not: follow each part, so the line's gap behind it stays in place.
  for (const el of [name, document.querySelector('.sw-home-hero-line'), ways]) if (el) ro.observe(el);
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
    for (const el of slots) { el.style.removeProperty('--q'); el.classList.remove('is-done'); }
    for (const b of balls) b.style.transform = '';
    for (const { line } of covered) { line?.style.removeProperty('--cover-top'); line?.style.removeProperty('--cover-end'); }
    cards.forEach((_, i) => light(i, false, true));
    for (const c of cards) for (const prop of ['--from', '--surge', '--surge-back']) c.style.removeProperty(prop);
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
  // Due to play once the ball has lit its card, the card is on screen and so is some of the drawing, its field's disc
  // has finished opening (see initScroll), and it has not played yet. The drawing's own test is for phones, where it
  // sits above the card's text: scrolled back up to a card, its text can be on screen with the drawing still above,
  // which would play unseen. Side by side (900px and wider) the drawing fills most of its card's height, so in
  // practice some of it is on screen whenever the card is; where it is not yet, it plays as soon as it arrives.
  const ready = (art: HTMLElement) => {
    const row = art.closest('[data-home-row]')!;
    return row.classList.contains('is-lit') && row.classList.contains('is-in') && art.hasAttribute('data-home-seen') && !!art.closest('.is-open') && !art.classList.contains('is-hover');
  };
  // Back to the start in one step, on cleanup: without .sw-home-snap the drawing would animate its way back.
  const reset = (art: HTMLElement) => {
    // A drawing that never played is already at rest: no need for the forced style and layout pass.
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
      // A played drawing holds its end state off screen, so scrolling back up finds it finished; only the ball going
      // back above the card's node un-plays it (onTick).
      const art = artOf(e.target);
      if (on && art && ready(art)) play(art); // a lit card coming back on screen
    }
  }, { threshold: [0, 0.3] });
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const art = e.target as HTMLElement;
      art.toggleAttribute('data-home-seen', e.isIntersecting);
      if (ready(art)) play(art); // a lit card's drawing coming on screen
    }
  });
  // A field that has just finished opening plays the drawings that were waiting for it.
  const onOpen = (e: Event) => (e.target as Element).querySelectorAll<HTMLElement>('.sw-home-art').forEach((art) => { if (ready(art)) play(art); });
  document.addEventListener('sw-home-open', onOpen);
  // The ball has reached a card's node (or gone back above it): play its drawing, or put it back to the start.
  const onTick = (e: Event) => {
    const art = artOf(e.target as Element);
    if (!art) return;
    const { on, quiet } = (e as CustomEvent<HomeTick>).detail;
    // A quiet unlight is not the ball going back up but the page being set up again (a resize moved the card below
    // the ball): the drawing stays as it is.
    if (!on && !quiet) unplay(art);
    else if (ready(art)) play(art);
  };
  document.addEventListener('sw-home-tick', onTick);
  rows.forEach((row) => {
    text.observe(row);
    const art = artOf(row);
    if (art) seen.observe(art);
  });
  return () => {
    document.removeEventListener('sw-home-open', onOpen);
    document.removeEventListener('sw-home-tick', onTick);
    text.disconnect();
    seen.disconnect();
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
