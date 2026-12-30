// Signal flow of one MPST band, as static inline SVG: one row on wide pages (flowWideSvg), the tall
// drawing on narrow ones (flowSvg); the stylesheets show one of the two. Order, per stage (paths in the MPST repo):
//   +8 dB / -8 dB around the model   src/MbSaturator.h, HybridSaturator::process
//                                    (bandModelInputGain), design.md "Core Idea"
//   Cream, Grit or bloom at global + band drive, clamped 0..18 dB
//                                    MbProcessorDsp.cpp per-band loop; design.md
//   level correction (fixed gain by type and drive, before mix)
//                                    MbProcessorDsp.cpp: wet * bandAutoGain - dry; manual.md
//   added = wet - dry, then x mix, then focus (mid/side weights)
//                                    MbProcessorDsp.cpp, the `mid`/`side` lines
//   + dry, x Out, Amount blends the whole difference back towards dry
//                                    MbProcessorDsp.cpp (Out gain and dry correction), design.md
//                                    "Global Controls": dry + amount * (out * (dry + d) - dry)

const BOX_X = 150, BOX_W = 196;

function box(y: number, title: string, sub = ''): string {
  return `<rect x="${BOX_X}" y="${y}" width="${BOX_W}" height="${sub ? 42 : 30}" rx="3"/>
    <text x="${BOX_X + BOX_W / 2}" y="${y + (sub ? 18 : 19.5)}" class="mpst-flow-title">${title}</text>
    ${sub ? `<text x="${BOX_X + BOX_W / 2}" y="${y + 33}" class="mpst-flow-sub">${sub}</text>` : ''}`;
}

/** A junction on the wet path where the dry path joins (minus or plus). */
function junction(y: number, sign: '−' | '+', note: string): string {
  const cx = BOX_X + BOX_W / 2;
  return `<circle cx="${cx}" cy="${y}" r="10"/>
    <text x="${cx}" y="${y + 4.5}" class="mpst-flow-title">${sign}</text>
    <path d="M40 ${y}H${cx - 14}" class="mpst-flow-dry"/><path d="M${cx - 20} ${y - 4}l6 4-6 4"/>
    <text x="${cx + 18}" y="${y + 4}" class="mpst-flow-note">${note}</text>`;
}

export function flowSvg(): string {
  const cx = BOX_X + BOX_W / 2;
  // y of each stage, top to bottom.
  const y = { split: 44, up: 66, sat: 110, down: 166, match: 210, minus: 280, mix: 304, focus: 348, plus: 410, out: 434, amount: 490, end: 560 };
  const arrow = (from: number, to: number) => `<path d="M${cx} ${from}V${to - 2}"/><path d="M${cx - 4} ${to - 8}l4 6 4-6"/>`;
  return `<svg class="mpst-flow-svg mpst-flow-tall" viewBox="0 0 360 580" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" role="img" aria-labelledby="mpst-flow-title">
  <title id="mpst-flow-title">One band of MPST: the dry band passes straight down on the left. On the right it is raised 8 dB, saturated by Cream, Grit or Bloom, lowered 8 dB and given a fixed level correction; the dry band is subtracted to leave only what saturation added; that is scaled by mix and weighted by focus; the dry band is added back; Out sets the band's level; Amount blends the result back towards the dry band.</title>
  <text x="26" y="18" class="mpst-flow-title mpst-flow-start">band in</text>
  <path d="M40 26V${y.amount + 21}" class="mpst-flow-dry"/>
  <text x="34" y="${(y.split + y.minus) / 2}" class="mpst-flow-sub" transform="rotate(-90 34 ${(y.split + y.minus) / 2})">dry, untouched</text>
  <path d="M40 ${y.split}H${cx}V${y.up - 2}"/><path d="M${cx - 4} ${y.up - 8}l4 6 4-6"/>
  ${box(y.up, '+8 dB')}
  ${arrow(y.up + 30, y.sat)}
  ${box(y.sat, 'cream, grit or bloom', 'at global drive + band drive')}
  ${arrow(y.sat + 42, y.down)}
  ${box(y.down, '−8 dB')}
  ${arrow(y.down + 30, y.match)}
  ${box(y.match, 'level correction', 'a fixed gain for its type and drive')}
  ${arrow(y.match + 42, y.minus - 10)}
  ${junction(y.minus, '−', '= added')}
  <path d="M${cx} ${y.minus + 10}V${y.mix}"/>
  ${box(y.mix, '× mix')}
  ${arrow(y.mix + 30, y.focus)}
  ${box(y.focus, 'mid/side focus')}
  ${arrow(y.focus + 30, y.plus - 10)}
  ${junction(y.plus, '+', 'dry back')}
  <path d="M${cx} ${y.plus + 10}V${y.out}"/>
  ${box(y.out, '× out', 'the whole band’s level')}
  ${arrow(y.out + 42, y.amount)}
  <rect x="${BOX_X}" y="${y.amount}" width="${BOX_W}" height="42" rx="3" stroke-dasharray="4 4"/>
  <text x="${cx}" y="${y.amount + 18}" class="mpst-flow-title">amount</text>
  <text x="${cx}" y="${y.amount + 33}" class="mpst-flow-sub">dry + amount × (this − dry)</text>
  <path d="M40 ${y.amount + 21}H${BOX_X - 4}" class="mpst-flow-dry"/><path d="M${BOX_X - 10} ${y.amount + 17}l6 4-6 4"/>
  ${arrow(y.amount + 42, y.end)}
  <text x="${cx}" y="${y.end + 14}" class="mpst-flow-title">band out</text>
</svg>`;
}

/**
 * The same band as one row, for wide pages: the tall drawing is over a screen high at the article's
 * column width, and a flow you have to scroll cannot be read at a glance. The +8 dB, model and -8 dB
 * stages are one box here; the "band level" section explains them.
 */
export function flowWideSvg(): string {
  const Y = 64, TOP = 42, H = 44, RAIL = 140;
  const hbox = (x: number, w: number, title: string, sub = '', dashed = false) =>
    `<rect x="${x}" y="${TOP}" width="${w}" height="${H}" rx="3"${dashed ? ' stroke-dasharray="4 4"' : ''}/>
    <text x="${x + w / 2}" y="${sub ? Y - 3 : Y + 4.5}" class="mpst-flow-title">${title}</text>
    ${sub ? `<text x="${x + w / 2}" y="${Y + 13}" class="mpst-flow-sub">${sub}</text>` : ''}`;
  const to = (x1: number, x2: number) => `<path d="M${x1} ${Y}H${x2 - 2}"/><path d="M${x2 - 8} ${Y - 4}l6 4-6 4"/>`;
  // The dry band rises from the rail into a junction (or into amount's box).
  const up = (cx: number, bottom: number) =>
    `<path d="M${cx} ${RAIL}V${bottom + 2}" class="mpst-flow-dry"/><path d="M${cx - 4} ${bottom + 8}l4-6 4 6"/>`;
  const join = (cx: number, sign: '−' | '+', note: string) =>
    `<circle cx="${cx}" cy="${Y}" r="10"/><text x="${cx}" y="${Y + 4.5}" class="mpst-flow-title">${sign}</text>
    <text x="${cx}" y="${TOP - 6}" class="mpst-flow-sub">${note}</text>${up(cx, Y + 10)}`;
  return `<svg class="mpst-flow-svg mpst-flow-wide" viewBox="0 0 724 166" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" role="img" aria-labelledby="mpst-flow-wide-title">
  <title id="mpst-flow-wide-title">One band of MPST, left to right: the band is saturated by Cream, Grit or Bloom between an 8 dB boost and an 8 dB cut, then given a fixed level correction; the dry band is subtracted to leave only what saturation added; that is scaled by mix and weighted by focus; the dry band is added back; Out sets the band's level; Amount blends the result back towards the dry band, which runs untouched underneath.</title>
  <text x="0" y="30" class="mpst-flow-title mpst-flow-start">band in</text>
  <path d="M2 ${Y}H14"/><path d="M14 ${Y}V${RAIL}H661" class="mpst-flow-dry"/>
  <text x="24" y="${RAIL + 16}" class="mpst-flow-sub mpst-flow-start">dry, untouched</text>
  ${to(14, 34)}
  ${hbox(34, 140, 'cream, grit or bloom', '+8 dB in, −8 dB out')}
  ${to(174, 190)}
  ${hbox(190, 124, 'level correction')}
  ${to(314, 330)}
  ${join(340, '−', '= added')}
  ${to(350, 366)}
  ${hbox(366, 56, '× mix')}
  ${to(422, 438)}
  ${hbox(438, 62, 'focus')}
  ${to(500, 516)}
  ${join(526, '+', 'dry back')}
  ${to(536, 552)}
  ${hbox(552, 56, '× out')}
  ${to(608, 624)}
  ${hbox(624, 74, 'amount', '', true)}
  ${up(661, TOP + H)}
  ${to(698, 720)}
  <text x="722" y="30" class="mpst-flow-title mpst-flow-end">band out</text>
</svg>`;
}

export function initMpstFlow(node: HTMLElement): () => void {
  node.innerHTML = `<figure class="mpst-flow">${flowWideSvg()}${flowSvg()}<figcaption>One band. The saturation path only ever produces a difference, and everything after the minus sign shapes that difference before the dry band comes back.</figcaption></figure>`;
  return () => {};
}
