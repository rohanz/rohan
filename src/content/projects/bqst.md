---
title: "a mastering plugin in C++, from DSP to interface"
barTitle: "bqst"
summary: "An audio mastering plugin built in C++/JUCE, combining custom DSP, saturation design, oversampling, preset management, DAW validation, and a polished hardware-inspired interface."
image: /assets/images/projects/bqst/banner.webp
order: 10
technologies:
  - C++
  - JUCE
  - DSP
  - Product Design
links:
  - "download bqst for macOS | /downloads/bqst/BQST-1.4.1-macOS-universal.pkg"
  - "user manual (pdf) | /downloads/bqst/BQST-1.4.1-Manual.pdf"
  - "buy me a coffee | https://ko-fi.com/rohanjk"
---

## why i built it

Music production has never been a cheap hobby. <span class="gloss-term" data-gloss="Digital Audio Workstations: software like Ableton, Logic, or Pro Tools where music is recorded, edited, mixed, and produced.">DAWs</span> already cost a decent amount, and the plugins that actually help with production and mixing can get expensive fast. At some point I started thinking: what if I could build one of the tools I kept reaching for? Or make one I felt would help me more?

I've also always wanted to dip my toes into <span class="gloss-term" data-gloss="Digital signal processing: using code and math to shape audio, images, sensors, or any signal that changes over time.">DSP</span>, and I wanted to learn it by building a real signal processor, one useful enough to put on my own music, instead of watching plugin-development videos forever.

So I built BQST on my own: a free <span class="gloss-term" data-gloss="JUCE is a C++ framework for building audio plugins and audio apps. It handles a lot of the host/plugin plumbing, UI framework, parameters, and cross-platform build structure.">JUCE</span> <span class="gloss-term" data-gloss="VST3 and AU are plugin formats used by DAWs. Standalone means the same processor can also run as its own app, outside a DAW.">VST3/AU/Standalone</span> plugin for producers who want broad, subtle tone shaping on a mix bus or master. It has custom DSP, a hand-designed GUI, <span class="gloss-term" data-gloss="Automatable parameters can be recorded, drawn, or controlled by the DAW over time, so plugin controls can move during playback or export.">automatable parameters</span>, presets, <span class="gloss-term" data-gloss="Processing audio at a higher temporary sample rate, then filtering it back down, which helps reduce harsh digital artifacts from nonlinear effects.">oversampling</span>, <span class="gloss-term" data-gloss="pluginval is a validation tool for audio plugins. It stress-tests plugin loading, parameters, state saving, automation, editor behavior, and audio processing stability.">pluginval</span> validation, and a signed macOS installer. It sits right at the intersection of practically all the things I'm into: programming, music production, audio engineering, DSP, and product design.

## what is it?

The name is short for **<span class="gloss-term" data-gloss="Peter Baxandall was a British audio engineer known for the Baxandall tone-control circuit, a classic bass/treble EQ design that became common in hi-fi and studio gear.">Baxandall</span> EQ and Saturation**. The idea was simple: a broad tone-shaping equalizer feeding a tasteful harmonic generator.

<img src="assets/images/projects/bqst/final-ui.webp" alt="Final BQST plugin interface" class="bqst-article-image">

An equalizer, or an EQ, boosts or cuts parts of the frequency spectrum of a signal. In music, that means adding an airy sheen to a vocal, reducing the harshness of a cymbal, or giving a kick drum more sub bass weight. The EQ module is the left half.

A harmonic generator is a little less straightforward. When you drive analog gear like <span class="gloss-term" data-gloss="Magnetic recording machines that store audio on tape. Pushed tape often sounds compressed, rounded, and slightly softened in the top end.">tape machines</span>, <span class="gloss-term" data-gloss="Vacuum tubes are old-school amplifying components. In audio, they are often associated with smooth compression, warmth, and even-harmonic richness.">tubes</span>, <span class="gloss-term" data-gloss="Operational amplifiers are small amplifier circuits used all over audio electronics. When pushed, they can add thickness, density, or a sharper transistor-like edge depending on the design.">op-amps</span>, or <span class="gloss-term" data-gloss="An electrical transformer passes signal between coils of wire. In audio gear, pushing one can add gentle compression, low-mid weight, and odd-harmonic edge.">transformers</span>, as well as making the sound louder, they add new frequencies related to it. Those added frequencies are called <span class="gloss-term" data-gloss="Harmonics are frequencies related to a source tone by whole-number multiples. For example, a 1 kHz tone has harmonics at 2 kHz, 3 kHz, 4 kHz, and so on.">harmonics</span>. In the right amount, they can make audio feel thicker, warmer, brighter, or more expensive. Too much, and it just becomes distortion. BQST's saturation stage is my attempt at walking that line, with three algorithms: one that makes signals sound full and dense, one that is a little aggressive and edgy, and one that adds a soft, <span class="gloss-term" data-gloss="Valve is another word for a vacuum tube: the glowing glass amplifying part in older audio gear.">valve-style</span> warmth. The saturation module is the right half.

The signed and notarized universal macOS installer supports Apple Silicon and Intel Macs and includes VST3 and Audio Unit formats. It is macOS only for now. The source code is available at <a href="https://github.com/rohanz/bqst" target="_blank" rel="noopener noreferrer">github.com/rohanz/bqst</a>.

BQST is free to download. If it's useful to you and you want to support future development, you can <a href="https://ko-fi.com/rohanjk" target="_blank" rel="noopener noreferrer">buy me a coffee</a>.

Before getting into the sound design, there was one engineering constraint that shaped the whole project: this had to run safely inside a DAW.

## realtime constraints

A plugin's <span class="gloss-term" data-gloss="In JUCE, processBlock is the callback where the DAW gives the plugin a block of audio samples to transform and return.">processBlock</span> runs on a high-priority <span class="gloss-term" data-gloss="The audio thread is the time-critical thread that fills audio buffers for the host. If it stalls, the listener can hear clicks, gaps, or dropouts.">audio thread</span> that the DAW calls every few milliseconds with a <span class="gloss-term" data-gloss="A buffer is a small chunk of audio samples processed together, instead of processing the whole song at once.">buffer</span> to fill. Miss that deadline and the user hears a click or a dropout; there is no retry button. That makes the audio callback a <span class="gloss-term" data-gloss="A real-time context has a hard deadline. Code in it should avoid anything with unpredictable timing, because being late is audible.">real-time context</span>: no <span class="gloss-term" data-gloss="Locks coordinate access between threads, but they can stall a high-priority audio thread if another thread is holding the lock.">locks</span> that might stall the thread, no file or network I/O, and no per-sample <span class="gloss-term" data-gloss="Allocations ask the memory manager for new memory. That can be unpredictable, so audio plugins avoid allocations in the hot audio path.">allocations</span> in the hot path. BQST reads host parameters through JUCE's <span class="gloss-term" data-gloss="JUCE's AudioProcessorValueTreeState is a parameter and state system that connects plugin controls, host automation, presets, and the audio processor.">AudioProcessorValueTreeState</span>, smooths gain, mix, and bypass changes, and only recalculates filter coefficients while a smoothed value is still moving, so automation does not <span class="gloss-term" data-gloss="Zipper noise is audible stepping or clicking caused by abrupt parameter changes instead of smooth movement.">zipper</span>. It also uses `juce::ScopedNoDenormals` in `processBlock` to avoid CPU slowdowns from <span class="gloss-term" data-gloss="Subnormal floating-point values are extremely tiny numbers that can make some CPUs run much slower unless the plugin flushes them away.">subnormal floating-point values</span>. The <span class="gloss-term" data-gloss="The GUI thread handles drawing, mouse input, menus, and other visual work. It can be slower because it is not directly responsible for filling the next audio buffer.">GUI thread</span> handles presets, file access, and drawing; the audio thread only does the work needed to produce the next block of samples.

Hosts don't always send the block size they promised, either. When a DAW sends a block larger than the plugin prepared for, BQST splits it into smaller ones, so the oversampler never writes past the end of its buffer and the audio thread never has to allocate. The same discipline shows up in game engines, embedded firmware, and low-latency networking: anywhere a callback has a deadline it cannot miss.

Let's start with the left half: the EQ module.

## bax eq design

A Baxandall-style EQ is built for broad tone moves: making a mix feel brighter, darker, heavier, or lighter without sounding obviously "EQ'd."

Each side has a <span class="gloss-term" data-gloss="A filter that raises or lowers everything below a chosen frequency.">low shelf</span> and <span class="gloss-term" data-gloss="A filter that raises or lowers everything above a chosen frequency.">high shelf</span> with +/-6 dB of gain. The shelf frequency selectors are stepped:

- Low shelf: 74, 84, 98, 116, 131, 166, 230, 361 Hz
- High shelf: 1.6, 1.8, 2.1, 2.5, 3.4, 4.8, 7.1, 18 kHz

The graph below shows all of those stepped shelf positions across the audible range.

<div id="bqst-eq-visual"></div>

The shelves are <span class="gloss-term" data-gloss="IIR means infinite impulse response: a recursive digital filter design that can create efficient EQ curves with very little CPU.">IIR</span> filters with a deliberately low <span class="gloss-term" data-gloss="Q describes how narrow or wide a filter shape is. A lower Q means a broader, gentler curve.">Q</span> around `0.38`, closer to classic tone-control behavior than a modern <span class="gloss-term" data-gloss="A parametric EQ gives precise control over frequency, gain, and bandwidth. It is great for surgical correction, while BQST is intentionally broader and more tone-control-like.">parametric</span> shelf.

Under the hood, each shelf is a <span class="gloss-term" data-gloss="A two-pole/two-zero digital filter building block used for EQs, shelves, and tone controls.">biquad</span> coefficient set. During a gain move, the gain value is smoothed sample-by-sample, and the coefficients are recalculated only while that smoother is still moving toward its target. Once the knob has settled, the filter reuses the same coefficient set. That keeps automation from zippering without recalculating coefficients when nothing is changing.

The coefficients are my own design. The standard digital shelf recipe (the <span class="gloss-term" data-gloss="Robert Bristow-Johnson's Audio EQ Cookbook: the widely used set of formulas for turning an analog EQ shape into biquad coefficients.">RBJ cookbook</span>) squeezes the whole curve below the <span class="gloss-term" data-gloss="The highest frequency a digital system can represent at a given sample rate. At 44.1 kHz, it is about 22.05 kHz.">Nyquist limit</span> (half the <span class="gloss-term" data-gloss="Sample rate is how many audio samples are stored or processed per second. CD audio is 44.1 kHz, which means 44,100 samples per second.">sample rate</span>), so the high shelf would measure differently at 44.1 kHz than at an oversampled rate, and a render at 4x would not match playback at 2x. Instead, each biquad is fitted to the analog shelf's response, matching its level exactly at the bottom and top of the spectrum and at one point in between. Across all 16 shelf positions, four sample rates and the full +/-6 dB range, the worst error against the analog curve is 0.24 dB, down from 1.21 dB with the cookbook design. The EQ also runs at the host rate, before the oversampler, so its curve no longer depends on the oversampling setting at all.

The right half of BQST is trickier, because saturation is less about a perfect-looking curve and more about how the algorithm behaves when real audio hits it.

## saturation design

The saturation side was the most subjective part of the plugin. An EQ curve can mostly be judged by looking at it, but saturation has to be judged by how it reacts to real audio. A curve that looks smooth on a graph can still sound brittle on a kick drum, dull on a vocal, or too obvious across a full mix.

I started by designing two modes around different use cases. Cream was meant to be the smoother, denser mode: saturation that makes a signal feel thicker without immediately announcing itself as distortion. Grit was meant to be firmer and more transformer-like, with more edge and forwardness, but still usable outside of special-effect settings. The names describe how each mode sounds rather than the circuit it imitates, because that is how I actually think when reaching for a processor during a mix.

The early versions exposed the usual problems with saturation quickly. Loud kick drums and 808s could push the algorithm into a harsh high-frequency buzz, and the more aggressive mode could make the upper mids feel too crunchy and forward. That was useful feedback: the problem sat in the whole signal path, as well as in the <span class="gloss-term" data-gloss="A waveshaper changes sample values with a curve. Gentle curves sound like saturation; aggressive curves can sound like clipping.">waveshaper</span> curve itself.

The fix was to treat saturation as a small system. The <span class="gloss-term" data-gloss="A plot of input level against output level. A straight line is clean; a bent line means the processor is adding saturation or distortion.">transfer curve</span> still matters, but it sits inside a chain: low-end control before the nonlinear stage, a carefully shaped soft-clipping function, tone shaping after saturation, and static <span class="gloss-term" data-gloss="Autogain automatically compensates for the level added by processing, so the before/after volume stays roughly consistent and the tone change is easier to judge.">Autogain</span> calibrated against different kinds of material. That chain is what made the algorithms usable on real mixes.

A third mode, Bloom, came later, in version 1.4, and is built differently. It is valve-style saturation: a soft, rounded warmth at low settings that thickens and drives harder as Drive goes up. The type switch steps through cream, grit and bloom.

The graph below shows what each mode does to a signal. Each one is recorded from the plugin on a 1 kHz tone, with Autogain off, and the graph plots each output sample against the input sample that produced it. **Click and drag upward on the Drive knob** to see how the curves bend as the algorithms are pushed harder.

<div id="bqst-transfer-visual"></div>

As Drive increases, the straight dry signal starts to bend. That bend is the whole point: the peaks are rounded instead of chopped flat, which is what creates the extra harmonic content without immediately sounding like hard clipping. The three bend differently. Cream stays a straight line through the middle and only rounds what is near the top, so quiet material passes through almost untouched. Grit pushes the whole signal harder into its curve, so it colours more of the signal at the same Drive setting.

Bloom sits lower than the others because it loses level as it is driven, and Autogain makes that up. Grit and Bloom don't follow exactly the same path on the way up as on the way down, so each line here is the average of the two.

## saturation algorithms
### cream

Cream is the mode I reach for on a mix bus, and it is built from measurement rather than by ear. It is fitted to before/after recordings of a boutique analog unit known for exactly this kind of density: the same audio with the unit bypassed, then engaged at several settings. The model was fitted on part of each recording and scored on the rest, and blind listening rounds against the hardware recordings decided between the closest candidates.

The result is a small chain. Its curve, tone shaping and gains all came out of the fit:

<div class="bqst-chain" data-mode="cream" role="img" aria-label="Cream signal chain: pre-emphasis, drive, then a soft-knee clip summed with a low-end even-harmonic path, then de-emphasis and a DC blocker">
  <span class="bqst-chain-io">in</span>
  <span class="bqst-chain-block gloss-term" data-gloss="A gentle +0.4 dB high shelf around 1.2 kHz, so the upper mids and top reach the clipper slightly hotter than the lows.">pre-emphasis</span>
  <span class="bqst-chain-block gloss-term" data-gloss="The Drive knob sets how hard the signal hits the clipper. Its taper is generated so each step of the knob adds an even amount of saturation, measured as new harmonic energy on real music.">drive</span>
  <span class="bqst-chain-split">
    <span class="bqst-chain-block gloss-term" data-gloss="x / (1 + |x|^k)^(1/k), with a fitted knee k of about 4.1 and a tiny bias. Quiet material passes almost linearly; peaks round off smoothly instead of clipping flat.">soft-knee clip</span>
    <span class="bqst-chain-block gloss-term" data-gloss="The content below about 58 Hz is squared and added back in. That adds 2nd-harmonic thickness to the low end, and it grows faster than the drive, so it mostly shows up when Cream is pushed.">low-end even path</span>
  </span>
  <span class="bqst-chain-block gloss-term" data-gloss="Undoes most of the pre-emphasis. The small difference left over is part of the fitted tone.">de-emphasis</span>
  <span class="bqst-chain-block gloss-term" data-gloss="A 5 Hz high-pass that removes the offset the even-harmonic path creates.">dc blocker</span>
  <span class="bqst-chain-io">out</span>
</div>

The tone shaping and the DC blocker fade in with drive, reaching full strength at 6 dB, so a tiny Drive setting stays transparent instead of switching a tilt on. The plugin's C++ model is tested against the Python reference sample for sample, to within a billionth of the signal level.

The chart below shows how close it gets. It plots Cream against the hardware across the spectrum at 14.2 dB of drive, the one recording with nothing else engaged on the unit, measured only on the part of it the fit never saw. **Flip between saturation and tone.** Saturation shows how much new harmonic content each part of the spectrum gets. Tone shows how the level at each frequency shifts against the dry input, in tenths of a dB.

<div id="bqst-match-visual"></div>

The tone curves stay within a third of a dB of each other from 40 Hz to 12.7 kHz, and the saturation curves within 2 dB (typically 0.3 dB), with Cream slightly heavier in the bass. Lighter settings are less exact: in a 9.3 dB recording, made with the unit's Vintage filter on, the tone still tracks within 0.2 dB, but Cream runs up to 2.7 dB lighter from the upper mids through the presence range, so at low settings it is a little more polite than the real thing.

### grit

Grit is the firmer, more forward mode: more low-mid weight and a little edge and bite. It is a blend of two algorithms running side by side.

The first is a waveshaper. It uses:

- a firmer tanh transfer curve
- a small bias term
- low and low-mid weighting before saturation
- partial low-end restore and mild top rounding after saturation
- the same low-end guard structure

That pre/post tone path is what makes it feel less like a generic clipper. The low and low-mid content pushes into the nonlinear stage a little harder, then some of that tonal tilt is restored afterward, leaving more transformer-like weight without simply EQ-boosting the final signal.

The second comes from measurement, like Cream. I recorded a boutique hardware compressor set up so it does no gain reduction, which leaves mainly the sound of its output transformer, at its lowest makeup gain and at three higher settings. Then I fitted a model to tones recorded through it: seven filtered odd-harmonic shaping curves, four low-frequency nonlinear paths, and an output knee for the way it limits when pushed. On drum loops the fit never saw, it brought the difference from the hardware down to about -21 dB, against -12 to -14 dB for the unprocessed signal: close, but not a clone.

The two run independently and only meet at the end:

<div class="bqst-chain" data-mode="grit" role="img" aria-label="Grit signal chain: the waveshaper at 75% and the hardware model at 25%, summed, then autogain">
  <span class="bqst-chain-io">in</span>
  <span class="bqst-chain-split">
    <span class="bqst-chain-block gloss-term" data-gloss="The waveshaper chain above: tone filters, pre-gain, tanh curve and DC blocker.">waveshaper · 75%</span>
    <span class="bqst-chain-block gloss-term" data-gloss="The model fitted to the hardware recordings, with its own filter state. Its drive runs ahead of the knob so it reaches its denser settings sooner: Drive 9, 12 and 15 dB run it at its own 15, 16 and 17 dB. It is level-matched to the waveshaper before the blend, so its quarter share is clearly audible.">hardware model · 25%</span>
  </span>
  <span class="bqst-chain-block gloss-term" data-gloss="The two outputs are added. Neither path feeds the other.">sum</span>
  <span class="bqst-chain-block gloss-term" data-gloss="A static compensation table for the blend; see autogain below.">autogain</span>
  <span class="bqst-chain-io">out</span>
</div>

### bloom

Bloom is the one I reach for when a mix needs warmth rather than density or bite. Unlike the other two, it isn't modelled on a unit I recorded. It starts from a circuit on paper: a two-stage valve line amplifier with an output transformer. Cream and Grit are built from fixed curves and filters. Bloom is derived from a simulation of that circuit. Its main stages:

<div class="bqst-chain" data-mode="bloom" role="img" aria-label="Bloom signal chain: input filter, two valve stages in a row, an output transformer, tone shaping, then autogain">
  <span class="bqst-chain-io">in</span>
  <span class="bqst-chain-block gloss-term" data-gloss="Two high-pass filters that set how much low end reaches the valves.">input filter</span>
  <span class="bqst-chain-block gloss-term" data-gloss="Two valve stages of different types, one feeding the other. Each has a capacitor at its input that charges when the signal pushes the valve hard, which shifts where the valve sits for a moment.">two valve stages</span>
  <span class="bqst-chain-block gloss-term" data-gloss="A model of an output transformer, with a correction for what it does to the low end.">output transformer</span>
  <span class="bqst-chain-block gloss-term" data-gloss="Brightness that follows how hard the second stage is working, then fixed tone shelves.">tone</span>
  <span class="bqst-chain-block gloss-term" data-gloss="A static compensation table; see autogain below.">autogain</span>
  <span class="bqst-chain-io">out</span>
</div>

Each valve stage carries state from one sample to the next. When a loud note pushes a stage hard, the capacitor at its input charges and the stage's <span class="gloss-term" data-gloss="The resting voltages and current a valve sits at with no signal. Where that point sits decides how the valve bends the signal.">working point</span> shifts, then drifts back. So how Bloom treats a note depends on what came just before it, which a fixed curve can't do. It is what gives the mode its soft, elastic feel.

The valves follow a published mathematical model, <span class="gloss-term" data-gloss="A widely used set of equations, published in 1996, that describes how a vacuum tube's current depends on the voltages on its electrodes, so that tube circuits can be simulated on a computer.">the Koren tube model</span>, with parameters from manufacturers' data sheets. I first built a slow, detailed simulation of the circuit in Python, which solves every valve stage for every sample: the current into the <span class="gloss-term" data-gloss="The valve's control input. Pushed hard enough it starts to draw current, which is part of how a valve stage saturates.">grid</span>, the <span class="gloss-term" data-gloss="Capacitors that pass the audio from one stage to the next while blocking steady voltage. They hold charge, which gives the circuit memory.">coupling capacitors</span>, a <span class="gloss-term" data-gloss="The voltage that sets how much current the valve passes at rest. Loud signal shifts it, and it takes a moment to settle back.">cathode bias</span> that drifts under signal, and a transformer whose core saturates. Where a circuit value wasn't given anywhere, I chose one and noted it as an assumption.

That simulation is far too slow for a plugin, so the plugin runs a fast model derived from the same equations. Each valve's response is worked out ahead of time and stored in tables, and the circuit's memory is kept as explicit state, so the audio thread never has to iterate. Before any tuning, I checked the fast model against the simulation on drum and full-mix clips: on a mix at the top of the range it gave 16.6% distortion against the simulation's 17.2%, and the change in <span class="gloss-term" data-gloss="How far the loudest peaks stand above the average level. Saturation squashes peaks, so this drops as it works harder.">peak-to-average level</span> agreed within 0.13 dB.

Then I tuned it by ear on finished mixes, over several rounds, and the sound that ships departs from the simulated circuit on purpose: the balance between the two valve stages is different, and so is how quickly the knob builds. The Drive knob's mapping was fitted on the fast model, and the loudness compensation on the final tuned sound. The tuned model exists in Python too, and the plugin's C++ is tested against it sample for sample, to within about 50 billionths of full scale.

### comparing the three

The harmonic fingerprint graph below runs a sine tone through all three modes as the plugin runs them, and shows how strong each resulting harmonic is. Lower harmonics tend to read as thickness or warmth; stronger upper harmonics can read as edge or bite. Cream is mostly odd harmonics (3rd, 5th, 7th), from its symmetric soft knee. Grit adds more of everything: its odd harmonics stay strong much further up the series, and it carries more even harmonics too. Bloom at gentle settings is mostly 2nd harmonic, the soft, warm one. Pushed harder, its 3rd takes over and the higher harmonics fill in.

**Turn the Drive knob** to see the balance shift between gentle density and obvious saturation, and watch Bloom's 2nd harmonic give way to its 3rd at around 7 dB. **Then push Drive to 18 dB and slide the test tone down towards 40 Hz:** Cream's 2nd harmonic climbs by about 16 dB as its low-end even path kicks in, while Grit's barely moves.

<div id="bqst-harmonics-visual"></div>

At 0 dB of Drive the saturation stage passes audio through unchanged in every mode.

### autogain

<span class="gloss-term" data-gloss="Related to the Fletcher-Munson or equal-loudness curves: our ears do not hear all frequencies equally at every volume. Louder playback can feel fuller and more exciting even when the processing itself has not really improved the sound.">Humans often perceive louder music as better music</span>, which makes drive controls easy to misjudge. If a saturation stage gets louder as it gets pushed, it can feel like an improvement even when the main change is just extra volume. BQST has Autogain enabled by default to make that comparison fairer. Instead of chasing the signal level live, it uses static compensation, calibrated offline and applied to the wet path before the Mix control, so turning up Drive changes the tone more than the loudness.

Each mode has its own table of values along the Drive range, measured on the built plugin and set so the median <span class="gloss-term" data-gloss="LUFS: loudness units relative to full scale, the standard loudness measure used by streaming platforms. It weights frequencies roughly the way ears do, unlike a plain level meter.">loudness</span> change across its calibration material is zero. Cream's material is tones, bass, drums and full mixes. Grit and Bloom are fitted to full mixes at mastering level, ten for Grit and eight for Bloom, so quieter material through Bloom comes out somewhat louder as Drive rises.

The table shows the result in dB of gain compensation. Grit gets louder as it saturates, so it is turned down. Cream and Bloom lose level as they are driven, so they are turned up: Cream slightly, Bloom by much more. No static curve can match every source, so the goal was to keep the comparison fair without adding a live level detector into the audio path, not to promise an exact loudness match. Across its ten mixes, Grit lands between 3.2 <span class="gloss-term" data-gloss="Loudness units. One LU is a 1 dB change in measured loudness.">LU</span> quieter and 1.7 LU louder than the input at full Drive, and much closer at lower settings.

<table class="bqst-data-table">
  <thead>
    <tr>
      <th>Drive</th>
      <th>Cream Compensation</th>
      <th>Grit Compensation</th>
      <th>Bloom Compensation</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>3 dB</td><td>+0.4 dB</td><td>-1.6 dB</td><td>+0.4 dB</td></tr>
    <tr><td>6 dB</td><td>+0.7 dB</td><td>-3.8 dB</td><td>+0.9 dB</td></tr>
    <tr><td>12 dB</td><td>+1.7 dB</td><td>-9.2 dB</td><td>+5.2 dB</td></tr>
    <tr><td>18 dB</td><td>+3.7 dB</td><td>-14.5 dB</td><td>+7.9 dB</td></tr>
  </tbody>
</table>

That brings up another problem with nonlinear audio processing: once a plugin creates new harmonic content, it also has to decide what to do with harmonics that land above the host's normal sample-rate limit. The fix is a process known as oversampling.

## oversampling

Oversampling is one of those words that sounds more complicated than the basic idea. BQST temporarily processes audio at a higher internal sample rate, up to 8x, using JUCE's `dsp::Oversampling` with half-band polyphase IIR filters, then brings it back down to the host's normal rate.

This matters especially in saturation. A nonlinear curve creates new harmonics above the original signal. If those harmonics go past the host sample rate's Nyquist limit, they can fold back into the audible range as <span class="gloss-term" data-gloss="Digital foldback where frequencies above Nyquist reappear as unrelated lower frequencies, often sounding brittle or inharmonic.">aliasing</span>. That foldback sounds like unrelated high-frequency dirt, nothing like analog saturation.

The chart below shows it with a single 6 kHz tone. Its harmonics keep going past the 22 kHz line, and without oversampling each one folds back into the audible band, mirrored around that line: energy at frequencies the original sound never had. Switch to 4× to see them stay put.

<div id="bqst-oversampling-visual"></div>

Oversampling gives those new harmonics more room to exist before the <span class="gloss-term" data-gloss="An anti-alias filter removes frequencies that would fold back into the audible range when audio returns to a lower sample rate.">anti-alias filter</span> removes them. BQST offers 2x, 4x and 8x, set separately for realtime playback and for renders.

## demo

Finally, let's actually listen to it. The player below has the same drum loop in four versions: one clean, with no processing, and three processed through BQST, one with each saturation mode. Headphones or monitors are ideal here, because the changes are more about weight, transient shape, and tone. All three processed versions use a +2.2 dB high-shelf boost at 2.1 kHz and a +1.7 dB low-shelf boost at 116 Hz, with Cream Drive at 9.7 dB, Grit Drive at 11.5 dB and Bloom Drive at 10 dB. The takes were rendered with Autogain on and then trimmed to the same loudness as the clean loop, so none of them wins just by being louder. **Press play, then flip between clean, cream, grit and bloom while it is playing.** Listen for the added thickness, the extra edge on the <span class="gloss-term" data-gloss="Transients are the short initial peaks of sounds like drum hits. They strongly affect punch, clarity, and perceived attack.">transients</span>, and how differently the three modes get there, even though the peaks come out lower after processing: -1.7 <span class="gloss-term" data-gloss="dBFS means decibels relative to full scale. In digital audio, 0 dBFS is the maximum level before clipping.">dBFS</span> clean, -5.0 dBFS through Cream, -5.4 dBFS through Grit and -3.4 dBFS through Bloom.

The meters beside the player read the audio you are hearing, with BQST's own ballistics (0 VU at -18 dBFS). They go dark while the clean take plays, as if the plugin were bypassed.

<div id="bqst-audio-demo" data-clean="assets/audio/bqst/drums-clean.wav" data-processed="assets/audio/bqst/drums-bqst.wav" data-grit="assets/audio/bqst/drums-grit.wav" data-bloom="assets/audio/bqst/drums-bloom.wav" data-bpm="90" data-settings="2.1 kHz +2.2 dB · 116 Hz +1.7 dB" data-drive="9.7 dB" data-grit-drive="11.5 dB" data-bloom-drive="10.0 dB"></div>

## taste matters

The first working version of BQST already had the core idea: EQ, saturation, oversampling controls, meters, and left/right processing. But it looked like a prototype. A lot of the final work went into making it feel like a real audio tool, with very little new DSP.

<img src="assets/images/projects/bqst/prototype-ui.webp" alt="Early BQST prototype interface" class="bqst-article-image">

It worked, but visually, it left a lot to be desired.

I started designing all the assets myself. I wanted the plugin to borrow from the timeless, familiar language of analog hardware: big cream knobs, physical markings, screws, <span class="gloss-term" data-gloss="A VU meter is a slower level meter originally used in analog audio equipment. It responds more like perceived loudness than a fast peak meter.">VU meters</span>, and solid-coloured faceplates, but I also wanted it to feel modern. So I kept the shapes simple, the shadows restrained, and the layout minimal. Those choices make the interface inviting but readable. The VU meters also do a job: they give a slower, more musical sense of level than a twitchy digital peak meter, calibrated so 0 VU sits at -18 dBFS. Their faces are flat cream paper in a thin dark bezel, with the scale numbers centred on their ticks.

<div class="bqst-asset-strip">
  <div class="bqst-asset-card">
    <img src="assets/images/projects/bqst/asset-knob-large.webp" alt="Large BQST cream gain knob">
    <span>large gain knob</span>
  </div>
  <div class="bqst-asset-card">
    <img src="assets/images/projects/bqst/asset-knob-small.webp" alt="Small BQST cream selector knob">
    <span>selector knob</span>
  </div>
  <div class="bqst-asset-card">
    <img src="assets/images/projects/bqst/asset-vu-meter.webp" alt="BQST VU meter frame asset">
    <span>vu meter</span>
  </div>
</div>

I didn't want to copy analog design just for the sake of it, though. The design philosophy became: keep the familiarity of analog hardware, but use digital where it improves the workflow. <span class="gloss-term" data-gloss="Mid/side processing splits stereo into center information (mid) and left-right difference information (side), which lets a processor affect width and center tone separately.">Mid/side processing</span> is rare in analog gear, and having it independently available per module is even rarer. In BQST, the EQ can run in M/S while the saturation stays in L/R, or the other way around, because digital routing makes that flexibility practical.

The workflow was designed around user convenience in the same way. Realtime and render oversampling are separated because those moments have different priorities: while tracking or writing, low <span class="gloss-term" data-gloss="Latency is delay between input and output. In recording or live monitoring, high latency makes playing feel disconnected from what you hear.">latency</span> matters more, so the plugin can run lighter; during export, latency no longer matters, so it can switch to higher-quality oversampling. By default that means 2x while playing and 4x for renders. Presets, undo, tooltips, linked left/right controls and the A/B switch come from the same thinking. A/B holds two versions of the settings, and one click moves between them with a very short fade. None of them are flashy. They are what makes the plugin feel like a tool that stays out of the way.

Designing BQST became a bigger lesson about software in general. A product can be technically functional and still feel unfinished. The details are what make people trust it: how it looks, how it responds, how predictable it feels, and whether it disappears into the workflow. BQST is vintage in its references, modern in its minimalism, and direct in use: it presents familiar controls, handles levels, latency, and routing in the background, and still leaves the important decisions easy to tweak.

## what stuck with me

**Domain knowledge is a superpower.** I hadn't built an audio plugin before, but I've been using plugins for years. I knew what a useful plugin should feel like: the controls it needed, the pitfalls to avoid, the workflow problems to solve, and the difference between a cool demo and something I would actually put on a mix. That made the engineering loop much sharper, because I could listen to a bug, describe it precisely, and decide whether a code change actually fixed the musical problem.

**DSP is both math and ergonomics.** A saturation curve can look reasonable in isolation and still feel wrong on a kick drum. The final sound came from combining nonlinear curves and a circuit model with filtering, Autogain, oversampling, careful parameter ranges and a lot of listening.

**Using AI well is an engineering skill.** Codex was useful because I could give it precise constraints, inspect the result, test it in context, and redirect it when the output was wrong. I used it to move quickly through unfamiliar JUCE scaffolding, parameter wiring, and editor plumbing. The important part was steering the loop: describing audio bugs clearly, asking for architectural changes, checking the code paths, and validating behavior in Ableton. The prompts were one step in a loop of implementation, listening, measurement, correction, and validation, and I ran every step of it.

**Production readiness is a system problem.** The plugin wasn't "done" when it made sound. It needed automation names, undo behavior, presets, AU/VST3 validation, signing, install paths, latency handling, and DAW testing. The VST3 and AU builds pass `pluginval` at strictness level 10, chain-level tests run the whole processing chain in CI, and in Ableton I checked both builds for state recall, automation, bypass behavior, sample-rate changes, buffer-size changes, fixed UI sizes, and offline render settings.

<p class="bqst-download-actions">
  <a href="/downloads/bqst/BQST-1.4.1-macOS-universal.pkg" class="try-it-btn" data-astro-prefetch="false" download>download bqst for macOS</a>
  <a href="/downloads/bqst/BQST-1.4.1-Manual.pdf" class="support-btn" target="_blank" rel="noopener noreferrer" data-astro-prefetch="false">user manual (pdf)</a>
  <a href="https://ko-fi.com/rohanjk" class="support-btn" target="_blank" rel="noopener noreferrer">buy me a coffee</a>
</p>
