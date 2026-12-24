// The gallery music page (pages/gallery/music.astro, styles/gallery/music.css). The titles are a list; a press
// on one makes it current (its cover, painting and details). Side by side the page is one scroll stop per song
// and the song follows the scroll. Any change of song while one plays (a title, the list's arrows, a scroll once
// stops it, faded out and back to its start, and leaves the new one paused: only the play button (or Space)
// starts a song (the owner's rule). A scroll fades it with the position, silent halfway to the next stop
// (where the snap carries the page on), and stops it there, while the page still moves. The six drawings (music-draw.ts) show the
// current song's resting picture (a stored moment of its snippet: src/data/music-rest.json and
// gallery-music.json, made by tools/music-rest-data.mjs) and pass to the live signal while it plays.
//
// Lifecycle: everything is set up on astro:page-load and taken down on astro:before-swap (the song stops, the
// frame loop ends, listeners and observers go, the audio nodes are disconnected). The audio context is the
// site's shared one (lib/audio/shared-context.ts) and is never closed.
import { SONGS } from '../../data/music';
import restData from '../../data/music-rest.json';
import galleryMusic from '../../data/gallery-music.json';
import { inGallery } from './here';
import { SPECTRUM, bandHeight, bandsFor, decodeEnvelope, type Band } from '../../lib/audio/gallery-spectrum';
import { sharedAudioContext } from '../../lib/audio/shared-context';
import { VU_CALIBRATION_GAIN, VU_LAMP_FROM, vuAverage } from '../../lib/visuals/vu-face';
import { SCOPE_PTS, SCOPE_STEP, TRAIL_FRAMES, VuChannel, drawAll, type Envelope, type Signal } from './music-draw';
import { onPage } from './ready';

type Rest = { wave: number[]; scope: number[]; corr: number };
type Stored = { freq: number[]; lo: string; hi: string };
const RESTS_RAW = restData as Record<string, Rest>;
const STORED = galleryMusic.songs as Record<string, Stored>;

/** Which song a scroll shows: home's rule and numbers (the change starts as the scroll does, LEAD of a stop
 *  past the one before; the direction turns only after TURN the other way). Keep the two pages alike. */
const LEAD = 0.14, LEAD_PX = 130, TURN = 0.03;
/** The scroll is at rest after this long without a scroll event (ms). */
const REST = 140;
/** A wheel event this soon after a chosen song's glide began does not end the glide (a trackpad's tail). */
const CLICK_WINS = 1200;
/** The fade that stops a song scrolled away from, so it ends without a click (ms). */
const FADE = 150;
/** How long the drawings take to pass between a song's resting picture and the live signal, either way (ms). */
const WAKE = 260;
/** Samples in the scope's trace, live and stored. */
const SCOPE_N = 512;
/** The lamp stays lit this long after the needle was last past 0 VU (ms). */
const VU_LAMP_MS = 1000;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
// -48..0 dBFS along a level meter.
const levelOf = (sumOfSquares: number, count: number) => clamp((20 * Math.log10(Math.max(Math.sqrt(sumOfSquares / count), 1e-6)) + 48) / 48, 0, 1);

// The stored pictures, decoded once for the visit.
const n = SONGS.length;
const WAVES: Envelope[] = SONGS.map((s) => {
  const e = STORED[s.audio];
  return e ? { lo: decodeEnvelope(e.lo), hi: decodeEnvelope(e.hi), rate: galleryMusic.rate } : { lo: new Float32Array(0), hi: new Float32Array(0), rate: galleryMusic.rate };
});
const RESTS = SONGS.map((s) => {
  const r = RESTS_RAW[s.audio], f = STORED[s.audio]?.freq;
  const left = (r?.scope ?? []).filter((_, k) => k % 2 === 0).map((x) => x / 100), right = (r?.scope ?? []).filter((_, k) => k % 2 === 1).map((x) => x / 100);
  const sq = (a: number[]) => a.reduce((sum, x) => sum + x * x, 0);
  // the stereo figure: as many stored samples as a live frame takes, spaced as it spaces them
  const at = (a: number[], k: number) => a[k * SCOPE_STEP] ?? 0;
  return {
    wave: Float32Array.from({ length: SCOPE_N }, (_, k) => (r?.wave[k] ?? 0) / 100),
    curve: Float32Array.from({ length: SPECTRUM.bands }, (_, k) => (f?.[k] ?? 0) / 1000),
    side: Float32Array.from({ length: SCOPE_PTS }, (_, k) => at(left, k) - at(right, k)),
    mid: Float32Array.from({ length: SCOPE_PTS }, (_, k) => at(left, k) + at(right, k)),
    corr: (r?.corr ?? 100) / 100,
    level: { L: left.length ? levelOf(sq(left), left.length) : 0, R: right.length ? levelOf(sq(right), right.length) : 0 },
  };
});

const still = matchMedia('(prefers-reduced-motion: reduce)');

type Player = { audio: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode; mono: AnalyserNode; spec: AnalyserNode; L: AnalyserNode; R: AnalyserNode; split: ChannelSplitterNode };
type Playing = { i: number; audio: HTMLAudioElement; from: number; sounding: boolean };

function init() {
  const main = document.querySelector<HTMLElement>('.mu');
  const track = document.querySelector<HTMLElement>('.m-track');
  if (!main || !track || !inGallery()) return;
  const teardown: (() => void)[] = [];
  const on = (target: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
    target.addEventListener(type, fn, opts);
    teardown.push(() => target.removeEventListener(type, fn, opts));
  };
  const list = main.querySelector<HTMLElement>('.m-list')!;
  const seek = main.querySelector<HTMLInputElement>('.m-progress')!;
  const time = main.querySelector<HTMLElement>('.m-time')!;
  const playButton = main.querySelector<HTMLButtonElement>('[data-play]')!;
  const say = main.querySelector<HTMLElement>('.m-say')!;
  const failNote = main.querySelector<HTMLElement>('.m-fail')!;
  const audios = [...main.querySelectorAll<HTMLAudioElement>('audio[data-i]')];
  const canvases = [...main.querySelectorAll<HTMLCanvasElement>('canvas[data-viz]')];
  const font = getComputedStyle(document.documentElement).getPropertyValue('--grot');

  let cur = 0;
  let playing: Playing | null = null;

  // ---------- the current song ----------
  /** Makes song i current: title, cover, painting, details. A song playing that is not it stops (settle()),
   *  unless the page is scrolling past (`scrolling`): then the scroll's position decides (follow()). */
  function show(i: number, scrolling = false) {
    const was = cur;
    cur = clamp(i, 0, n - 1);
    const focused = document.activeElement?.closest<HTMLElement>('.m-song') ?? null;
    main!.querySelectorAll<HTMLElement>('[data-go]').forEach((el) => el.setAttribute('aria-current', String(Number(el.dataset.i) === cur)));
    main!.querySelectorAll<HTMLElement>('.m-song').forEach((el) => {
      const d = Number(el.dataset.i) - cur;
      el.dataset.at = String(Math.sign(d)); el.inert = d !== 0;
    });
    // Focus in the details of a song that has just left (now inert) would drop to the page, and the next Tab
    // start from the top: the details now shown take it, so Tab goes on into them (as home's stage does).
    // It is shown a moment later (music.css: hidden until the old one has faded), and a hidden element cannot
    // take the focus, so that waits for its visibility to change; by then it must still be the one shown.
    // Only its own visibility counts: a child's transition bubbles up, and its opacity may end first.
    // A cancelled change (another song chosen meanwhile) drops the wait, or it would take the focus later.
    if (focused?.inert) {
      const now = main!.querySelector<HTMLElement>(`.m-song[data-i="${cur}"]`)!;
      now.tabIndex = -1;
      const take = () => { if (!now.inert && !main!.querySelector('.m-song:focus-within')) now.focus({ preventScroll: true }); };
      const settled = (e: TransitionEvent) => {
        if (e.target !== now || e.propertyName !== 'visibility') return;
        now.removeEventListener('transitionend', settled); now.removeEventListener('transitioncancel', settled);
        if (e.type === 'transitionend') take();
      };
      if (getComputedStyle(now).visibility === 'visible') take();
      else { now.addEventListener('transitionend', settled); now.addEventListener('transitioncancel', settled); }
    }
    if (cur !== was) { failNote.hidden = true; say.textContent = `${SONGS[cur].title}, ${SONGS[cur].artist}`; }
    band();
    cover(cur); painting(cur);
    if (!playing) { tell(audios[cur]); drawIdle(); } // a paused song keeps its place
    else if (!scrolling) settle();
  }
  /** Puts the list's ink band on the current title's row (CSS slides it there). */
  function band() {
    const row = list.children[cur] as HTMLElement;
    list.style.setProperty('--by', `${row.offsetTop}px`); list.style.setProperty('--bh', `${row.offsetHeight}px`);
  }
  /** One picture per song lying in one box. Returns what brings song i's to the front: once decoded it fades in
   *  over the one showing, which stays underneath until covered, so the box is never empty. */
  function stack(els: HTMLElement[]) {
    let front: HTMLElement | null = els.find((el) => el.classList.contains('is-in')) ?? null, layer = 0;
    return (i: number) => {
      const el = els[i];
      if (!el || front === el) return;
      const put = () => {
        if (cur !== i || front === el) return; // another song was chosen while this one decoded
        front = el;
        el.style.zIndex = String(++layer);
        el.classList.add('is-in');
        const settle = () => { if (front === el) for (const c of els) if (c !== el) c.classList.remove('is-in'); };
        if (!main!.classList.contains('is-ready') || still.matches) settle();
        else el.animate({ opacity: [0, 1] }, 250).finished.then(settle, () => {});
      };
      const img = el.querySelector('img');
      if (img) img.decode().then(put, put); else put();
    };
  }
  const cover = stack([...main.querySelectorAll<HTMLElement>('.m-cover')]);
  const painting = stack([...main.querySelectorAll<HTMLElement>('.m-paint')]);
  const toggle = () => (playing ? pause() : start(cur));

  on(main, 'click', (e) => {
    const target = e.target as Element;
    const title = target.closest<HTMLElement>('[data-go]');
    if (title) go(Number(title.dataset.i));
    else if (target.closest('[data-play]')) toggle();
  });
  // Only where the browser can seek (a server without range requests restarts the snippet instead).
  on(seek, 'input', () => {
    const audio = audios[cur], to = Number(seek.value);
    if (audio.seekable.length && audio.seekable.end(audio.seekable.length - 1) >= to) audio.currentTime = to;
    tell(audio);
  });
  // In the list, up and down choose the song before or after and take the focus with them. Space plays or
  // pauses where the songs are stops (a focused control keeps its own); every other key is the browser's, whose
  // scroll keys move a stop, as on home.
  on(list, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault(); // also tells the listener below that this key was not the visitor scrolling
    go(cur + (e.key === 'ArrowUp' ? -1 : 1));
    list.children[cur].querySelector('button')!.focus();
  });
  on(window, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (e.key === ' ' && !(e.target as Element).closest?.('button, a, input') && where() !== undefined) { e.preventDefault(); toggle(); }
  });

  // ---------- a stop per song (side by side only; music.css) ----------
  // The browser's scroll snap makes one gesture one stop; this only reads the position, as home does, and
  // writes it only when a song is chosen some other way (go()). Wheel events are not read by hand: script
  // cannot tell one large scroll from several, the browser can.
  const stop0 = track.firstElementChild as HTMLElement;
  /** How far the page is scrolled, in stops; undefined when stacked (the track is not displayed). */
  const where = () => { const h = stop0.offsetHeight; return h ? (scrollY - track.offsetTop) / h : undefined; };
  let dir = 1, edge = 0; // the way the page is going, and the furthest it has been that way (stops)
  let resting: ReturnType<typeof setTimeout> | undefined;
  // A chosen song is shown at once and the page glides to its stop; `goal` holds it until the scroll arrives,
  // so the stops passed are not shown. A wheel within CLICK_WINS does not end it; a touch, a key, a later wheel
  // or a scroll that rests elsewhere does.
  let goal: number | null = null, chosen = -Infinity;
  function go(i: number) {
    show(i);
    const p = where();
    if (p === undefined || Math.abs(p - cur) < 0.01) return;
    goal = cur; chosen = performance.now();
    (track!.children[cur] as HTMLElement).scrollIntoView(); // smooth, or at once under reduced motion (shared.css)
  }
  /** The page is where it is: the nearest stop's song. */
  function land() {
    goal = null;
    const p = where();
    if (p === undefined) return;
    edge = p;
    show(Math.round(p));
  }
  /** Song `cur` is the one chosen: a song still playing that is not it stops; `cur` waits, paused. */
  function settle() { if (playing && playing.i !== cur) pause(true); }
  function rest() {
    // A second choice made while the page still glides to the first can stop short, on a stop between
    // (scroll-snap-stop: always): soon after a choice its glide is started again, as on home.
    if (goal !== null && performance.now() - chosen < CLICK_WINS && Math.abs((where() ?? goal) - goal) >= 0.01) (track!.children[goal] as HTMLElement).scrollIntoView();
    else if (goal !== null) land();
    else settle();
  }
  function follow() {
    const p = where();
    if (p === undefined) return;
    clearTimeout(resting); resting = setTimeout(rest, REST);
    if (goal !== null) {
      if (Math.abs(p - goal) < 0.01) { goal = null; edge = p; }
      return;
    }
    // The song playing is as loud as the page is near its stop: full there, silent halfway to the next, and
    // stopped past that (the snap goes on from there). A scroll that turns back sooner brings it back up.
    if (playing) {
      const away = Math.abs(p - playing.i);
      if (away >= 0.5) pause(true); else level(playing.i, 1 - 2 * away);
    }
    if ((p - edge) * dir >= 0) edge = p;
    else if (Math.abs(p - edge) > TURN) { dir = -dir; edge = p; }
    else return;
    const lead = Math.max(LEAD, LEAD_PX / stop0.offsetHeight);
    const to = clamp(dir > 0 ? Math.max(cur, Math.ceil(p - lead)) : Math.min(cur, Math.floor(p + lead)), 0, n - 1); // clamp: the bounce past an end
    if (to !== cur) show(to, true);
  }
  on(window, 'scroll', follow, { passive: true });
  for (const type of ['wheel', 'touchstart', 'keydown']) on(window, type, (e) => {
    if (goal === null || e.defaultPrevented || (type === 'wheel' && performance.now() - chosen < CLICK_WINS)) return;
    land();
  }, { passive: true });
  on(window, 'resize', land);
  on(window, 'pageshow', (e) => { if ((e as PageTransitionEvent).persisted) land(); });
  // WebKit applies the stylesheet the router has just added a moment after astro:page-load, so a page arriving
  // by Back already scrolled to a song's stop had no stops yet when it landed: landed again once they have a size.
  let stopH = stop0.offsetHeight;
  const relaid = new ResizeObserver(() => { if (stop0.offsetHeight !== stopH) { stopH = stop0.offsetHeight; land(); } });
  relaid.observe(stop0);
  teardown.push(() => relaid.disconnect());

  // ---------- resting and live ----------
  // `live` runs 0 (rest) to 1 over WAKE ms once a song has begun to sound, and back when it is paused or ends;
  // every drawing is that far between the current song's resting picture and `heard`, the last moment read
  // (held once paused). Only pause(), began() and the end of a snippet move it: seeking and a stall do not.
  // Under reduced motion there is no loop and the drawings stay on the resting picture.
  const trail = { side: new Float32Array(TRAIL_FRAMES * SCOPE_PTS), mid: new Float32Array(TRAIL_FRAMES * SCOPE_PTS), at: new Float64Array(TRAIL_FRAMES), head: 0, n: 0 };
  const pair = <T,>(v: T) => ({ L: v, R: v });
  const heard = { song: 0, t: 0, wave: new Float32Array(SCOPE_N), curve: new Float32Array(SPECTRUM.bands), corr: 1, level: pair(0), peak: pair(0), vu: pair(0), lamp: pair(false) };
  const shown: Signal = { live: 0, now: 0, song: 0, t: 0, restSong: 0, restT: 0, wave: new Float32Array(SCOPE_N), curve: new Float32Array(SPECTRUM.bands), side: RESTS[0].side, mid: RESTS[0].mid, trail, corr: 1, level: pair(0), peak: pair(0), vu: pair(0), lamp: pair(false) };
  let live = 0, raf = 0, last = 0;
  /** Fills `shown` `a` of the way (0..1) from the current song's resting picture to `heard`, and draws it. */
  const scopes = main.querySelector<HTMLElement>('.m-scopes')!;
  function mix(a: number, now: number) {
    const r = RESTS[cur], audio = audios[cur], to = (rest: number, there: number) => rest + (there - rest) * a;
    shown.live = a; shown.now = now;
    shown.song = heard.song; shown.t = heard.t; shown.restSong = cur; shown.restT = audio && !audio.ended ? audio.currentTime : 0;
    for (let k = 0; k < SCOPE_N; k++) shown.wave[k] = to(r.wave[k], heard.wave[k]);
    for (let k = 0; k < SPECTRUM.bands; k++) shown.curve[k] = to(r.curve[k], heard.curve[k]);
    shown.side = r.side; shown.mid = r.mid; shown.corr = to(r.corr, heard.corr);
    for (const ch of ['L', 'R'] as const) {
      shown.level[ch] = to(r.level[ch], heard.level[ch]);
      shown.peak[ch] = heard.peak[ch] * a; shown.vu[ch] = heard.vu[ch] * a; // at rest: no held peak, needles at the left stop
      shown.lamp[ch] = heard.lamp[ch] && a > 0.5;
    }
    drawAll(canvases, shown, WAVES, font);
  }
  /** The resting picture, drawn once; while the loop runs it draws every frame anyway. */
  function drawIdle() {
    if (!raf) mix(0, 0);
    scopes.classList.add('is-drawn'); // the first drawing: the canvases fade in (music.css, .is-drawn)
  }
  // Window size, a change of layout, and the face of the meters' canvas labels: the page is set up once its HTML
  // is parsed (ready.ts), which can be before GalleryLayout's preloaded Neue Montreal has arrived.
  const sized = new ResizeObserver(() => drawIdle());
  sized.observe(scopes);
  on(document.fonts, 'loadingdone', () => drawIdle());
  const rows = new ResizeObserver(band); // the rows change height with the panel and when the font arrives
  rows.observe(list);
  teardown.push(() => { sized.disconnect(); rows.disconnect(); });

  // ---------- playback: each snippet's <audio> through analysers, so the drawings read the live signal ----------
  const ctx = sharedAudioContext();
  const players: (Player | undefined)[] = [];
  // iOS Safari plays Web Audio as ambient sound, which the ring/silent switch mutes, so a preview would show as
  // playing and be silent. While one plays the page asks for media playback (Audio Session API, Safari 16.4+;
  // feature-detected), and gives it back on pause, so the UI sounds stay under the switch. Not yet checked on
  // an iPhone.
  const session = (type: 'playback' | 'auto') => {
    const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (s) s.type = type;
  };
  teardown.push(() => session('auto'));
  // The system took the output away (an interruption on a phone): show it as paused.
  const interrupted = () => { if (ctx && ctx.state !== 'running' && playing) pause(); };
  if (ctx) on(ctx, 'statechange', interrupted);
  function player(i: number): Player | undefined {
    if (players[i] || !ctx) return players[i];
    const audio = audios[i];
    // an element feeds one source node ever: one player per song, made when first played
    // `gain` (fade(), level()) comes before the analysers, so the drawings show what is heard
    const source = ctx.createMediaElementSource(audio), split = ctx.createChannelSplitter(2), gain = ctx.createGain();
    // `spec` is the spectrum's own analyser: its long window would make the scope's trace lag the sound.
    const mono = ctx.createAnalyser(), L = ctx.createAnalyser(), R = ctx.createAnalyser(), spec = ctx.createAnalyser();
    for (const a of [mono, L, R]) a.fftSize = 1024;
    spec.fftSize = SPECTRUM.fft; spec.smoothingTimeConstant = SPECTRUM.smoothing;
    source.connect(gain); gain.connect(ctx.destination); gain.connect(mono); gain.connect(spec); gain.connect(split); split.connect(L, 0); split.connect(R, 1);
    return (players[i] = { audio, source, gain, mono, spec, L, R, split });
  }
  // The page follows each element, not only its own button: the snippet's end, a pause from outside (media keys,
  // a headset, an interruption) and a failed file arrive as `pause` and `error`; a song started from outside as `play`.
  /** Song i's snippet could not be loaded: if it is the one shown, the player says so, in words and aloud. */
  function failed(i: number) {
    if (i !== cur) return;
    failNote.hidden = false;
    say.textContent = failNote.textContent;
  }
  audios.forEach((audio, i) => {
    for (const type of ['pause', 'error']) on(audio, type, () => { if (playing?.audio === audio && (audio.paused || audio.error)) pause(); });
    // a file asked for (preload is none, so only by a press) that did not arrive
    on(audio, 'error', () => failed(i));
    // only an element playing now: a quick change of song may have paused it before its `play` arrived
    on(audio, 'play', () => { if (!audio.paused && !audio.ended && !audio.error) began(i); });
    // progress and time come from the element, so they also run under reduced motion
    for (const type of ['timeupdate', 'durationchange']) on(audio, type, () => { if (audios[cur] === audio) tell(audio); });
  });
  /** The line and time for this element; for a song not played yet, the start, and the line cannot move. */
  function tell(audio: HTMLAudioElement | undefined) {
    const length = audio?.duration || 0, at = length && audio ? audio.currentTime : 0;
    seek.disabled = !length;
    seek.max = String(length || 1); seek.value = String(at);
    seek.style.setProperty('--p', String(length ? at / length : 0));
    seek.setAttribute('aria-valuetext', length ? `${clock(at)} of ${clock(length)}` : 'not started');
    time.textContent = length ? `${clock(at)} / ${clock(length)}` : '0:00';
  }
  /** A toggle button: the state is aria-pressed alone and the name stays "Play preview" (WAI-ARIA APG, Button:
   *  a toggle's label must not change with its state, or it is read as "Pause preview, pressed"). */
  function setPlaying(yes: boolean) {
    playButton.setAttribute('aria-pressed', String(yes));
  }
  /** The page shows no song playing. `away`: another song was chosen, and this one fades out and goes back to
   *  its start (fade()); otherwise (its button, its end, from outside) it stops at once and keeps its place. */
  function pause(away = false) {
    if (!playing) return;
    const { i, audio } = playing;
    playing = null;
    session('auto');
    if (away) fade(i); else audio.pause();
    setPlaying(false);
    tell(audios[cur]); // another song may be shown already (a scroll passing): the line shows that one
    drawIdle(); // only if the loop is not running (reduced motion); otherwise it takes the drawings back to rest
  }
  /** Song i's output glides to `v` (0..1), smoothed so a wheel's steps do not zipper. */
  function level(i: number, v: number) {
    const g = players[i]?.gain.gain;
    if (g && ctx) { g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(v, ctx.currentTime, 0.02); }
  }
  // Song i fading out, by its timer; start() takes a fading song back.
  const fading: (ReturnType<typeof setTimeout> | undefined)[] = [];
  function fade(i: number) {
    const audio = audios[i], g = players[i]?.gain.gain;
    const stop = () => { fading[i] = undefined; audio.pause(); audio.currentTime = 0; if (g && ctx) g.setValueAtTime(1, ctx.currentTime); };
    if (!g || !ctx || ctx.state !== 'running') return stop(); // no output to fade: silent already
    g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime); g.linearRampToValueAtTime(0, ctx.currentTime + FADE / 1000);
    clearTimeout(fading[i]);
    fading[i] = setTimeout(stop, FADE + 20);
  }
  /** Song i at full level, if it was fading out or turned down by a scroll. */
  function unfade(i: number) {
    clearTimeout(fading[i]); fading[i] = undefined;
    level(i, 1);
  }
  /** Plays song i: from where it was paused, or from the top if it had ended or another was playing. */
  function start(i: number) {
    if (playing?.i === i) return;
    const resume = !playing;
    pause();
    const audio = audios[i];
    unfade(i); // full level: it may be turned down by a scroll, or fading (played again within the fade, it goes on)
    // An element whose file failed to load (a dropped connection, the server restarting) refuses every later
    // play() until it is loaded again: without this the song stayed silent until the page was reloaded.
    if (audio.error) audio.load();
    failNote.hidden = true;
    player(i);
    session('playback'); // before the context resumes and the element plays: the category is set as audio starts
    ctx?.resume().catch(() => {}); // refused: play() is refused too, and its catch puts the button back
    if (!resume || audio.ended) audio.currentTime = 0;
    tell(audio);
    began(i); // now, not at the `play` event a moment later: a second press must find it playing
    const mine = playing;
    // a play() cut short by a quick change of song rejects late: it must not stop the song that replaced it
    audio.play().catch(() => { if (playing === mine) pause(); });
  }
  /** Song i has begun, by start() or from outside the page: the button, the titles and the drawings take it up. */
  function began(i: number) {
    const audio = audios[i];
    if (playing?.audio === audio) return;
    pause();
    player(i);
    session('playback'); // a song started from outside the page (start() has set it already)
    playing = { i, audio, from: audio.currentTime, sounding: false };
    setPlaying(true);
    listen(i);
    run();
    if (cur !== i) go(i);
  }
  on(still, 'change', () => {
    if (still.matches) { cancelAnimationFrame(raf); raf = 0; live = 0; drawIdle(); } else if (playing) run();
  });
  const buf = { time: new Float32Array(1024), l: new Float32Array(1024), r: new Float32Array(1024), db: new Float32Array(SPECTRUM.fft / 2) };
  let bands: Band[] | null = null, needle = { L: new VuChannel(), R: new VuChannel() }, hot = pair(0);
  /** Song i is about to be read: nothing of the last one is left in the needles, lamps or trail. */
  function listen(i: number) {
    bands ||= bandsFor(ctx?.sampleRate ?? 48000);
    needle = { L: new VuChannel(), R: new VuChannel() }; hot = pair(0);
    heard.song = i; heard.corr = 1; trail.n = 0;
    for (const ch of ['L', 'R'] as const) { heard.level[ch] = 0; heard.peak[ch] = 0; heard.vu[ch] = 0; heard.lamp[ch] = false; }
  }
  /** Reads this moment of the song playing into `heard` and the trail. `dt` in seconds, `now` in ms. */
  function read(p: Playing, dt: number, now: number) {
    const pl = players[p.i];
    if (!pl) return;
    const { time: t, l, r, db } = buf;
    pl.mono.getFloatTimeDomainData(t); pl.spec.getFloatFrequencyData(db); pl.L.getFloatTimeDomainData(l); pl.R.getFloatTimeDomainData(r);
    heard.t = p.audio.currentTime;
    // the trace starts at a rising zero crossing, so it holds still as an oscilloscope's does
    let from = 0;
    for (let k = 1; k < t.length - SCOPE_N; k++) if (t[k - 1] < 0 && t[k] >= 0) { from = k; break; }
    heard.wave.set(t.subarray(from, from + SCOPE_N));
    bands!.forEach((b, k) => { heard.curve[k] = bandHeight(db, b); });
    let ll = 0, rr = 0, lr = 0;
    for (let k = 0; k < l.length; k++) { ll += l[k] * l[k]; rr += r[k] * r[k]; lr += l[k] * r[k]; }
    heard.corr += ((ll && rr ? lr / Math.sqrt(ll * rr) : 1) - heard.corr) * 0.12;
    for (const [ch, sum, samples] of [['L', ll, l], ['R', rr, r]] as const) {
      heard.level[ch] += (levelOf(sum, l.length) - heard.level[ch]) * 0.3;
      heard.peak[ch] = Math.max(heard.level[ch], heard.peak[ch] - 0.004); // the held peak falls slowly
      needle[ch].advance(vuAverage(samples) * VU_CALIBRATION_GAIN, dt);
      heard.vu[ch] = needle[ch].needle;
      if (heard.vu[ch] > VU_LAMP_FROM) hot[ch] = now + VU_LAMP_MS;
      heard.lamp[ch] = now < hot[ch];
    }
    trail.head = (trail.head + 1) % TRAIL_FRAMES; trail.n = Math.min(trail.n + 1, TRAIL_FRAMES); trail.at[trail.head] = now;
    for (let k = 0, o = trail.head * SCOPE_PTS; k < SCOPE_PTS; k++) { const j = k * SCOPE_STEP; trail.side[o + k] = l[j] - r[j]; trail.mid[o + k] = l[j] + r[j]; }
  }
  /** The drawing loop: from a song's start until the drawings are back at rest after it. */
  function frame(now: number) {
    const dt = clamp(now - last, 0, 100); // 100: a hidden tab comes back with one long frame
    last = now;
    if (playing) read(playing, dt / 1000, now);
    // Towards live only once the snippet's time has moved since began(): a first play waits for the file, and
    // its silence read as live made every drawing dip before it rose. Once set it stays, so a stall does not
    // send the drawings back to rest.
    if (playing && playing.audio.currentTime !== playing.from) playing.sounding = true;
    live = clamp(live + (playing?.sounding ? dt : -dt) / WAKE, 0, 1);
    if (!playing && !live) { raf = 0; drawIdle(); return; }
    mix(live * live * (3 - 2 * live), now); // eased at both ends
    raf = requestAnimationFrame(frame);
  }
  function run() {
    if (raf || still.matches) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  show(0);
  land(); // a reloaded page may already be scrolled to another song's stop
  // Transitions only once the first song is laid out and painted (music.css, .is-ready).
  let ready = requestAnimationFrame(() => { ready = requestAnimationFrame(() => main.classList.add('is-ready')); });

  cleanup = () => {
    for (const audio of audios) audio.pause();
    playing = null;
    cancelAnimationFrame(raf); raf = 0;
    cancelAnimationFrame(ready);
    clearTimeout(resting);
    fading.forEach((t) => clearTimeout(t));
    for (const off of teardown) off();
    for (const p of players) if (p) { p.source.disconnect(); p.split.disconnect(); }
  };
}

let cleanup: (() => void) | null = null;
onPage(() => { cleanup?.(); cleanup = null; init(); });
document.addEventListener('astro:before-swap', () => { cleanup?.(); cleanup = null; });
