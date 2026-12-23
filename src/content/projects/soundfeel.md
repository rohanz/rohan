---
title: "interface sounds, computed in the browser"
barTitle: "soundfeel"
summary: "soundfeel is a small open-source library of interface sounds for the web: clicks, switches, chimes and swells, each calculated in the browser at the moment it plays, from a model of a small object being struck. No audio files. This is how a sound is made, what is in the library, and how it grew out of this site's own sounds."
image: /assets/images/projects/website/banner.webp
order: 11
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

soundfeel is a TypeScript library for adding organic (and controllable!) UI sound to a website, product or video: a soft click as the pointer lands on a link, a tick as a slider moves a step, a tap as a tab is chosen.

It comes with 163 sounds. Eighty of those are struck objects, and each comes in ten materials, so there are 883 distinct sounds to choose from. It is MIT licensed and the source is on [GitHub](https://github.com/rohanz/soundfeel). It is on npm:

<div class="copy-lines">
  <div class="copy-line"><pre><code>npm install soundfeel</code></pre><button type="button" class="copy-line-btn" aria-label="Copy command"></button></div>
</div>

Setting it up on a page is one call and one button:

```html
<button type="button" data-sound-toggle>sound</button>
```

```js
import { init } from 'soundfeel';
init({ key: 'C major', enabled: false });
```

That button becomes the visitor's on/off switch, and their choice is remembered. Nothing plays before the visitor's first press, because browsers allow nothing sooner.

From there, each sound is placed on purpose, as an attribute on an element or a call in your code:

```html
<a href="/work" data-sound-hover>work</a>
<button data-sound-press="tap">oak</button>
```

```js
import { play } from 'soundfeel';
play('success');
```

## where it came from

soundfeel started as this site's sounds. The classic theme has a sound switch at the top of the page. With it on, links click as the pointer lands on them, changing section plays a short swell, and the home page plucks notes as you scroll. I wrote a small engine for that. Once it worked, I took the model out, gave it a general set of sounds and a small API, and made it a library.

The site now runs on the library itself, installed from npm. What it keeps for itself is the choosing: which elements sound, which chord each section swells onto, and a few rules of restraint, such as no hover sound while the page is scrolling.

The two demos on this page are the exception. They take a sound apart, one resonance at a time and the fold stage by stage, and the library doesn't hand out those parts, so the demos run a small copy of the same arithmetic. A test renders both side by side: the detent, notch and rocker come out the same sample for sample, and the tine and the fold differ by less than a cent of pitch. The demos play whether or not the site's sound switch is on.

## why compute a click

The unusual thing about soundfeel is that its audio is generated in real time rather than played back from recordings. Recordings would have been the obvious way to do this, but I went the other way for five main reasons.

**A file is the same every time.** A real ratchet never clicks twice the same way, and the ear notices when a sound repeats exactly. Paying attention to little details like this, where a repeated sound varies naturally, adds a subtle human, analogue feel to a site.

**One sound comes in many versions.** Each sound takes a few numbers: how hard it is hit, its pitch, its material. So a click can be softer for a hover than for a press, and a harder one is brighter as well as louder, the way a real object behaves. A chime can be in the same key as everything else on the page. That lets you define all sorts of really specific interactions and events, and make a website feel exactly the way you want it to.

**It is small.** Saved as MP3 files, the 883 built-in sounds would come to 2.3 MB. The code that computes all of them is 41 KB, about 58 times smaller.

**Tuning is editing a number.** Every sound is a short recipe of frequencies and times, so changing one takes a few seconds and no audio editor. I started out designing the first few sounds by hand in Ableton. soundfeel exists so you never have to.

**It can be tested.** A sound that is an array of numbers can be measured, so a test can fail when one changes.

## a strike on a small object

Every mechanical sound in soundfeel uses one model, a simple form of <span class="gloss-term" data-gloss="Building a sound from the handful of frequencies an object naturally rings at, each with its own loudness and die-away time, instead of from a recording or from general-purpose oscillators.">modal synthesis</span>. When you tap a small solid object, two things happen. There is a contact: for a fraction of a millisecond, something pushes on it. Then the object rings at a few frequencies of its own, each dying away at its own rate.

Each sound's recipe lists those two things: the contacts, and the frequencies each one sets ringing. The detent, the library's hover sound, is a ratchet, and a ratchet is two events: the pawl lifts off one tooth with a faint tick, then seven milliseconds later snaps onto the next. The snap rings at 2150, 3480 and 5600 Hz for a few milliseconds each, the housing answers with a short knock at 430 Hz, and a puff of filtered noise stands in for the rub of metal on metal. All of it is over in about twenty milliseconds. Those are the frequencies as written; the detent's default size setting is 0.84, so it plays them about a sixth lower.

Two details matter there.

The contact is a smooth push rather than an instant jump. That keeps the start free of pops, and it brings a piece of real physics with it: a shorter push has more high frequencies in it, so it sets off more of the high resonances. A hard hit is a short contact. So when a sound is asked for at a higher intensity, the model shortens the contact, and the hit comes out brighter as well as louder.

And no two hits are the same. On each one the whole sound drifts in pitch by up to 1.2%, each resonance by up to a further 0.8%, each resonance's level and die-away time shift by up to 12% and 8%, the contact's length by up to 12%, and the overall level by up to 10%. In the detent, the gap between the lift and the snap wanders by up to 1.2 milliseconds. A real object behaves like this because the strike never lands in quite the same place. The tine is the exception: it plays notes, so it gets no pitch drift and stays in tune.

Below is the model taken apart, for you to play with. Each row is one ingredient of a hit on its own: either a resonance, which is a sine wave dying away, or a puff of noise. The bottom trace is all of them added together, which is what you hear, with the previous hit drawn faintly behind it. Each sound starts at soundfeel's default settings for it. Pick a sound and press strike a few times to see that no two hits match. Switch a row off to hear the same hit without it: the detent without its lowest row, the body, is a thin tick. Then move "how hard" from one end to the other and watch the high rows grow against the low ones.

<div id="snd-strike"></div>

The detent is the hover sound. The notch is a heavier step of a weighted dial, for a step that lands. The rocker is a chunky switch with two contacts, for turning something on or off. The tine is one tooth of a music box comb, for notes.

## materials

One setting changes what every mechanical sound is made of: `init({ material: 'wood' })`. There are ten: plastic, wood, metal, glass, rubber, ceramic, paper, stone, brass and terracotta. Plastic is the sounds as designed, and the default.

A material models how a different material responds to being struck, rather than filtering the output: how long the resonances ring, how much faster the high ones die than the low ones, how far apart they are spaced, how long the contact lasts, and how much rub there is in it. Each contact's lowest resonance keeps its pitch, so a tuned sound stays in tune in any material. Each material is then trimmed to about plastic's loudness, measured with A-weighting rather than by peak, since a long ring at the same peak sounds louder.

Measured over the mechanical sounds, for the first four: a plastic hit rings for 64 milliseconds on average before it falls 60 dB, with its spectral centroid at about 2.5 kHz. Wood rings for 48 milliseconds and is duller, at 2.0 kHz. Metal rings for 125 milliseconds at 2.7 kHz, and glass for 113 milliseconds at 3.0 kHz. The demo above has no material switch, because its copy of the model has only plastic; the library's own demo page, in its repository, plays every sound in every material.

## one key

The tuned sounds, the chimes, swells and cues, never take a raw pitch. A page sets one key, such as `init({ key: 'C major' })`, and a sound asks for a <span class="gloss-term" data-gloss="A note's position in a scale: in C major, degree 1 is C, 2 is D, 3 is E, and 8 is the C an octave up.">scale degree</span>: `play('tinkle', { note: 5 })` is the fifth note of the key. A degree cannot be out of key, so everything on a page stays in tune with everything else. Keys can be major, minor or a scale of your own.

I decided most of that when designing this website. Each section plays a swell on its own chord, and my first version moved one chord shape up a whole tone for each section. That put projects in D major, audibly out of key with the home page it had just left. In soundfeel a section's swell is `play('fold', { note: 4 })`, the chord built on degree 4 of the page's key, and it cannot make that mistake.

That swell is the fold: a chord's five notes struck one after another, then played backwards, so each note swells in from nothing and they close down onto the root. A reversed sound starts from silence, so on a press the fold is paired with a struck sound: `play('tap'); play('fold', { note: 4 })`. On this site the tap plays as the button goes down, and the fold follows as the page changes. A project card does the same with the bloom.

Switch between the three stages below to hear and see each one. "reversed" is soundfeel's fold, the one this site plays, without its tap. "with the pluck" is an earlier version that laid a soft pluck of the root over the start, before the tap took over that job. The chord is degree 1 of C major, the chord this site's home page folds onto. The number is how loud the first five milliseconds are, as a share of the sound's own peak: the part a press is waiting for, and the part the tap now fills.

<div id="snd-fold"></div>

## what is in it

The 23 everyday sounds, the core, are in four families. Fourteen are mechanical: the four above, plus a click for a button, a tap for tabs and chips, a knock, a toggle for a switch or checkbox, a tick for a slider with few steps, a copy, a pickup for starting a drag, and three soft swishes for dismissing, sending and discarding. Two are chimes, a tinkle and a bell. Four are swells: the fold, the bloom (the same chord struck low to high, for opening something), and a lift and settle that slide up or down an octave. Three are cues built from the others: success, error and notify. There is also a soft held chord, `pad()`, for an ambient bed under one section.

Each takes the same few options: `level`, a size (`pitch`, or `note` for a tuned sound), and its character (`ring`, `tone`, `seconds`, `intensity`). The docs list which of those audibly change each sound, and that list comes from measurement.

Your own mechanical sound uses the same recipe format as the built-in ones:

```js
import { define, play } from 'soundfeel';
define('cabinet', {
  about: 'a cabinet door catch',
  level: 0.4,
  parts: [{
    at: 0, contactMs: 0.3, g: 1,
    modes: [{ f: 1800, ms: 10, g: 1 }, { f: 300, ms: 20, g: 0.5 }]
  }],
});
play('cabinet');
```

To start from a built-in sound instead, `recipeOf('knock')` returns its recipe to copy and change.

The other 140 are for moments the core doesn't cover, such as a coin, a marimba or a game cue. They come in 17 families, from objects and instruments to timers and toys, and go through the same `play()` and the same options.

## where the sounds go

Choosing which elements make a sound is left to whoever sets soundfeel up, and it is built for that to be a coding agent. The package ships a skill file that tells an agent how to read a site, pick the few moments that deserve a sound, and wire each one with an attribute or a `play()` call.

Most of that file is about restraint. Typing, focus and scrolling stay silent, one action makes one sound, and most of a page makes none at all.

Around those choices, the library handles the browser's rules. It waits for the visitor's first press, goes quiet while the tab is in the background, and runs every sound through a limiter so many landing at once cannot clip. Fast repeats of one sound are turned down: under 90 milliseconds apart each hit is turned down by the square root of the gap, so the loudness stays steady however fast you sweep, and hits under 14 milliseconds apart are dropped, because at that rate the ear hears a buzz.

For a site with nobody to do the choosing there is an optional import, `soundfeel/auto`, that gives ordinary buttons, navigation links and controls a sound by their type.

## what it costs

Everything, all 163 sounds and ten materials, is 41 KB minified and gzipped, with no dependencies. A site that only wants the core can import `soundfeel/core`, at 14 KB.

This site uses the core and one more family, for the sound of a download: about 16 KB together. A browser fetches them only when sound is likely to be wanted: as a visitor reaches for the sound switch or the home page's opening cue, or if they left sound on last time.

## sound as numbers

The rendering code has no browser in it. It takes a recipe and returns an array of samples, so ordinary unit tests can measure what would otherwise need a pair of ears:

- every sound is fingerprinted at its defaults, and the core's mechanical sounds in every material, so a change that alters one fails a test
- no sound can go above full scale, whatever settings it is given
- every sound starts close to zero and ends at exactly zero, so it cannot pop
- tuned sounds that hold a steady pitch stay within 5 cents of the note asked for, across six sample rates and three keys

The browser side, the attributes, the switch and the optional automatic mode, is tested in Chromium, Firefox and WebKit.

Whether a sound is good was judged by ear: every sound and material in the library was approved by listening before it was fingerprinted. The tests make sure a later change cannot alter a sound that was already approved.
