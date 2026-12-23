---
title: "one set of content, four ways to explore it"
barTitle: "this website"
summary: "My portfolio, rebuilt from a single vanilla-JS page into an Astro site with four complete themes over one source of content: an editorial grid, a metro map, a three.js floor plan and a set of painted panels. More than twenty interactive article widgets on a shared rendering library, line drawings and paintings for every project, synthesised interface sounds, real-time audio meters, and a test suite that keeps all of it honest."
image: /assets/images/projects/website/banner.webp
order: 15
technologies:
  - Astro
  - TypeScript
  - three.js
  - Web Audio API
  - Canvas
  - Playwright
  - UI/UX Design
---

## what it is

This site started in June 2025 as one HTML file, one JavaScript file and one stylesheet. Over seven hundred commits later it's a static <span class="gloss-term" data-gloss="A web framework that renders pages to plain HTML at build time and ships JavaScript only where a page needs it.">Astro</span> site with four complete themes, more than twenty interactive widgets inside the project write-ups, a drawing and a painting for every project, and a music page that shows you what a track is doing while it plays.

Everything you read here is written once. What changes is how you get to it: an editorial grid, a metro map where every page is a station, a floor plan you walk through room by room, or a set of tall panels with a painting for every project. Each theme started as a design experiment in what a portfolio could feel like, and each taught me something the others couldn't. The rest of this write-up is what those experiments are, and how they hold together without turning into four websites to maintain.

## four ways in

Here are the four home pages, all live now. Every theme has a switch to the others. The newest, <a href="/gallery/" data-astro-reload>gallery</a>, is the fourth picture.

<div class="article-shots">

![The classic theme: a typographic home page with a periwinkle disc](/assets/images/projects/website/theme-classic.webp)

![The transit theme: the site as a metro map, each page a station](/assets/images/projects/website/theme-transit.webp)

![The blueprint theme: a three.js floor plan with a room for each section](/assets/images/projects/website/theme-blueprint.webp)

![The gallery theme: a painting between two tall panels of colour](/assets/images/projects/website/theme-gallery.webp)

</div>

## four experiments in design

**Transit** asks what it would be like if a website were a place you travel through. The whole site is one continuous metro map. Home, music, projects and about are coloured lines; choosing one rides the view along its track and parks at a platform, where the content appears beside the stops. Going back rides in reverse. Every move is still a real URL, so links, refreshes and the back button all work, but the page never jumps: it travels. Building it meant writing a small camera engine for a 2D map, with the motion maths kept separate from the navigation logic so each could be tested on its own.

**Blueprint** pushes the same idea into three dimensions. It's a standalone <span class="gloss-term" data-gloss="A JavaScript library for drawing 3D scenes in the browser with WebGL.">three.js</span> app drawn in a hand-drafted, hidden-line style: a floor plan of a house you enter room by room. The workshop has the project write-ups pinned to the wall as drawing sheets, the studio has a large-format mixing desk that plays the tracks, and the lounge has my bio as an A4 specification sheet on the coffee table. It's the most indulgent of the four, and the one that taught me the most about rendering: every text surface is a canvas mapped onto a 3D plane, and making those read sharply at an angle took a checklist of resolution and filtering rules I now apply by default.

**Classic** is the counterweight: a quiet, typographic layout that gets out of the way. Every page but the home page is a tinted rail holding its title beside a grid of cells that share their edges, with one accent colour, used only where it means something, and two typefaces (Chillax for display, General Sans for everything else). It's the default, and where a phone is sent from transit and blueprint, because those two are experiences that need a desktop.

**Gallery** is the warmest of the four. Its pages are tall panels side by side, and on the home page there are three: a block of colour, a painting, and a second block of colour that works as a menu. Where the other themes picture a project with a line drawing, this one gives each project a painting. It comes in a light palette and a dark one, and it has interface sounds you can switch on.

None of these were planned as a set. When I rebuilt the site in Astro in July 2026, the rebuild started as the transit map, a way to make navigation itself interesting, and the original single page stayed on as the classic theme. Blueprint followed three weeks later, from wondering how far that idea could go. The current classic design replaced the original in September, once I wanted a version where the work is the only thing on show. Gallery began in December as rounds of static mock-ups, one of which grew into a working prototype before it was built into the site. Keeping all four turned out to be the most useful constraint on the codebase, because anything written for one had to work for the others.

## one source of truth

The rule that keeps this maintainable is that content has exactly one home. Every project article is a single Markdown file in an Astro <span class="gloss-term" data-gloss="Astro's typed store for Markdown content: each article's frontmatter is checked against a schema at build time, so a missing title or bad date fails the build instead of the page.">content collection</span>. Classic, transit and gallery render it directly. Blueprint is built with its own toolchain, so a build step copies the same files into it and generates its project list from theirs; nobody ever edits the copies. Paths line up too: `/projects/bqst`, `/transit/projects/bqst`, `/blueprint/projects/bqst` and `/gallery/projects/bqst` are the same article, and switching themes keeps you on it. Transit and blueprint are desktop experiences by design, so a phone that lands on one is sent to the same page in classic before anything heavy loads. Gallery works on a phone: in any window smaller than a desktop's, its panels stack.

## a stop per project

Gallery's home page is a walk through eight projects, the same eight that classic's home page features. Between a first screen and a closing one, each project gets a stop of its own. At a stop, the left panel shows a line drawing for the project's category, the middle shows its painting, and the right lists the projects in that category with the current one open.

The panels never move. Behind them the page is ten empty sections, each as tall as the window, and the panels sit in front on a <span class="gloss-term" data-gloss="An element with position: sticky stays fixed in the window while the page scrolls under it, but still takes part in the page's layout.">sticky</span> stage. The browser's own <span class="gloss-term" data-gloss="A CSS feature that makes a scroll come to rest on chosen points (here, the top of each stop) instead of wherever the gesture ends.">scroll snapping</span> does the scrolling, so one flick lands on one stop. My script never sets a scroll position of its own; apart from carrying you to a stop whose link you pressed, it only reads how far the page has scrolled and marks each piece of content as shown, gone above or waiting below. The motion itself is CSS responding to those marks, so scrolling back simply reverses it, and a change interrupted halfway turns round without a jump.

## drawings and paintings

Every project has a hand-drawn illustration of what it does in place of a screenshot. The BQST card is the plugin's actual control face; the careersphere one is the wireframe globe from the app. On hover each one plays a short animation: knobs turn, a chart draws in, a stamp lands. Getting those to look crisp took one non-obvious fix. When a browser animates an element's transform or opacity, it often hands the element to the GPU as a flat texture, and when the animation ends it re-renders the vectors, so the drawing visibly softens and then snaps sharp. The answer is to animate a <span class="gloss-term" data-gloss="A CSS custom property declared with a type (a number, an angle, a length) using @property, which lets the browser interpolate it smoothly like a built-in property.">registered custom property</span> instead, and derive the transform from it. The browser then redraws the vector every frame, so there's nothing to snap back.

Gallery has a painting for every project, and for each song, the about page and the home page's first and last screens. Each is an abstract interpretation of its project, not a picture of it: BQST, a mastering plugin, is someone polishing a table, titled "finishing touches", and Room, where coding agents share one repository, is three painters on one scaffold. They all follow one written description of a style, used word for word every time: a small oil sketch on a card the size of a postcard, thick paint in long strokes, shapes left loose, bare cream paper round the edges. The only thing that changes is a one-line subject. Keeping that line short mattered, because subjects that listed objects and colours came out stiff. Most paintings also have a title written under them, like a label on a gallery wall. This write-up's painting is a figure on a stepladder hanging a row of small paintings, titled "a little to the left".

## the music page

I produce and mix music, so the music page shows more than a play button. Each track has live meters, fed by the <span class="gloss-term" data-gloss="The browser's audio engine. An AnalyserNode taps the signal and hands back its current waveform and frequency content every frame.">Web Audio API</span>. In classic there are four:

![A track playing: waveform, spectrum, stereo scope with correlation meter, and VU](/assets/images/projects/website/music-visualisers.webp)

The **waveform** is the signal itself over the last fraction of a second. The **spectrum** shows where the energy sits from bass to treble. The **stereo scope** (a goniometer) plots left against right: a thin vertical line means mono, a wide cloud means a wide mix, and the bar underneath it is a correlation meter that swings left if the two channels start cancelling each other out. The **VU meter** is a loudness needle with real ballistics: the scale is non-linear so the range where music actually sits gets most of the arc, and the needle is smoothed so it moves like a physical meter instead of jittering with every frame.

Gallery gives each song its own painting and, on a desktop, a stop of its own. Its meters are thin ink lines: the same four, plus five seconds of the song's actual waveform and separate left and right levels. Scroll away from a song that's playing and it fades out with the scroll; the next one waits, paused, until you press play. Its first spectrum had a flaw I should have expected as someone who mixes: the analyser's simplest output stops at a ceiling that a finished mix's bass easily passes, so the bass sat pinned to the top. It now reads full decibel values and tilts the display towards the treble, the way audio analysers usually do, and the bass moves like everything else.

## sound

Classic and gallery have interface sounds, made by <a href="/projects/soundfeel">soundfeel</a>, a library I pulled out of this site. They're off until you press the switch, and there are none on touch devices. Nothing is a recording: every sound is calculated in the browser at the moment it plays. I chose them by ear, from sheets of candidates matched for loudness so that I was comparing character and not volume.

Gallery's are small struck sounds, in three kinds. Pointing at anything you can press gives a quiet detent. Something changing in the page gives an untuned strike. Musical notes mostly mean going somewhere: a link to another section strikes, and the page you arrive at answers with its own chord, played in reverse. Scrolling to a new stop on the home page is a light tick followed by a strike a moment later, like a key turning in a lock. While a song is playing, the interface stays silent.

Two rules came out of tuning them. A press should sound when the button goes down, because that's when you feel it. And one sound must never swallow another. A sound played twice in quick succession is softened, so that repeats don't pile up, and the scroll's strike and the menu's strike had been given the same name: a menu press just after scrolling came out quiet. They have separate names now.

## the widgets

Most of my write-ups have something to play with: a drive knob that bends a saturation curve, a limit order book you step through one order at a time, a risk gate you can try to sneak an order past. There are more than twenty of them, and each has to work in all four themes.

The trick is splitting every widget into two layers. The drawing and the maths are pure functions: given a canvas, the data and a palette, draw the chart. They know nothing about themes. Each theme supplies only its own parts: the colours, how sharp its canvases should be (blueprint renders at double resolution because its panels sit inside a 3D scene), and where the data file lives. Gallery doesn't even list its colours: it reads them from the page's own CSS, again whenever you switch between light and dark. Its palette has only two tones that stand clearly apart, so its charts also tell series apart by dashes and fills.

Because the drawing code is shared, it can be tested in a way that screenshots can't. A <span class="gloss-term" data-gloss="A fake canvas that records every drawing call (moveTo, lineTo, fillRect and so on) instead of drawing pixels, so two renders can be compared call by call.">recording canvas</span> captures every drawing call a chart makes, and parity tests replay each chart against a recording of what it drew before: the same shapes in the same order, the same colours, fonts and line widths. If a change makes a chart drift, a test fails before anyone sees it. That's how gallery's dashes and fills went in as optional parts of the palette without changing a single call in the other three themes.

The older widgets, for BQST, the chord monitor and the quant research, used to carry a copy of their interaction code per theme, so every fix had to land twice. They now use the same shared modules as the newer ones, and each theme's widget file is just wiring: a couple of hundred lines where there used to be more than two thousand.

## testing and shipping

The site has more than 900 unit tests and more than 500 browser tests. The unit tests cover the logic that's easy to get subtly wrong: audio analysis, the matching engine behind the order-book widget, theme path mapping, and the chart parity checks. The browser tests drive real pages in <span class="gloss-term" data-gloss="A tool that controls a real browser from a script, so tests can click, scroll and measure pages the way a visitor would.">Playwright</span> at desktop and phone sizes: no horizontal overflow, 44-pixel touch targets, readable text sizes, the phone home fitting on one screen, reduced motion respected, themes linking to the same page. The sound tests never listen: they read a log of which sound was asked for and check it against what should play.

Deploying is a GitHub Actions workflow that builds everything from a clean checkout and publishes it to GitHub Pages. Building from a clean checkout caught me out once: my working copy had an unfinished experiment in it that didn't build, so a local build told me nothing about what production would do. Now every release is verified from a fresh copy of the branch first, the same way the deploy sees it.

A lot of this site was built with AI coding agents, and the way I use them has changed a lot since the first version. I now work like a lead with a small team. I plan and review with Claude Code, and hand self-contained jobs (a mobile accessibility pass, moving a theme to new routes, a read-only audit of whether the site was ready to launch) to Codex agents running in parallel. They coordinate through Room, a tool I built so agents can see what the others are changing. The judgement stays mine: every visual call on this site went back and forth with me looking at it in a browser, and nothing ships without the tests and my own review.

## what stuck with me

**Define everything once.** Four themes only stayed maintainable because content, drawing code and colour were each defined once from the start. The one place where that wasn't true, the duplicated widget code, is exactly where the bugs came from.

**Let the browser do what only it knows.** Gallery's scrolling works best where my code does least: the browser scrolls and snaps, and the script only reads where the page is. Every time I tried to second-guess the scroll, it got worse.

**When motion feels off, check when things update.** Nearly every time something felt slightly off, the frame rate was fine. The problem was when things updated: a meter reading a clock that ticks in uneven chunks, a knob moving before its chart, a texture snapping sharp after an animation. Measuring first found each one faster than guessing would have.

**Taste is a loop you have to close yourself.** The agents made building fast. Knowing that a fade was a little laggy, that a sound came a beat too late, or that a periwinkle square was in the wrong cell, still came from looking, listening and caring.
