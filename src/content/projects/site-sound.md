---
title: "every sound on this site is computed, not played back"
barTitle: "site sound"
summary: "The clicks, notes and swells on this site are not audio files. Each one is calculated in the browser at the moment it plays, from a short recipe describing a small object being struck. This is how the model works, why I chose it over recordings, and what it took to make a few numbers sound like a ratchet."
image: /assets/images/projects/website/banner.webp
order: 16
unlisted: true
technologies:
  - Web Audio API
  - TypeScript
  - DSP
  - Sound Design
---

## what it is

The classic theme of this site has sound, off until you turn it on with the switch at the top of the page. Links click like a ratchet when the pointer lands on them. Changing page plays a short swell on that section's chord. On the home page, a ball rolls down a line as you scroll: it knocks against each checkpoint, and each ripple ring plucks a note as it is drawn.

None of that is an audio file. There are about forty-five distinct sounds, and the whole engine that makes them is 3.4 KB of compressed JavaScript. Everywhere but this page, it is downloaded only when sound is switched on. Each sound is calculated as raw samples at the moment it is needed, played once and thrown away.

The demos on this page use the same code as the site, so they play whether or not the switch is on.

## why not audio files

Recordings would have been the obvious way to do this, and they would have sounded more real on day one. I went the other way for four reasons.

**A file is the same every time.** A real ratchet never clicks twice the same way, and the ear notices when a sound repeats exactly: sweep the pointer across a row of links and ten identical clicks sound like a machine gun. A computed click can be slightly different on every hit, for free.

**The sounds have to follow what you do.** A ripple note's pitch depends on which field you are in and which ring was just drawn. A checkpoint knock is harder than a hover click. The music box on the [chord monitor](/projects/live-chord-monitor) card plays whichever keys its drawing presses. With files, each of those is another file, or one file bent into shapes it was not recorded for. With a model, pitch and hardness are inputs.

**Tuning is editing a number.** Every setting lives in one data file: how hard the hover click is, the chord under each field, the level of each swell. I set all of it by ear on a tuning panel, and retuning a sound took seconds, not a round trip through an audio editor.

**It can be tested.** A sound that is an array of numbers can be measured. More on that below.

The cost is that a synthesised click does not sound real by default. Getting four that did took about fifty attempts.

## a strike on a small object

Every mechanical sound here uses one model, a simple form of <span class="gloss-term" data-gloss="Building a sound from the handful of frequencies an object naturally rings at, each with its own loudness and die-away time, instead of from a recording or from general-purpose oscillators.">modal synthesis</span>. When you tap a small solid object, two things happen. There is a contact: for a fraction of a millisecond, something pushes on it. Then the object rings at a few frequencies of its own, each dying away at its own rate.

A recipe is exactly that, written down. The hover click is a ratchet detent, and a ratchet is two events: the pawl lifts off one tooth with a faint tick, then seven milliseconds later snaps onto the next. The snap rings at 2150, 3480 and 5600 Hz for a few milliseconds each, the housing answers with a short knock at 430 Hz, and a puff of filtered noise stands in for the rub of metal on metal. The whole sound is about 21 milliseconds, a thousand samples. Those are the frequencies as designed; the site plays the click as a slightly smaller object, so the demo below shows them about a sixth lower, and a little different on every hit.

Two details do most of the work.

The contact is a smooth push, not an instant jump. That keeps the start free of pops, and it gives a piece of real physics for nothing: a shorter push has more high frequencies in it, so it sets off more of the high resonances. A hard hit is a short contact. So when a sound is asked for at a higher intensity, the engine shortens the contact, and the hit comes out brighter as well as louder, the way a real one does.

And no two hits are the same. On each one the pitch drifts by up to about one percent, each resonance gets a slightly different share and die-away, and the gap between the ratchet's two events wanders by a millisecond. A real object behaves like this because the strike never lands in quite the same place.

Below is the model taken apart. Each row is one ingredient of the sound on its own: a resonance, which is nothing more than a sine wave dying away, or a puff of noise. The bottom trace is all of them added together, which is the sound you hear, with the hit before it drawn faintly behind. Pick a sound and press strike a few times to see that no two hits match. Switch a row off to hear the same hit without it: the detent without its lowest row, the body, is a thin tick, and the body alone is a dull knock. Then move "how hard" from one end to the other and watch the high rows: they grow a little against the low ones, which is the extra brightness of a harder hit.

<div id="snd-strike"></div>

The four sounds in that picker are the ones I kept. The detent is the hover click. The notch, a heavier step of a weighted dial, is the ball meeting a checkpoint. The rocker, a chunky switch with two contacts, is a project card lighting up. The tine is one tooth of a music box comb: it has to play in tune, so it alone gets no pitch drift.

## the fold

The sound for going to another section started as a simple idea: play the section's chord backwards. Strike five notes one after another, flip the result, and each note swells in from nothing and they close down to one, landing on the chord's root. I called it the fold.

It sounded right and felt wrong. A reversed sound starts from silence, and this one plays on a press. A click that is answered by nothing for a moment feels late, even when the timing is exact. A version with no reverse at all, struck notes running downward, fixed the lateness and lost the character.

The fix was to keep the reverse and add two things. Each note now rings for twice the time it has, so the swell is already well up when it begins. And a short, soft pluck of the landing note is laid over the very start, so the press is heard at once and the swell then runs into the note it announced.

Switch between the three stages below to hear and see each one. The number is how loud the first five milliseconds are, as a share of the sound's own peak: that is the part of the sound your press is waiting for.

<div id="snd-fold"></div>

Opening a project plays the same notes the other way round, struck low to high and left to ring. That one needed no fix: a struck sound is at its loudest at the start.

## the notes are chosen

A model that can play any pitch needs someone to decide which pitches. Everything on the site is in C major, and the key was set by one drawing: the chord monitor's card presses a C major seventh on its little keyboard, so whatever plays under it has to suit that.

The home page has five fields of colour, and each has a chord. Their lowest notes climb a step at a time, C, D, E, F, and then rise to the C above, so each field sounds higher than the last and the page ends where it began. As a field opens, fourteen ripple rings are drawn, and each plucks the next note up from that field's chord. Five notes to the octave is what lets fourteen of them rise without ending harshly high: the top one is about 2350 Hz.

Pick a field below to hear its fourteen notes, then press any single mark, or step through with the two buttons, to pluck one alone. The other fields' runs stay on the ladder so you can see each one starting higher than the one before.

<div id="snd-ripple"></div>

The section swells follow the same rule. Home, projects, music and about each fold onto their own chord, and all four are in C major. My first version moved one shape up a step for each section, which put projects in D major, audibly out of key with the home page it had just left.

## the room, and what sits under it

The ripple notes play in a reverb, and the reverb is computed too. A <span class="gloss-term" data-gloss="A reverb that works by smearing every sound with a recording of a room's echo, called an impulse response. Here the 'recording' is generated instead.">convolution reverb</span> needs the sound of a room: normally a recording of a clap in a real space. Mine is 2.4 seconds of random noise that dies away and loses its top end as it goes, as sound does in a room. Left and right get different noise, which is what makes the tail sound wide.

Under each open field there is also a very quiet held chord. That one is not rendered ahead of time: it is a handful of sine tones running live, each with a twin a fraction of a hertz away so the pair slowly beats, and each swelling and sinking at its own rate. No two rates match, so it never audibly repeats. Its level follows the scroll, so a field's chord arrives with its disc and gives way as the next one opens over it.

## keeping it quiet

Most of the tuning was turning things down and taking things out. The first full version had a click for every bit of scroll, a swell before each checkpoint, a sound for every finished drawing and a tone on every link. It was far too much. What survived is sound only when something happens.

Speed needed its own rule. Sweep the pointer fast across a row of links and the clicks pile up. So when hits come less than 90 milliseconds apart, each is turned down by the square root of the gap: twice as many clicks, each with half the energy, and the loudness stays steady however fast you go. Hits closer than 14 milliseconds are dropped, because at that rate the ear hears a buzz and not clicks.

## sound as numbers

The rendering code has no browser in it. It takes a recipe and returns an array of samples, so ordinary unit tests can measure what would otherwise need a pair of ears:

- every sound starts and ends at exactly zero, so it cannot pop, and never clips
- the same seed gives the same hit and a new seed gives a different one
- the music box is in tune on every hit
- the fold is already audible within five milliseconds and is still loudest at its end
- ripple notes only ever rise, and stay under 2400 Hz
- every chord on the site is in C major

None of that says whether a sound is good. That part was done by ear. But it means the next change cannot quietly break what the ear already approved.

## what it costs

On my laptop, rendering a hover click takes about a twentieth of a millisecond, and the longest sound, a music box note, about a third of one. The one expensive thing is the reverb's room, at about three milliseconds, so it is made once in a quiet moment and kept. For that, and 3.4 KB, the site gets sounds that follow the pointer, the scroll and the key, and never play the same way twice.
