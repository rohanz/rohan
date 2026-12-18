---
title: "interface sounds, computed in the browser"
barTitle: "soundfeel"
summary: "soundfeel is a small open-source library of interface sounds for the web: clicks, switches, chimes and swells, each calculated in the browser at the moment it plays, from a model of a small object being struck. No audio files. This is how a sound is made, what is in the library, what it costs, and how it grew out of this site's own sounds."
image: /assets/images/projects/website/banner.webp
order: 16
unlisted: true
technologies:
  - TypeScript
  - Web Audio API
  - DSP
  - Sound Design
links:
  - "source on github | https://github.com/rohanz/soundfeel"
  - "package on npm | https://www.npmjs.com/package/soundfeel"
---

## what it is

soundfeel is a TypeScript library for adding a small amount of sound to a website: a click as the pointer lands on a link, a switch that sounds like a switch, a short chord when you change section. None of it is an audio file. Every sound is calculated as raw samples at the moment it is needed, played once and thrown away.

The core is 23 sounds in 16 KB of minified, gzipped JavaScript, with no dependencies. An optional catalogue brings the built-in total to 163. It is MIT licensed and the source is on [GitHub](https://github.com/rohanz/soundfeel). It is on npm:

```sh
npm install soundfeel
```

Setting it up on a page is one call and one button:

```html
<button type="button" data-sound-toggle>sound</button>
```

```js
import { init } from 'soundfeel';
init({ key: 'C major', enabled: false });
```

That button becomes the visitor's on/off switch, and their choice is remembered. Nothing plays before the visitor's first press, because browsers allow nothing sooner. From there the library decides what each ordinary element should sound like from what it is, which I'll come back to.

## where it came from

soundfeel started as this site's sounds. The classic theme has a sound switch at the top of the page. With it on, links click as the pointer lands on them, changing section plays a short swell, and the home page plucks notes as you scroll. I wrote a small engine for that. Once it worked, I took the model out, gave it a general set of sounds and a small API, and made it a library.

The site now runs on the library itself, soundfeel 0.3.0 from npm. What it keeps for itself is the choosing: which elements sound, which chord each section swells onto, and a few rules of restraint, such as no hover sound while the page is scrolling.

The two demos on this page are the exception. They take a sound apart, one resonance at a time and the fold stage by stage, and the library doesn't hand out those parts, so the demos run a small copy of the same arithmetic. A test renders both side by side: the detent, notch and rocker come out the same sample for sample, and the tine and the fold differ by less than a cent of pitch. The demos play whether or not the site's sound switch is on.

## why compute a click

Recordings would have been the obvious way to do this. I went the other way for four reasons.

**A file is the same every time.** A real ratchet never clicks twice the same way, and the ear notices when a sound repeats exactly. Sweep the pointer across a row of links and ten identical clicks sound like a machine gun. A computed click can be slightly different on every hit, for free.

**Sounds can follow what you do.** A harder hit should be brighter as well as louder. A chime should be in the same key as everything else on the page. With files, each of those is another file. With a model, hardness and pitch are inputs.

**Tuning is editing a number.** Every sound is a short recipe of frequencies and times, so changing one is a matter of seconds, not a trip through an audio editor.

**It can be tested.** A sound that is an array of numbers can be measured, and a test can fail when it changes.

The cost is that every sound has to be found by ear. The first four, the detent, notch, rocker and tine, were chosen from about fifty candidates.

## a strike on a small object

Every mechanical sound in soundfeel uses one model, a simple form of <span class="gloss-term" data-gloss="Building a sound from the handful of frequencies an object naturally rings at, each with its own loudness and die-away time, instead of from a recording or from general-purpose oscillators.">modal synthesis</span>. When you tap a small solid object, two things happen. There is a contact: for a fraction of a millisecond, something pushes on it. Then the object rings at a few frequencies of its own, each dying away at its own rate.

A recipe is exactly that, written down. The detent, the library's hover sound, is a ratchet, and a ratchet is two events: the pawl lifts off one tooth with a faint tick, then seven milliseconds later snaps onto the next. The snap rings at 2150, 3480 and 5600 Hz for a few milliseconds each, the housing answers with a short knock at 430 Hz, and a puff of filtered noise stands in for the rub of metal on metal. All of it is over in about twenty milliseconds. Those are the frequencies as written; the detent's default size setting is 0.84, so it plays them about a sixth lower.

Two details do most of the work.

The contact is a smooth push, not an instant jump. That keeps the start free of pops, and it gives a piece of real physics for nothing: a shorter push has more high frequencies in it, so it sets off more of the high resonances. A hard hit is a short contact. So when a sound is asked for at a higher intensity, the model shortens the contact, and the hit comes out brighter as well as louder.

And no two hits are the same. On each one the whole sound drifts in pitch by up to 1.2%, each resonance by up to a further 0.8%, each resonance's level and die-away time shift by up to 12% and 8%, the contact's length by up to 12%, and the overall level by up to 10%. In the detent, the gap between the lift and the snap wanders by up to 1.2 milliseconds. A real object behaves like this because the strike never lands in quite the same place. The tine is the exception: it plays notes, so it gets no pitch drift and stays in tune.

Below is the model taken apart, running in that copy. Each row is one ingredient of a hit on its own: a resonance, which is nothing more than a sine wave dying away, or a puff of noise. The bottom trace is all of them added together, which is what you hear, with the previous hit drawn faintly behind it. Each sound starts at soundfeel's default settings for it. Pick a sound and press strike a few times to see that no two hits match. Switch a row off to hear the same hit without it: the detent without its lowest row, the body, is a thin tick. Then move "how hard" from one end to the other and watch the high rows grow against the low ones.

<div id="snd-strike"></div>

The detent is the hover sound. The notch is a heavier step of a weighted dial, for a step that lands. The rocker is a chunky switch with two contacts, for turning something on or off. The tine is one tooth of a music box comb, for notes.

## materials

One setting changes what every mechanical sound is made of: `init({ material: 'wood' })`. The core has plastic, wood, metal and glass. Plastic is the sounds as designed, and the default.

A material doesn't filter the output. It rewrites the recipe, the way the same part would differ if it were made of something else: how long the resonances ring, how much faster the high ones die than the low ones, how far apart they are spaced, how long the contact lasts, and how much rub there is in it. Each contact's lowest resonance keeps its pitch, so a tuned sound stays in tune in any material. Each material is then trimmed to about plastic's loudness, measured with A-weighting rather than by peak, since a long ring at the same peak sounds louder.

Measured over the mechanical sounds, a plastic hit rings for 64 milliseconds on average before it falls 60 dB, with its spectral centroid at about 2.5 kHz. Wood rings for 48 milliseconds and is duller, at 2.0 kHz. Metal rings for 125 milliseconds at 2.7 kHz, and glass for 113 milliseconds at 3.0 kHz. The demo above has no material switch, because its copy of the model has only plastic; the library's own demo page, in its repository, plays every sound in every material.

## one key

The tuned sounds, the chimes, swells and cues, never take a raw pitch. A page sets one key, such as `init({ key: 'C major' })`, and a sound asks for a <span class="gloss-term" data-gloss="A note's position in a scale: in C major, degree 1 is C, 2 is D, 3 is E, and 8 is the C an octave up.">scale degree</span>: `play('tinkle', { note: 5 })` is the fifth note of the key. A degree cannot be out of key, so everything on a page stays in tune with everything else. Keys can be major, minor or a scale of your own.

That rule came from a mistake on this site. Each section plays a swell on its own chord, and my first version moved one chord shape up a step for each section. That put projects in D major, audibly out of key with the home page it had just left. In soundfeel a section's swell is `play('fold', { note: 4 })`, the chord built on degree 4 of the page's key, and it cannot make that mistake.

The fold itself took four tries. It started as a simple idea: strike the chord's five notes one after another, then play the result backwards, so each note swells in from nothing and they close down onto the root. It sounded right and felt wrong. A reversed sound starts from silence, and this one plays on a press, so the press was answered by nothing for a moment and felt late. A version with no reverse at all, struck notes running downward, fixed the lateness and lost the character.

The third version kept the reverse and added two things. Each note rings for twice the time it has, so the swell is already well up when it begins, and a short, soft pluck of the root is laid over the very start, so the press is heard at once. That is the fold this site played until it moved onto soundfeel, and the one soundfeel played until version 0.3.0.

The fourth took the pluck out again. When I moved this site onto soundfeel, I preferred a separate struck sound on the press, a tap, with the swell coming in clean behind it. So since 0.3.0 the fold is the reversed chord alone. It starts quiet, and on a press it is played with a struck sound: `play('tap'); play('fold', { note: 4 })`. Automatic mode adds a click itself wherever a press is answered only by a fold.

This site splits that press in two. The tap plays as the button goes down, so even a press that is held is answered at once, and the fold follows when the page change starts, as the button comes up. A project card does the same with the bloom.

Switch between the three stages below to hear and see each one. "reversed" is soundfeel's fold as it is now, the one this site plays, without the tap that goes with it; "with the pluck" is the third version. The chord is degree 1 of C major, the chord this site's home page folds onto. The number is how loud the first five milliseconds are, as a share of the sound's own peak: that is the part a press is waiting for, and the part the struck sound now fills.

<div id="snd-fold"></div>

## what is in it

The 23 core sounds are in four families. Fourteen are mechanical: the four above, plus a click for a button, a tap for tabs and chips, a knock, a toggle for a switch or checkbox, a tick for a slider with few steps, a copy, a pickup for starting a drag, and three soft swishes for dismissing, sending and discarding. Two are chimes, a tinkle and a bell. Four are swells: the fold, the bloom (the same chord struck low to high, for opening something), and a lift and settle that slide up or down an octave. Three are cues built from the others: success, error and notify. There is also a soft held chord, `pad()`, for an ambient bed under one section.

Each takes the same few options: `level`, a size (`pitch`, or `note` for a tuned sound), and its character (`ring`, `tone`, `seconds`, `intensity`). Sound by sound, which of those audibly change it is measured, not assumed, and listed in the docs.

Your own mechanical sound uses the same recipe format as the built-in ones:

```js
import { define, play } from 'soundfeel';
define('cabinet', {
  about: 'a cabinet door catch',
  level: 0.4,
  parts: [{ at: 0, contactMs: 0.3, g: 1, modes: [{ f: 1800, ms: 10, g: 1 }, { f: 300, ms: 20, g: 0.5 }] }],
});
play('cabinet');
```

To start from a built-in sound instead, `recipeOf('knock')` returns its recipe to copy and change.

The extended catalogue is a separate import, `soundfeel/more`, for a site that wants a sound the core doesn't have, such as a coin, a marimba or a game cue. It adds 140 sounds in 17 families, from objects and instruments to timers and toys, and six more materials: rubber, ceramic, paper, stone, brass and terracotta. It goes through the same `play()` and the same options, and it never changes a core sound.

## automatic mode

The `init()` call at the top is the whole setup because of automatic mode, which is on by default. It reads each element's type, role and <span class="gloss-term" data-gloss="Attributes such as aria-pressed and aria-expanded that tell assistive technology what a control is and what state it is in.">ARIA</span> state, never its class names, and gives it a sound to match:

- links in navigation, and links in headings such as card titles, click on hover; links in running text, footers and lists stay silent
- buttons click when pressed, unless the press has its own sound: a toggle button, switch or checkbox plays the toggle, quieter and lower when it turns off, and disclosures and dialogs open and close with a swell; a press that closes a dialog also clicks, because the fold starts quiet
- radios, selects and tabs tap, a slider with a few steps ticks, and a form refused by validation plays the error

It is sparse on purpose. Nothing sounds for typing, focus, scrolling or disabled controls, and one action makes one sound, except that a fold on a press always comes with a struck sound. `data-sound-off` silences an element and everything inside it, and attributes such as `data-sound-press="knock"` override the choice for one element.

Around that, the library handles the browser's rules. It waits for the visitor's first press, goes quiet while the tab is in the background, and runs every sound through a limiter so many landing at once cannot clip. Fast repeats of one sound are turned down: under 90 milliseconds apart each hit is turned down by the square root of the gap, so the loudness stays steady however fast you sweep, and hits under 14 milliseconds apart are dropped, because at that rate the ear hears a buzz.

## what it costs

The core is 16 KB minified and gzipped, for all 23 sounds, the key and materials, automatic mode and the browser handling. The whole catalogue adds about 27 KB, and only for a site that imports it. There are no runtime dependencies and nothing to download besides the code itself.

This site uses the core and one family from the catalogue, for the sound of a download: about 18 KB gzipped, which a browser only fetches once its visitor reaches for the sound switch.

## sound as numbers

The rendering code has no browser in it. It takes a recipe and returns an array of samples, so ordinary unit tests can measure what would otherwise need a pair of ears:

- every approved sound, core and catalogue, is fingerprinted at its defaults, and the core's mechanical sounds in every material, so a change that alters one fails a test
- no sound can go above full scale, whatever settings it is given
- every sound starts close to zero and ends at exactly zero, so it cannot pop
- tuned sounds that hold a steady pitch stay within 5 cents of the note asked for, across six sample rates and three keys

The browser side, automatic mode and the switch, is tested in Chromium, Firefox and WebKit.

None of that says whether a sound is good. That part was done by ear: every sound and material in the library was approved by listening before it was fingerprinted. What the tests do is make sure the next change cannot quietly break what the ear already approved.
