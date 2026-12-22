// Cases for `render-goldens-current.json`: the themes in use today, for what `render-goldens.json` (recorded from
// the pre-dedup forks) does not cover: Swiss, which classic now draws with, and the qla2 and qls renderers for
// every theme that shows them. The golden was recorded from the renderers as they were before the gallery theme
// (tools/record-render-goldens.sh, never from the working tree); `render-parity.test.ts` replays today's
// renderers through the same cases. Both sides pass their own modules in, so this file imports no renderer.
import * as S from './scenarios.js';
import qla2Data from '../../../../public/assets/data/agentic-analyst-data.json';

/** The modules a side renders with (its own `themes`, renderers and helpers). */
export interface Side {
  themes: { swissPalette: (accent?: string) => unknown; transitPalette: unknown; blueprintPalette: unknown };
  bqst: { drawEq: Function };
  qla: { drawCompound: Function; drawRoster: Function; drawQuant: Function };
  qlf: { drawLookahead: Function; drawKalman: Function; drawSurvivorship: Function };
  qla2: { drawLadder: Function; drawRatchet: Function; drawBench: Function; drawCosts: Function; drawPromotion: Function };
  qls: { drawLadder: Function };
  quant: { QUANT_BLOCKS: unknown; fitLadders: Function; beeswarmLevels: Function; lookaheadSeries: Function };
  lob: { replayScript: Function };
}

type Case = { w: number; draw: (ctx: unknown, palette: unknown) => void };

/** Palette name → its cases. Swiss gets every family it shows; transit and blueprint the two families the older
 *  golden lacks. */
export function currentCases(s: Side): Record<string, { palette: unknown; cases: Record<string, Case> }> {
  const qla2Cases: Record<string, Case> = {};
  const qlsCases: Record<string, Case> = {};
  for (const w of [320, 680]) {
    const o = (palette: unknown) => ({ w, palette });
    for (const key of Object.keys(qla2Data.ladder)) {
      qla2Cases[`qla2-ladder@${w}/${key}`] = { w, draw: (c, p) => s.qla2.drawLadder(c, o(p), (qla2Data.ladder as Record<string, unknown>)[key], { min: 0.6, max: 1 }) };
    }
    qla2Cases[`qla2-ratchet@${w}`] = { w, draw: (c, p) => s.qla2.drawRatchet(c, o(p), qla2Data.ratchet) };
    for (const mode of ['tokens', 'episodes']) qla2Cases[`qla2-bench@${w}/${mode}`] = { w, draw: (c, p) => s.qla2.drawBench(c, o(p), qla2Data.bench, mode) };
    qla2Cases[`qla2-costs@${w}`] = { w, draw: (c, p) => s.qla2.drawCosts(c, o(p), qla2Data.costs) };
    qla2Cases[`qla2-promotion@${w}`] = { w, draw: (c, p) => s.qla2.drawPromotion(c, o(p), qla2Data.ladder) };
    (s.lob.replayScript() as Array<{ book: unknown; trades: unknown; before: unknown; op: unknown }>).forEach((st, i) => {
      qlsCases[`qls-ladder@${w}/${i}`] = { w, draw: (c, p) => s.qls.drawLadder(c, o(p), st.book, st.trades, st.before, st.op) };
    });
  }
  const ladders = s.quant.fitLadders(s.quant.QUANT_BLOCKS) as Record<string, unknown>;
  const levels = s.quant.beeswarmLevels(s.quant.QUANT_BLOCKS);
  const la = { dates: S.LOOKAHEAD.dates, ...s.quant.lookaheadSeries(S.LOOKAHEAD.close, S.LOOKAHEAD.open) };
  const km = { dates: S.KALMAN.dates, kalman_beta: S.KALMAN.kalman_beta, ols: S.KALMAN.ols };
  const swissOnly: Record<string, Case> = {};
  for (const w of [S.WIDE, S.NARROW]) {
    const o = (palette: unknown) => ({ w, palette });
    swissOnly[`eq@${w}`] = { w, draw: (c, p) => s.bqst.drawEq(c, o(p)) };
    for (const cursor of [null, 20]) {
      swissOnly[`compound@${w}/${cursor}`] = { w, draw: (c, p) => s.qla.drawCompound(c, o(p), cursor) };
      swissOnly[`lookahead@${w}/${cursor}`] = { w, draw: (c, p) => s.qlf.drawLookahead(c, o(p), la, cursor) };
      swissOnly[`kalman@${w}/${cursor}`] = { w, draw: (c, p) => s.qlf.drawKalman(c, o(p), km, S.KALMAN_SPLIT_IDX, cursor) };
      swissOnly[`survivorship@${w}/${cursor}`] = { w, draw: (c, p) => s.qlf.drawSurvivorship(c, o(p), S.SURVIVORSHIP, cursor) };
    }
    for (const sel of S.ROSTER_SELECTIONS) swissOnly[`roster@${w}/${sel}`] = { w, draw: (c, p) => s.qla.drawRoster(c, o(p), S.ROSTER_MODELS, S.ROSTER_TEACHER, sel) };
    for (const key of Object.keys(ladders)) swissOnly[`quant@${w}/${key}`] = { w, draw: (c, p) => s.qla.drawQuant(c, o(p), s.quant.QUANT_BLOCKS, levels, ladders[key]) };
  }
  return {
    swiss: { palette: s.themes.swissPalette(), cases: { ...swissOnly, ...qla2Cases, ...qlsCases } },
    transit: { palette: s.themes.transitPalette, cases: { ...qla2Cases, ...qlsCases } },
    blueprint: { palette: s.themes.blueprintPalette, cases: { ...qla2Cases, ...qlsCases } },
  };
}
