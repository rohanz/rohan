import { describe, expect, it } from 'vitest';
import { BIN, GAP, STEPS, binSessions, sortedSessions } from './clickstream-engine-model';

// A small deterministic generator, so failures reproduce.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('timing steps', () => {
  it('matches the commit messages at both ends', () => {
    expect(STEPS[0]).toMatchObject({ commit: '65bd24a', seconds: 1.49 });
    expect(STEPS[STEPS.length - 1]).toMatchObject({ commit: 'b1a9bda', seconds: 0.665 });
  });
  it('gets faster at every step', () => {
    for (let i = 1; i < STEPS.length; i++) expect(STEPS[i].seconds).toBeLessThan(STEPS[i - 1].seconds);
  });
});

describe('sessions from bins', () => {
  it('joins at exactly 30:00.000 and splits at 30:00.001', () => {
    expect(binSessions([0, GAP]).sessions).toHaveLength(1);
    expect(binSessions([0, GAP + 1]).sessions).toHaveLength(2);
  });
  it('matches sorting on 5,000 random people, in any arrival order', () => {
    const next = rng(11);
    for (let k = 0; k < 5000; k++) {
      const n = 1 + Math.floor(next() * 30);
      const span = BIN * (1 + Math.floor(next() * 20));
      // a mix of uniform times and times right at the gap boundary
      const ts = Array.from({ length: n }, () => (next() < 0.3 ? Math.floor(next() * 8) * GAP + Math.floor(next() * 3) : Math.floor(next() * span)));
      expect(binSessions(ts).sessions).toEqual(sortedSessions(ts));
    }
  });
});
