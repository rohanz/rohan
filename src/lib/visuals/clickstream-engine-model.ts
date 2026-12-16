// Data and pure logic behind the clickstream engine article widgets
// (rendering lives in clickstream-engine.ts). The timings come from the
// entry's commit messages; binSessions re-implements the engine's
// sessionizer (src/main.rs `Bins`) so the widget shows what the Rust does.

// ------------------------------------------------------------ timing

export interface Step {
  commit: string;
  /** Short plain-words name for the change, shown next to its bar. */
  label: string;
  /** Process wall seconds, 20M events, 8-vCPU Cascade Lake VM, huge pages
   *  on, output checked against the known answer before timing. */
  seconds: number;
}

// Only commits timed in this one series are listed. Two early commits were
// timed with huge pages off only; mixing series would make bars incomparable.
export const STEPS: Step[] = [
  { commit: '65bd24a', label: 'first parallel engine', seconds: 1.49 },
  { commit: '4f42614', label: 'sessions without sorting', seconds: 1.0645 },
  { commit: 'c681bee', label: 'SIMD line parser', seconds: 0.986 },
  { commit: '793b302', label: 'release memory early', seconds: 0.954 },
  { commit: '763a4b4', label: 'no shared table in the parser', seconds: 0.915 },
  { commit: '901f8e1', label: 'prefetch the input', seconds: 0.881 },
  { commit: '01d2598', label: 'one scan per line', seconds: 0.859 },
  { commit: 'b2add9a', label: 'parallel cleanup at exit', seconds: 0.835 },
  { commit: '47a8af4', label: 'two-stage parser', seconds: 0.749 },
  { commit: '26420b6', label: 'parser fine-tuning', seconds: 0.718 },
  { commit: 'b1a9bda', label: 'per-person stages rebuilt', seconds: 0.665 },
];

// ------------------------------------------------------------ sessions

export const GAP = 1_800_000;
export const BIN = 1_800_000;

export interface BinCell { index: number; min: number; max: number; count: number }
export interface Session { start: number; last: number; count: number }
export interface BinWalk { bins: BinCell[]; sessions: Session[]; joins: Array<{ from: number; to: number; gap: number; joined: boolean }> }

/**
 * The engine's sessionizer (src/main.rs `Bins` + `person_bins`): events arrive
 * in any order and each one only updates its 30-minute bin's min, max and
 * count. Two events in one bin are less than 30 minutes apart, so they always
 * share a session; walking the occupied bins in order and comparing each
 * bin's min with the running max cuts the sessions. No sort.
 */
export function binSessions(ts: number[]): BinWalk {
  const cells = new Map<number, BinCell>();
  for (const t of ts) {
    const i = Math.floor(t / BIN);
    const c = cells.get(i);
    if (c) { c.min = Math.min(c.min, t); c.max = Math.max(c.max, t); c.count++; }
    else cells.set(i, { index: i, min: t, max: t, count: 1 });
  }
  const bins = [...cells.values()].sort((a, b) => a.index - b.index);
  const sessions: Session[] = [];
  const joins: BinWalk['joins'] = [];
  for (const c of bins) {
    const open = sessions[sessions.length - 1];
    if (open) {
      const gap = c.min - open.last;
      const joined = gap <= GAP;
      joins.push({ from: open.last, to: c.min, gap, joined });
      if (joined) { open.last = c.max; open.count += c.count; continue; }
    }
    sessions.push({ start: c.min, last: c.max, count: c.count });
  }
  return { bins, sessions, joins };
}

/** The rules read literally: sort, then cut wherever a gap is over 30 minutes. */
export function sortedSessions(ts: number[]): Session[] {
  const s = [...ts].sort((a, b) => a - b);
  const out: Session[] = [];
  for (const t of s) {
    const open = out[out.length - 1];
    if (open && t - open.last <= GAP) { open.last = t; open.count++; }
    else out.push({ start: t, last: t, count: 1 });
  }
  return out;
}
