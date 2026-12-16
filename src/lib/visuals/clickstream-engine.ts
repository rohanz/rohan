// Clickstream engine article widgets (slug clickstream-engine), shared by
// every theme. Logic and data live in clickstream-engine-model.ts
// (unit-tested); this file only draws.
//   #ss-ladder    run time after each timed commit, as bars
//   #ss-bins      sessions cut from 30-minute bins, on events you can place
// Colours come from the theme palette as CSS custom properties on the card;
// SVGs are redrawn at the container's pixel width so labels never shrink.
import '../../styles/clickstream-engine.css';
import type { VisualPalette } from './palette';
import { BIN, STEPS, binSessions, sortedSessions } from './clickstream-engine-model';

export interface ClickstreamEngineOptions {
  root: ParentNode;
  palette: () => VisualPalette;
  onThemeChange?: (redraw: () => void) => () => void;
}

const SVGNS = 'http://www.w3.org/2000/svg';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const svg = (tag: string, attrs: Record<string, string | number> = {}, text?: string) => {
  const node = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
};
const fmtS = (s: number) => `${+s.toFixed(3)} s`;

function shell(node: HTMLElement, kicker: string, meta: string, options: ClickstreamEngineOptions, cleanups: Array<() => void>) {
  node.replaceChildren();
  const card = el('div', 'qla-visual ss-widget');
  const header = el('div', 'qla-visual-header');
  header.append(el('span', 'qla-visual-kicker', kicker), el('span', 'qla-visual-meta ss-meta', meta));
  const body = el('div', 'qla-visual-body');
  card.append(header, body);
  node.append(card);
  const apply = () => {
    const p = options.palette();
    card.style.setProperty('--ss-accent', p.qla.compoundCurve);
    card.style.setProperty('--ss-warn', p.bqst.aliasWarn);
    card.style.setProperty('--ss-ink', p.ink(0.9));
    card.style.setProperty('--ss-muted', p.ink(0.62));
    card.style.setProperty('--ss-hair', p.ink(0.16));
    card.style.setProperty('--ss-faint', p.ink(0.05));
  };
  apply();
  if (options.onThemeChange) cleanups.push(options.onThemeChange(apply));
  return body;
}

function toggles(labels: string[], label: string, onPick: (i: number) => void) {
  const bar = el('div', 'ss-toggles');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', label);
  const buttons = labels.map((text, i) => {
    const b = el('button', 'qla-btn ss-btn', text);
    b.type = 'button';
    b.addEventListener('click', () => onPick(i));
    bar.append(b);
    return b;
  });
  const setActive = (i: number) => buttons.forEach((b, k) => { b.classList.toggle('is-active', k === i); b.setAttribute('aria-pressed', String(k === i)); });
  return { bar, buttons, setActive };
}

/** Calls `draw(width)` now and whenever the element's width changes. */
function onWidth(target: HTMLElement, draw: (w: number) => void, cleanups: Array<() => void>) {
  let last = -1;
  const run = () => {
    const w = Math.round(target.getBoundingClientRect().width);
    if (w > 0 && w !== last) { last = w; draw(w); }
  };
  run();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(run);
    ro.observe(target);
    cleanups.push(() => ro.disconnect());
  }
}

// ------------------------------------------------------------ timing

// One bar per timed commit, no controls: the shrinking bars are the story.
function mountTiming(node: HTMLElement, options: ClickstreamEngineOptions, cleanups: Array<() => void>) {
  const body = shell(node, 'getting faster, one commit at a time', '20M events, full run', options, cleanups);
  const rows = el('ol', 'ss-steps');
  rows.setAttribute('aria-label', 'Run time after each commit, first to last');
  const max = STEPS[0].seconds;
  STEPS.forEach((step, i) => {
    const row = el('li', `ss-step${i === STEPS.length - 1 ? ' is-final' : ''}`);
    const track = el('span', 'ss-step-track');
    const bar = el('span', 'ss-step-bar');
    bar.style.width = `${(100 * step.seconds) / max}%`;
    track.append(bar);
    row.append(el('span', 'ss-step-name', step.label), track, el('span', 'ss-step-s', fmtS(step.seconds)));
    rows.append(row);
  });
  const note = el('p', 'ss-note', 'For scale: the organisers\u2019 starter program took 168.9 s on the practice data.');
  body.append(rows, note);
}

// ------------------------------------------------------------ bins

const MIN = 60_000;
const BIN_PRESETS: Array<{ label: string; ts: number[] }> = [
  // arrival order is shuffled on purpose: the bins do not care
  { label: 'an evening', ts: [74, 9, 152, 41, 26, 5, 88, 150, 52, 12, 153, 207].map((m) => m * MIN) },
  { label: 'gap of exactly 30:00.000', ts: [4 * MIN, 20 * MIN, 50 * MIN, 61 * MIN] },
  { label: 'gap of 30:00.001', ts: [4 * MIN, 20 * MIN, 50 * MIN + 1, 61 * MIN] },
];
const SPAN = 8 * BIN; // four hours

function clock(ms: number) {
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / MIN), s = Math.floor((ms % MIN) / 1000), r = ms % 1000;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${r ? `.${String(r).padStart(3, '0')}` : ''}`;
}
function gapText(ms: number) {
  const m = Math.floor(ms / MIN), s = Math.floor((ms % MIN) / 1000), r = ms % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function mountBins(node: HTMLElement, options: ClickstreamEngineOptions, cleanups: Array<() => void>) {
  const body = shell(node, 'sessions without sorting', 'one person, four hours', options, cleanups);
  let ts = [...BIN_PRESETS[0].ts];
  const t = toggles([...BIN_PRESETS.map((p) => p.label), 'clear'], 'Choose an example', (i) => {
    ts = i < BIN_PRESETS.length ? [...BIN_PRESETS[i].ts] : [];
    render(i < BIN_PRESETS.length ? i : -1);
  });
  const hint = el('p', 'ss-hint', 'Tap the timeline to add an event; tap an event to remove it.');
  // The same two actions without a pointer: this field adds an event, and each event on the timeline is a
  // button that removes itself (Enter or Space).
  const addRow = el('form', 'ss-add-row');
  const minute = el('input', 'ss-minute');
  minute.type = 'number';
  minute.min = '0';
  minute.max = String(SPAN / MIN - 1);
  minute.step = '1';
  minute.inputMode = 'numeric';
  minute.required = true;
  minute.id = 'ss-minute';
  const minuteLabel = el('label', 'ss-minute-label', 'or add one at minute');
  minuteLabel.htmlFor = minute.id;
  const addButton = el('button', 'qla-btn ss-btn', 'add');
  addButton.type = 'submit';
  addRow.append(minuteLabel, minute, addButton);
  const plot = el('div', 'ss-plot');
  const out = el('div', 'ss-panel');
  out.setAttribute('aria-live', 'polite');
  body.append(t.bar, hint, addRow, plot, out);
  let width = 0;
  let preset = 0;
  const MAX_EVENTS = 40;
  const addEvent = (v: number) => {
    if (v < 0 || v >= SPAN || ts.length >= MAX_EVENTS) return;
    ts.push(v);
    render(-1);
  };
  const onAdd = (e: Event) => {
    e.preventDefault();
    // The browser only submits a whole minute inside the timeline (required, min, max, step) and says so otherwise.
    addEvent(Number(minute.value) * MIN);
  };
  addRow.addEventListener('submit', onAdd);
  cleanups.push(() => addRow.removeEventListener('submit', onAdd));

  function draw() {
    if (!width) return;
    const W = width;
    const m = { l: 8, r: 8 };
    const H = 176;
    const x = (v: number) => m.l + (v / SPAN) * (W - m.l - m.r);
    const walk = binSessions(ts);
    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ss-svg ss-bins-svg', role: 'img',
      'aria-label': `${ts.length} events in ${walk.bins.length} occupied bins, cut into ${walk.sessions.length} sessions` });
    const yBin = 22, hBin = 70, yEv = 57, ySess = 128;
    for (let b = 0; b < SPAN / BIN; b++) {
      const cell = walk.bins.find((c) => c.index === b);
      chart.append(svg('rect', { x: x(b * BIN), y: yBin, width: x(BIN) - x(0), height: hBin, class: `ss-bin${cell ? ' is-on' : ''}` }));
      chart.append(svg('text', { x: x(b * BIN + BIN / 2), y: yBin - 7, class: 'ss-tick', 'text-anchor': 'middle' }, cell ? `${cell.count}` : ''));
      if (cell) chart.append(svg('line', { x1: x(cell.min), x2: Math.max(x(cell.max), x(cell.min) + 1), y1: yBin + hBin - 9, y2: yBin + hBin - 9, class: 'ss-span' }));
    }
    for (let b = 0; b <= SPAN / BIN; b += 2) chart.append(svg('text', { x: x(b * BIN), y: H - 4, class: 'ss-tick', 'text-anchor': b === 0 ? 'start' : b === SPAN / BIN ? 'end' : 'middle' }, `${b / 2}h`));
    walk.sessions.forEach((s, k) => {
      chart.append(svg('rect', { x: x(s.start) - 3, y: ySess, width: Math.max(6, x(s.last) - x(s.start) + 6), height: 14, class: `ss-sess ${k % 2 ? 'is-alt' : ''}` }));
    });
    walk.joins.forEach((j) => {
      if (j.joined) chart.append(svg('line', { x1: x(j.from), x2: x(j.to), y1: ySess + 7, y2: ySess + 7, class: 'ss-join' }));
      else chart.append(svg('line', { x1: (x(j.from) + x(j.to)) / 2, x2: (x(j.from) + x(j.to)) / 2, y1: ySess - 4, y2: ySess + 18, class: 'ss-cut' }));
    });
    chart.append(svg('text', { x: m.l, y: ySess - 8, class: 'ss-tick' }, 'sessions'));
    const hit = svg('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H, class: 'ss-hit ss-add' });
    hit.addEventListener('click', (ev) => {
      const r = chart.getBoundingClientRect();
      const v = Math.round((((ev as MouseEvent).clientX - r.left - m.l) / (W - m.l - m.r)) * SPAN / 1000) * 1000;
      addEvent(v);
    });
    chart.append(hit);
    ts.forEach((v, i) => {
      const g = svg('g', { class: 'ss-ev', tabindex: 0, role: 'button', 'aria-label': `event at ${clock(v)}; remove` });
      g.append(svg('line', { x1: x(v), x2: x(v), y1: yEv - 14, y2: yEv + 14 }), svg('circle', { cx: x(v), cy: yEv, r: 9, class: 'ss-ev-hit' }));
      const remove = (e: Event) => {
        e.stopPropagation();
        ts.splice(i, 1);
        render(-1);
        // The timeline was redrawn, which dropped the focus with the old button. From the keyboard, carry on at the
        // event now in its place (or the last one), or at the add field once none are left.
        if (e.type === 'keydown') (plot.querySelectorAll<SVGGElement>('.ss-ev')[Math.min(i, ts.length - 1)] ?? minute).focus();
      };
      g.addEventListener('click', remove);
      g.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') { e.preventDefault(); remove(e); } });
      chart.append(g);
    });
    plot.replaceChildren(chart);
  }

  function render(p: number) {
    preset = p;
    t.setActive(preset);
    const walk = binSessions(ts);
    const ref = sortedSessions(ts);
    const same = JSON.stringify(ref) === JSON.stringify(walk.sessions);
    out.replaceChildren();
    if (!ts.length) { out.append(el('p', undefined, 'No events yet.')); draw(); return; }
    const binLine = el('p');
    binLine.append(el('strong', undefined, 'Bins. '), document.createTextNode(walk.bins.map((c) => `${clock(c.min)}${c.max > c.min ? `–${clock(c.max)}` : ''} (${c.count})`).join(', ')));
    const walkLine = el('p');
    walkLine.append(el('strong', undefined, 'Walk. '), document.createTextNode(walk.joins.length
      ? walk.joins.map((j) => `${gapText(j.gap)} ${j.joined ? 'joins' : 'splits'}`).join(', ')
      : 'one occupied bin, so one session'));
    const result = el('p');
    result.append(el('strong', undefined, `${walk.sessions.length} session${walk.sessions.length === 1 ? '' : 's'}. `),
      document.createTextNode(same ? 'Sorting the same events and cutting at gaps over 30 minutes gives exactly these sessions.' : 'This differs from the sorted answer.'));
    out.append(binLine, walkLine, result);
    draw();
  }
  onWidth(plot, (w) => { width = w; draw(); }, cleanups);
  render(0);
}

export function initClickstreamEngine(options: ClickstreamEngineOptions): () => void {
  const mounts: Array<[string, typeof mountBins]> = [['#ss-ladder', mountTiming], ['#ss-bins', mountBins]];
  const cleanups: Array<() => void> = [];
  for (const [selector, mount] of mounts) {
    const node = options.root.querySelector<HTMLElement>(selector);
    if (node) mount(node, options, cleanups);
  }
  return () => cleanups.splice(0).forEach((c) => c());
}
