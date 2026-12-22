// The gallery's sound table must stay as Rohan chose it by ear (data/gallery-sound.ts): every entry is pinned here,
// every sound it names is one soundfeel/core holds (or one the theme defines from a core recipe), and the section
// chords are classic's, not copies.
import { recipeOf, renderSound, sounds } from 'soundfeel/core';
import { describe, expect, it } from 'vitest';
import { CHORDS, DEFINED, HOVER_TIERS, KEY, MATERIAL, NO_PRESS, PLAYING, TABLE, TIMING } from './gallery-sound';
import { SECTIONS } from './soundfeel';

describe('the gallery sound table', () => {
  it('is in G major, in wood', () => {
    expect(KEY).toBe('G major');
    expect(MATERIAL).toBe('wood');
  });

  it('pins every entry', () => {
    expect(TABLE.hover(false)).toEqual(['detent-plastic', { level: 0.5 }]);
    expect(TABLE.hover(true)).toEqual(['detent-plastic', { pitch: 1.3, level: 0.5 }]);
    expect(TABLE.down({ section: '/gallery/about' })).toEqual(['notch-go', { intensity: 0.5, level: 0.65 }]);
    expect(TABLE.down({ article: true })).toEqual(['tine', { note: 3, ring: 0.6, level: 0.7 }]);
    expect(TABLE.down({ article: true, turn: 'next' })).toEqual(['tine', { note: 5, ring: 0.6, level: 0.7 }]);
    expect(TABLE.down({ article: true, turn: 'prev' })).toEqual(['tine', { note: 1, ring: 0.6, level: 0.7 }]);
    expect(TABLE.arrive({ section: '/gallery/music' })).toEqual(['fold', { chord: ['F3', 'C4', 'E4', 'G4', 'A4'], level: 2 }]);
    expect(TABLE.arrive({ article: true })).toEqual(['bloom', { note: 6, level: 0.7 }]);
    expect(TABLE.out()).toEqual(['send', {}]);
    expect(TABLE.press()).toEqual(['tap-glass', { level: 1.42 }]);
    expect(TABLE.control(0)).toEqual(['tap-glass', { level: 1.42, pitch: 1 }]);
    expect(TABLE.control(1)).toEqual(['tap-glass', { level: 1.42, pitch: 1.05 }]);
    expect(TABLE.control(30)).toEqual(['tap-glass', { level: 1.42, pitch: 1.63 }]); // ten places at most
    expect(TABLE.slide(0)).toEqual(['tick', { pitch: 0.8 }]);
    expect(TABLE.slide(1)).toEqual(['tick', { pitch: 1.6 }]);
    expect(TABLE.filter(false, false)).toEqual(['click', { off: false }]);
    expect(TABLE.filter(true, false)).toEqual(['click', { off: true }]);
    expect(TABLE.filter(false, true)).toBeNull();
    expect(TABLE.palette('dawn', false)).toEqual(['toggle', { off: false }]);
    expect(TABLE.palette('dusk', false)).toEqual(['toggle', { off: true }]);
    expect(TABLE.palette('dusk', true)).toBeNull();
    expect(TABLE.soundOn()).toEqual(['bloom', { note: 1, level: 0.8 }]);
    expect(TABLE.soundOff()).toEqual(['toggle', { off: true }]);
    expect(TABLE.toc()).toEqual(['notch', { intensity: 0.5, pitch: 1.25 }]);
    expect(TABLE.step(true)).toEqual(['notch', { intensity: 0.5, pitch: 1.1 }]);
    expect(TABLE.step(false)).toEqual(['notch', { intensity: 0.5, pitch: 0.9 }]);
    expect(TABLE.depart()).toEqual(['tick', { level: 0.6 }]);
    expect(TABLE.stop(true, false)).toEqual(['notch', { intensity: 0.35, level: 1 }]);
    expect(TABLE.stop(true, true)).toEqual(['notch', { intensity: 0.5, level: 1 }]);
    expect(TABLE.stop(false, false)).toEqual(['notch', { intensity: 0.35, level: 0.7 }]);
    expect(TABLE.gloss(true)).toEqual(['pickup', { level: 0.7 }]);
    expect(TABLE.gloss(false)).toEqual(['dismiss', {}]);
    expect(TABLE.zoom(true)).toEqual(['lift', { seconds: 0.22, level: 0.8 }]);
    expect(TABLE.zoom(false)).toEqual(['settle', { seconds: 0.22, level: 0.8 }]);
    expect(TABLE.copied(true)).toEqual(['copy', {}]);
    expect(TABLE.copied(false)).toEqual(['error', {}]);
    expect(TABLE.error()).toEqual(['error', {}]);
    expect(TABLE.end()).toEqual(['knock', { intensity: 0.35 }]);
    expect(Object.keys(TABLE)).toHaveLength(20); // a new moment is added here too, with Rohan's say-so
  });

  it('pins the timings', () => {
    expect(TIMING).toEqual({ arrive: 100, pair: 160, pairEvery: 250, hoverEvery: 90, scrollQuiet: 300, slideEvery: 90 });
  });

  it('plays the section chords classic plays, by gallery path', () => {
    expect(CHORDS).toEqual({
      '/gallery': SECTIONS['/'],
      '/gallery/projects': SECTIONS['/projects'],
      '/gallery/music': SECTIONS['/music'],
      '/gallery/about': SECTIONS['/about'],
    });
  });

  it('names only sounds soundfeel/core holds, or ones it defines from a core recipe', () => {
    const defined = DEFINED as Record<string, { from: string }>;
    for (const { from } of Object.values(defined)) expect(recipeOf(from), from).toBeDefined();
    const t = TABLE;
    const all = [t.hover(true), t.down({ section: '/gallery' }), t.down({ article: true }), t.arrive({ section: '/gallery' }), t.arrive({ article: true }),
      t.out(), t.press(), t.control(1), t.slide(0.5), t.filter(false, false), t.palette('dusk', false), t.soundOn(), t.soundOff(), t.toc(),
      t.step(true), t.depart(), t.stop(true, true), t.gloss(true), t.gloss(false), t.zoom(true), t.zoom(false), t.copied(true), t.copied(false), t.error(), t.end()];
    const names = new Set(all.map((sound) => sound![0]));
    for (const name of names) expect(name in sounds || name in defined, name).toBe(true);
    // and every one renders with the theme's options, in its key and material
    for (const name of names) {
      const from = defined[name]?.from ?? name;
      expect(renderSound(from, {}, { key: KEY, material: MATERIAL, sampleRate: 8000, seed: 1 }).length, name).toBeGreaterThan(0);
    }
  });

  it('keeps the hover tiers, the silent presses and the playing state as chosen', () => {
    expect(HOVER_TIERS.map(([, small]) => small)).toEqual([null, true, false, false]);
    expect(HOVER_TIERS[0][0]).toContain('a.painting');
    expect(HOVER_TIERS[1][0]).toContain('.themes button');
    expect(HOVER_TIERS[1][0]).toContain('.theme-pick :is(button, a)');
    for (const silent of ['[data-play]', '[data-go]', '.lcm-key', '#bqst-audio-demo button', '.stage a[href^="#"]', '.theme-menu a', '[data-astro-reload]']) {
      expect(NO_PRESS).toContain(silent);
    }
    expect(PLAYING).toBe('.m-play[aria-pressed="true"], .bqst-audio-play[aria-pressed="true"]');
  });
});
