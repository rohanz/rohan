#!/usr/bin/env python3
"""BQST's transfer curves and Bloom's harmonic levels, measured from the plugin itself.

Renders the real processor through the `BqstRender` command-line tool (built
from the plugin's tests/bqst_render.cpp) and writes the data the article's
charts (src/lib/visuals/bqst-render.ts) interpolate:

  src/lib/visuals/bqst-transfer.json          Cream, Grit and Bloom transfer curves
  src/lib/visuals/bqst-bloom-harmonics.json   Bloom's harmonic levels

Bloom (BQST 1.4.0's valve-style saturation) is a circuit simulation with large
tables and is not ported to TypeScript; Cream and Grit harmonics come from the
ports in bqst-sat.ts and the Hybrid Grit table instead.

Settings throughout: a 176.4 kHz session (the TS port's core rate) with
oversampling Off, so the saturation runs at that rate with no oversampling
filters; both sides' Drive set; EQ flat, Mix 100%, Input 0 dB, Vintage off,
Autogain off (every mode is then unity gain for small signals). Cream and Grit
are the SatType choices with Bloom off; Bloom is satTube=1. Grit is the
plugin's own Grit, whatever blend of algorithms that is.

Transfer: every mode drawn the same way. A 1 kHz, 1.5-peak sine (the chart's
full input sweep) runs for 3 s; over its last few cycles the rising and falling
samples are each interpolated onto an even input grid, and the curve stored is
their mean. The largest rise/fall gap per mode is printed, so it is known how
much the mean hides.

Harmonics: a 0.55-peak sine (TONE_AMPLITUDE), 3 s of settling (Bloom has a
slow, roughly 1 s component at high drive), then a Hann-windowed DFT over a
whole number of cycles of a tone nudged onto an exact bin; harmonics 2-10 in
dB relative to the fundamental, as `tools/measure_bqst_grit_harmonics.py` does.

After a change to the plugin, rebuild BqstRender and rerun:

  uv run --no-project --with numpy --with soundfile python \
      tools/measure_bqst_curves.py path/to/BqstRender [--validate]

--validate measures Cream's harmonics the same way and compares them with the
TS port (bundled with the repo's esbuild and run in node), to check the method.
"""
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
OUT_TRANSFER = ROOT / "src/lib/visuals/bqst-transfer.json"
OUT_HARMONICS = ROOT / "src/lib/visuals/bqst-bloom-harmonics.json"

FS = 176400          # = SAT_RATE in bqst-sat.ts
SETTLE_S = 3.0
MODES = ["cream", "grit", "bloom"]

AMPLITUDE = 0.55     # = TONE_AMPLITUDE
HARMONICS = list(range(2, 11))
WINDOW_S = 0.25
FLOOR_DB = -90.0     # below the chart's -84 dB floor; also stands in for -inf (drive 0 is an exact bypass)

TRACE_HZ = 1000.0
TRACE_PEAK = 1.5     # the transfer chart's input axis runs -1.5..+1.5
TRACE_CYCLES = 5     # 5 cycles of 1 kHz = 882 samples
TRACE_POINTS = 121   # every 0.025 of input

# Drive (the parameter snaps to 0.1 dB): Bloom's harmonics swing through nulls
# within tenths of a dB, so harmonics take every 0.2 dB; curves every 0.5 dB.
DRIVES = [round(0.2 * i, 1) for i in range(91)]
TRACE_DRIVES = [0.5 * i for i in range(37)]
# Test tone: the chart's 40 Hz-5 kHz slider, every octave, plus 5 kHz. Bloom
# varies little with the tone (within about 1.5 dB of octave interpolation).
TONES = [40.0 * 2 ** i for i in range(7)] + [5000.0]

BASE = ["osRealtime=Off", "autoGain=0", "inputTrim=0", "vintage=0", "aMix=100", "bMix=100"]


def render(tool, x, params):
    """Run x (mono) through the plugin; returns the left channel, latency-aligned."""
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp, "in.wav"), Path(tmp, "out.wav")
        sf.write(src, x.astype(np.float32), FS, subtype="FLOAT")
        subprocess.run([tool, str(src), str(dst), *BASE, *params], check=True, capture_output=True)
        return sf.read(dst, dtype="float64")[0][:, 0]


def mode_params(mode, drive):
    kind = ["satTube=1"] if mode == "bloom" else ["satTube=0", f"aSatType={mode.title()}", f"bSatType={mode.title()}"]
    return kind + [f"aDrive={drive}", f"bDrive={drive}"]


def harmonics_db(tool, mode, drive, tone_hz):
    cycles = max(8, round(tone_hz * WINDOW_S))
    n = round(cycles * FS / tone_hz)
    settle = round(SETTLE_S * FS)
    t = np.arange(settle + n)
    x = AMPLITUDE * np.sin(2 * np.pi * cycles * t / n)
    y = render(tool, x, mode_params(mode, drive))[settle:]
    spectrum = np.fft.rfft(y * np.hanning(n + 1)[:n])  # periodic Hann
    mags = np.abs(spectrum[[k * cycles for k in [1] + HARMONICS]])
    return [max(FLOOR_DB, 20 * np.log10(m / mags[0])) if m > 0 else FLOOR_DB for m in mags[1:]]


def transfer(tool, mode, drive):
    """Steady-state output against input: (mean of rising and falling halves, their largest gap)."""
    t = np.arange(round(SETTLE_S * FS))
    phase = 2 * np.pi * TRACE_HZ * t / FS
    x = TRACE_PEAK * np.sin(phase)
    y = render(tool, x, mode_params(mode, drive))
    last = slice(-round(TRACE_CYCLES * FS / TRACE_HZ), None)
    xs, ys, rising = x[last], y[last], np.cos(phase[last]) > 0
    grid = np.linspace(-TRACE_PEAK, TRACE_PEAK, TRACE_POINTS)

    def branch(mask):
        order = np.argsort(xs[mask])
        return np.interp(grid, xs[mask][order], ys[mask][order])

    rise, fall = branch(rising), branch(~rising)
    return (rise + fall) / 2, float(np.abs(rise - fall).max())


def ts_reference(points):
    """toneHarmonicsDb from the TS port, for the given (type, drive, tone) points."""
    entry = ROOT / "src/lib/visuals/bqst-sat.ts"
    script = (
        f"import {{ toneHarmonicsDb }} from {json.dumps(str(entry))};\n"
        f"const pts = {json.dumps(points)};\n"
        f"console.log(JSON.stringify(pts.map(([t, d, f]) => toneHarmonicsDb(t, d, f, {HARMONICS}))));\n"
    )
    bundle = subprocess.run(
        [str(ROOT / "node_modules/.bin/esbuild"), "--bundle", "--format=esm", "--platform=node", "--loader=ts"],
        input=script, capture_output=True, text=True, check=True, cwd=ROOT,
    ).stdout
    out = subprocess.run(["node", "--input-type=module"], input=bundle, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def validate(tool):
    points = [(d, f) for d in (1, 3, 6, 9, 12, 15, 18) for f in (40, 100, 315, 1000, 3000, 5000)]
    ref = ts_reference([("cream", d, f) for d, f in points])
    with ThreadPoolExecutor() as pool:
        measured = list(pool.map(lambda p: harmonics_db(tool, "cream", *p), points))
    worst = {-60: 0.0, -84: 0.0}
    print("Cream, plugin vs TS port, max |dB diff| over harmonics above -60 / -84 dB:")
    for (d, f), m, r in zip(points, measured, ref):
        row = {}
        for floor in worst:
            errs = [abs(a - b) for a, b in zip(m, r) if max(a, b) > floor]
            row[floor] = max(errs) if errs else 0.0
            worst[floor] = max(worst[floor], row[floor])
        print(f"  drive {d:4.1f} dB  tone {f:6.0f} Hz  {row[-60]:6.3f} / {row[-84]:6.3f} dB"
              f"   (H2 plugin {m[0]:7.2f}, TS {r[0]:7.2f}; H3 plugin {m[1]:7.2f}, TS {r[1]:7.2f})")
    print(f"  worst: {worst[-60]:.3f} dB above -60 dB, {worst[-84]:.3f} dB above -84 dB")


def write(path, data):
    path.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"wrote {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.1f} KB)")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit("usage: measure_bqst_curves.py path/to/BqstRender [--validate]")
    tool = args[0]
    if "--validate" in sys.argv:
        validate(tool)
        return
    settings = ("EQ flat, Mix 100%, Vintage off, Autogain off, input 0 dB, "
                "oversampling Off at a 176.4 kHz session (the TS port's core rate)")
    with ThreadPoolExecutor() as pool:
        curves = {m: list(pool.map(lambda d: transfer(tool, m, d), TRACE_DRIVES)) for m in MODES}
        grid = [(d, f) for d in DRIVES for f in TONES]
        levels = list(pool.map(lambda p: harmonics_db(tool, "bloom", *p), grid))

    for m in MODES:
        gaps = [g for _, g in curves[m]]
        worst = int(np.argmax(gaps))
        print(f"{m}: largest rise/fall gap {gaps[worst]:.3f} (drive {TRACE_DRIVES[worst]} dB)")

    # Thousandths of output and tenths of a dB keep the files small.
    write(OUT_TRANSFER, {
        "source": "BQST 1.4.0, rendered through the plugin's BqstRender tool by tools/measure_bqst_curves.py",
        "settings": settings,
        "notes": "curves[mode][drive] in thousandths of output on `input`: a 1 kHz, 1.5-peak sine after 3 s, "
                 "the mean of its rising and falling halves over the last 5 cycles.",
        "toneHz": TRACE_HZ,
        "peak": TRACE_PEAK,
        "driveDb": TRACE_DRIVES,
        "input": [round(v, 4) for v in np.linspace(-TRACE_PEAK, TRACE_PEAK, TRACE_POINTS)],
        "curves": {m: [[round(1000 * v) for v in c] for c, _ in curves[m]] for m in MODES},
    })
    table = [[[round(10 * v) for v in levels[i * len(TONES) + j]] for j in range(len(TONES))] for i in range(len(DRIVES))]
    write(OUT_HARMONICS, {
        "source": "BQST 1.4.0 Bloom, rendered through the plugin's BqstRender tool by tools/measure_bqst_curves.py",
        "settings": "Bloom on, " + settings,
        "notes": "levels[drive][tone][harmonic] in tenths of a dB: harmonics 2-10 of a 0.55-peak sine relative to the "
                 "fundamental, Hann-windowed DFT over a whole number of cycles after 3 s of settling, clamped at -90 dB.",
        "rate": FS,
        "amplitude": AMPLITUDE,
        "harmonics": HARMONICS,
        "driveDb": DRIVES,
        "toneHz": TONES,
        "levels": table,
    })


if __name__ == "__main__":
    main()
