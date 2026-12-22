// @ts-nocheck -- a template: its imports resolve only once tools/record-render-goldens.sh has copied it beside the base renderers.
// Copied by tools/record-render-goldens.sh next to the renderers it has taken from the base commit, and run there
// once: it records `render-goldens-current.json` from THOSE renderers, not from the working tree's.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createRecordingCanvas, digest } from './ctx-recorder.js';
import { currentCases } from '../__fixtures__/current-cases';
import * as themes from './themes';
import * as bqst from './bqst-render';
import * as qla from './qla-render';
import * as qlf from './qlf-render';
import * as qla2 from './qla2-render';
import * as qls from './qls-render';
import * as quant from './quant';
import * as lob from './qls-lob';

it('records the current goldens from the base renderers', () => {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [name, { palette, cases }] of Object.entries(currentCases({ themes, bqst, qla, qlf, qla2, qls, quant, lob } as never))) {
    out[name] = {};
    for (const [key, { w, draw }] of Object.entries(cases)) {
      const { canvas, ...rec } = createRecordingCanvas(w);
      draw(canvas.getContext(), palette);
      const { styles: _, ...kept } = digest(rec); // hashes and counts; the style census is left out to keep it small
      out[name][key] = kept;
    }
  }
  writeFileSync(process.env.GOLDENS_OUT!, `${JSON.stringify({ base: process.env.GOLDENS_BASE, cases: out }, null, 1)}\n`);
});
