---
title: "a multiband saturator: splitting a mix and saturating it in parallel"
barTitle: "mpst"
summary: "A four-band parallel saturation plugin in C++/JUCE, built on BQST's Cream, Grit and Bloom: phase-aligned crossovers, per-band mix and mid/side focus, calibrated level correction and a GPU-drawn analyser."
image: /assets/images/projects/mpst/graph.webp
order: 10
technologies:
  - C++
  - JUCE
  - DSP
  - Metal
  - Product Design
links:
  - "download mpst for macOS | /downloads/mpst/MPST-0.2.2-macOS-universal.pkg"
  - "user manual (pdf) | /downloads/mpst/MPST-0.2.2-Manual.pdf"
  - "buy me a coffee | https://ko-fi.com/rohanjk"
---

## what is it?

<img src="assets/images/projects/mpst/window.webp" alt="MPST window with music playing" class="bqst-article-image">

MPST is the follow-up to <a href="/projects/bqst">BQST</a>. BQST has three saturation algorithms, Cream, Grit and Bloom, and it runs them across the whole signal at once. MPST takes those same three algorithms and applies them per frequency band, so each part of the spectrum gets its own amount, its own character and its own place in the stereo field.

The name is short for **multiband parallel saturation**, and both halves of that name are design decisions. *Multiband* means the signal is split into two, three or four frequency bands, each saturated separately. *Parallel* means every band keeps its clean signal and the saturation is added on top of it, with each band's mix as the main "how much" control. Though that's hardly a unique feature, MPST's goal is to offer a new workflow, where drive is set once and mix per band becomes the knob to dial in. This allows for subtle, tasteful nonlinear harmonics at varying degrees along the frequency spectrum.

The top of the window is a live <span class="gloss-term" data-gloss="A display of how much energy the audio has at each frequency, from 20 Hz on the left to 20 kHz on the right.">spectrum</span> graph: the grey shape is the output, and each coloured shape is what that band is adding. The dark vertical lines are the crossovers, which you drag left and right to move the split, and the coloured line across each band is its mix, which you drag up and down. Below the graph is a panel with a column per band and a master column, and it holds every control on its own.

Each band has a large **mix** knob (how much of that band's saturation is added), a choice of **cream**, **grit** or **bloom**, a **drive** offset around the global drive, an **out** level, a **focus** slider that sends the saturation to the middle of the stereo image, the sides or both, and an on switch and a solo. Cream is smooth and dense; Grit is firmer, with more bite; Bloom is a soft, rounded warmth that turns thick and heavy when driven hard. The algorithms are covered in the <a href="/projects/bqst">BQST article</a>, so I won't repeat them here.

The master column has global drive, input and output trims, the band-count switch, **amount**, which fades the whole effect, and a delta button that plays only the difference from the dry signal.

## why i built it

BQST saturates the whole signal at once, which did work for a lot of sources - but not all of them. I wanted a multiband version, for the really light touch that mastering sometimes requires, with a completely different way of working (by using the mix knob as the primary tool).

### mix, not drive?

It's only really a choice about which control gets the big knob, but it changes how you work. You set the drive high, for an effect that would be far too much on its own, and then blend a little of it in under the clean signal, band by band. The saturation can be bold because you only ever hear a small share of it. Used like that, it adds life to a master, a bus or a single track, without you being able to pinpoint what changed.

### why split at all

When a whole mix goes through one saturator, the bass and the treble are bent by the same curve at the same time, and the bass leaves 'marks' on everything above it. Here are two notes, a low one and a high one. Switch between saturating them together and separately, and watch what happens to the high note.

<div id="mpst-why-bands"></div>

## splitting the signal

A <span class="gloss-term" data-gloss="A filter pair that divides audio at a chosen frequency: everything below goes to one band, everything above to the other.">crossover</span> sounds simple: low-pass one copy, high-pass another. The hard requirement is that when nothing is being saturated, the bands have to add back up to the input exactly.

MPST has up to three crossovers, defaulting to 120 Hz, 800 Hz and 5 kHz. They stay in order, at least 1.5x apart, and below 0.45 times the host sample rate. The slope can be 12, 24 or 48 dB per octave, and there are two phase modes.

<img src="assets/images/projects/mpst/slope-48.webp" alt="MPST graph showing each band's filter shape at 48 dB per octave while a crossover is dragged" class="bqst-article-image">

Hovering or dragging a crossover shows each band's filter shape, so you can see how steeply the bands overlap. This is 48 dB per octave.

### minimum phase

The default mode uses <span class="gloss-term" data-gloss="Linkwitz-Riley filters are a classic crossover design: the low and high outputs add back to a flat magnitude response, which is why they are used in loudspeaker crossovers and multiband processors.">Linkwitz-Riley</span> <span class="gloss-term" data-gloss="IIR means infinite impulse response: a recursive digital filter design that is cheap and adds no delay, but shifts phase differently at different frequencies.">IIR</span> splits with matched <span class="gloss-term" data-gloss="A filter that passes every frequency at the same level but shifts their phase. Used here so every band carries the same phase shift and the bands still sum cleanly.">allpass</span> compensation. Every band carries the same overall phase shift, so the sum has a flat magnitude. It adds no crossover latency: the only delay is the 4 to 6 samples the oversampling filters add (0 with oversampling off). The cost is phase: even the dry signal comes out with a frequency-dependent phase shift.

### linear phase

The second mode keeps every band's phase aligned with the input, using long symmetric <span class="gloss-term" data-gloss="FIR means finite impulse response: a filter defined by a fixed list of coefficients. A symmetric FIR delays every frequency by the same amount, so it changes no phase relationships.">FIR</span> filters. The bands sum to a pure delay: with no saturation, the output is the input exactly, just later.

There are two main costs. The first is <span class="gloss-term" data-gloss="Latency is the delay between input and output. The DAW compensates for it by shifting other tracks, but it makes the mode unsuitable for live playing.">latency</span>: about 91 ms at 48 kHz, reported to the host for compensation. The second is <span class="gloss-term" data-gloss="A side effect of symmetric filters: a little energy appears just before a sharp transient, because the filter's response extends equally forward and backward in time.">pre-ringing</span>: a little energy shows up just before transients, most with low crossovers and steep slopes. Minimum phase doesn't pre-ring.

## parallel per band

MPST doesn't just saturate each band and sum the results. In each band it computes what the saturation *adds*, the saturated band minus the dry band, and mixes only that back in.

Drag the mix below. The original never changes; only the part that saturation adds grows or shrinks.

<div id="mpst-parallel"></div>

That choice made several controls simple:

- **Mix** scales the addition. At 0 % the band is exactly dry, whatever the drive.
- **Focus** weights the addition between mid and side. It never touches the dry band, so moving it can't make the clean signal narrower or wider.
- **Delta** plays the sum of the additions on its own, so you can hear exactly what the bands contribute.
- **Global drive at 0 dB** is an exact bypass of the saturator, as in BQST.

**Out** took two attempts. I wanted a way to compensate a band's level by hand, and its first version only trimmed the saturated signal, so it did nothing at 0 % mix or zero drive. A day later it became the band's whole output level, applied after mix and focus, so it works on the dry band too.

That raised a question about **Amount**, the master control that fades the whole effect. If Out changes a band's level even with no saturation, should Amount scale that too? It does. Amount is a master mix over everything the bands do, band Out included:

```text
band = dry + Amount x (Out x (dry + added) - dry)
```

At 0 % Amount the output is exactly the dry signal and delta is silent, whatever the Out settings. At 50 % you hear half the difference.

The whole path of one band, in order:

<div id="mpst-flow"></div>

## mid/side focus

<span class="gloss-term" data-gloss="Mid/side splits stereo into the centre (mid: what left and right share) and the difference between them (side: what makes it wide).">Mid/side</span> was already part of BQST, where each module can run in M/S. In MPST it became a per-band slider. At the left end the band's added saturation goes only to the mid, at the right end only to the sides, and in the centre to both. It starts in the centre.

I use it to add width, or to bring out only what sits in the centre of a band, like a lead vocal or a kick drum.

Focus also exposed a bug in the graph. The band curves first came from a mono tap, (L+R)/2, and a band focused entirely on the sides adds nothing to that sum: it was audible but its curve read low or vanished. Each band now has two taps, one for the mid and one for the side of its addition, and the curve is their power sum, which equals the mean of the left and right powers. For centred material the side tap is exactly zero and costs no FFT, so the common case is as cheap as before.

## band level

A band is quieter than the mix it came from, and the upper bands much quieter: in my tests the high band sat about 14 dB below the full input. Saturation depends on level, so the same drive that does something in BQST did almost nothing to a band. Each band is now raised by 8 dB on its way into the saturator and lowered by 8 dB after it, whichever type it's on.

The saturated band then gets a fixed level correction for its type and drive, so more drive changes the character much more than the loudness. The correction is always on. It isn't an exact match, on purpose: a full match made the saturation too hard to tell from the clean band, so a band gets a little louder as its drive rises, more in the upper bands. On finished mixes a low or low-mid band stays within about 1 <span class="gloss-term" data-gloss="Loudness units. One LU is a 1 dB change in measured loudness.">LU</span> of the clean band at any drive, while the top band of four is typically 2 LU louder on Cream, 2.5 on Grit and 4.5 on Bloom at 12 dB of drive. Bloom has its own curve, set so that four bands of it get as much louder as the average of Cream and Grit. The manual has the rest of the figures.

## oversampling

Saturation creates harmonics, and the ones above the host's <span class="gloss-term" data-gloss="The highest frequency a digital system can represent: half the sample rate.">Nyquist limit</span> fold back as <span class="gloss-term" data-gloss="Digital foldback: frequencies above Nyquist reappear as unrelated lower frequencies.">aliasing</span>. The <a href="/projects/bqst">BQST article</a> shows why oversampling helps. MPST offers off, 2x, 4x and 8x, set separately for playback and for rendering. It isn't a claim of inaudibility - hard Grit near 15 kHz can still leave a little aliasing even at 8x. Bloom aliases about as much as Grit with oversampling off and is somewhat cleaner at 2x, so the manual recommends 4x or 8x for either above about 12 dB of drive.

## the graph

The graph is the main way to use MPST. The band curves show *what each band adds*: its compensated saturated signal minus its dry signal, after mix, focus, Out, Amount and solo. They are for display only and don't affect the audio.

<img src="assets/images/projects/mpst/graph.webp" alt="MPST analyser graph with four band curves" class="bqst-article-image">

The graph had a bug the audio never had. The taps were first brought down from the oversampled rate with a cheap box average, which isn't a real anti-alias filter, so a high-band Grit tone could draw a folded harmonic that wasn't in the audio at all, about -36 dB relative to the input. The taps now use proper half-band decimators, and the same case measures -113 dB at 2x.

The graph only runs when it's visible. When it's hidden or the window is closed, the audio thread skips that work entirely.

## two, three or four bands

The band-count switch came late, after four bands were working. Two bands use low and high across the middle crossover (800 Hz by default); three use low, mid and high across the outer two (120 Hz and 5 kHz); four use everything.

<img src="assets/images/projects/mpst/bands.webp" alt="MPST band and master controls" class="bqst-article-image">

One of the defining constraints of the workflow was that nothing should be lost. Every band and crossover keeps its stored settings when it's unused, and they come back unchanged, including solos, which are ignored while their band is away and take effect again when it returns. With three bands, mid uses the low-mid band's settings. Host automation identities stay fixed, so "Band 4" is always the high band.

The switch changes the audio at the silent bottom of a short fade, 4 ms out and 4 ms in. Fewer bands skip the unused saturators and splits, so they use less CPU, and the latency doesn't change. Linear phase adds one rule: a newly enabled crossover can only run on a filter designed *after* the switch, and an older filter with the same layout doesn't count. Without that rule, a stale filter could briefly play through the new layout. So in linear phase a switch costs about a tenth of a second of silence while the new delay fills. Four-band audio is byte-identical to before the feature existed.

## what stuck with me

**Name it after what your hands do.** The unusual thing about MPST is that mix, not drive, is the saturation control. I kept asking whether that was obvious enough, in the interface and in the name. That is where "parallel saturation" came from.

**There's no rush, so do the proper fix.** Most of the build was careful planning and review: trying to determine the cleanest fix for any bug. Taking shortcuts usually just came back to bite me down the line.

**Don't confuse the user.** MPST is a slightly more complex plugin, so a lot of the design decisions were based around not leaving too many things up to the user. For example, I didn't want an auto-gain button. Instead I decided the level correction is always on, one fixed curve per type, and the manual says how far off it can be.

## download

MPST is free to download. The signed and notarized universal macOS installer supports Apple Silicon and Intel Macs and includes VST3 and Audio Unit formats. It is macOS only for now. If it's useful to you and you want to support future development, you can <a href="https://ko-fi.com/rohanjk" target="_blank" rel="noopener noreferrer">buy me a coffee</a>.

<p class="bqst-download-actions">
  <a href="/downloads/mpst/MPST-0.2.2-macOS-universal.pkg" class="try-it-btn" data-astro-prefetch="false" download>download mpst for macOS</a>
  <a href="/downloads/mpst/MPST-0.2.2-Manual.pdf" class="support-btn" target="_blank" rel="noopener noreferrer" data-astro-prefetch="false">user manual (pdf)</a>
  <a href="https://ko-fi.com/rohanjk" class="support-btn" target="_blank" rel="noopener noreferrer">buy me a coffee</a>
</p>
