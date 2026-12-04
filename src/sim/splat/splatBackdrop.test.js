/**
 * The Combined_Mode backdrop (canvas-first-ui task 23.5; design §24
 * "Combined view and the default"): the Density_Mode display mapping at a
 * reduced opacity and desaturated, subordinate to the lobes: its opacity
 * stays below the lobe body's fill, and every lobe edge keeps the WCAG 2.1
 * non-text contrast of 3:1 against the brightest backdrop pixel, on both
 * paths, both phases, any partial charge and the four vision types.
 * **Validates: Requirements 31.14, 31.20**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKDROP,
  BACKDROP_TONE_WGSL,
  backdropAlpha,
  backdropRecords,
  desaturate,
} from '#sim/splat/splatBackdrop.js';
import { DISPLAY, silhouette } from '#sim/splat/splatDisplay.js';
import { TONE_WGSL } from '#sim/splat/splatShaders.js';
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { BACKGROUND, CVD, contrast, over, simulate } from '#sim/splat/splatPalette.js';
import { PHASE_TINT_MAX, cloudColour, phaseColour } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE as S, lighten, lobeFill } from '#sim/splat/splatLobeStyle.js';
import { lobeTone } from '#sim/splat/splatLobeTone.js';
import { SPLAT_ELEMENTS } from '#sim/splat/splatElements.js';

/** @type {('normal' | keyof typeof CVD)[]} */
const KINDS = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];
const LEVELS = Array.from({ length: 201 }, (_, i) => i * 0.02);
const sat = (/** @type {number[]} */ c) => Math.max(...c) - Math.min(...c);

test('the backdrop is the Density_Mode silhouette at a reduced opacity, below the lobe fill', () => {
  assert.ok(BACKDROP.alpha > 0 && BACKDROP.alpha < S.fill, `${BACKDROP.alpha} < fill ${S.fill}`);
  assert.ok(BACKDROP.desat > 0 && BACKDROP.desat < 1);
  const body = Math.min(...LEVELS.filter((m) => m >= S.iso + S.soft).map((m) => lobeFill(m)));
  for (const n of LEVELS) {
    assert.ok(Math.abs(backdropAlpha(n) - BACKDROP.alpha * silhouette(n)) < 1e-12);
    assert.ok(backdropAlpha(n) <= BACKDROP.alpha + 1e-12, `n ${n}`);
    assert.ok(backdropAlpha(n) < body, `n ${n}: under the lobe body's ${body.toFixed(2)}`);
  }
  assert.ok(Math.abs(backdropAlpha(1) - BACKDROP.alpha * DISPLAY.top) < 1e-12, 'at an atom’s peak');
  assert.equal(backdropAlpha(DISPLAY.fade), 0, 'it ends where Density_Mode ends');
  assert.ok(
    BACKDROP_TONE_WGSL.includes(`* ${BACKDROP.alpha.toFixed(8)};`),
    'the WebGPU tone at alpha',
  );
  assert.ok(TONE_WGSL.includes('* 1.00000000;'), 'Density_Mode keeps its full opacity');
});

test('the backdrop colour is desaturated, its luma kept, on the records both paths draw', () => {
  for (const e of SPLAT_ELEMENTS) {
    const c = cloudColour(e.rgb, 0);
    const d = desaturate(c);
    const luma = (/** @type {number[]} */ x) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
    assert.ok(Math.abs(luma(d) - luma(c)) < 1e-9, e.symbol);
    assert.ok(Math.abs(sat(d) - (1 - BACKDROP.desat) * sat(c)) < 1e-9, e.symbol);
  }
  const data = new Float32Array(3 * INST_FLOATS).map((_, i) => (i % INST_FLOATS) / 16);
  const before = Float32Array.from(data);
  backdropRecords(data, 2);
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < INST_FLOATS; k++) {
      const [i, want] = [r * INST_FLOATS + k, before[r * INST_FLOATS + k]];
      if (r < 2 && k >= 8 && k <= 10) {
        const c = [8, 9, 10].map((o) => before[r * INST_FLOATS + o]);
        assert.ok(Math.abs(data[i] - desaturate(c)[k - 8]) < 1e-6, `record ${r} colour ${k}`);
      } else assert.equal(data[i], want, `record ${r} float ${k} untouched`);
    }
});

test('every lobe edge holds ≥ 3:1 against the brightest backdrop, on both paths, under each deficiency', () => {
  for (const e of SPLAT_ELEMENTS)
    for (const q0 of [-1, 0, 1]) {
      // The brightest backdrop pixel: the cloud colour at full value, at the backdrop's top opacity.
      const B = over(desaturate(cloudColour(e.rgb, q0)), BACKDROP.alpha, BACKGROUND);
      for (let q = -1.5; q <= 1.5; q += 0.25)
        for (const s of [1, -1]) {
          const c = phaseColour(s, q);
          // The Canvas stroke's outer half: the rim's peak over the backdrop alone.
          const lit = lighten(
            c.map((v) => v / 255),
            S.rimLight,
          ).map((v) => 255 * v);
          const bare = over(lit, S.rim, B);
          // The WebGPU iso line (the rim over half the fill, the dimmest shade and value), its
          // premultiplied texel over the backdrop blended under it.
          const tex = [lobeFill(S.iso), S.rim];
          const l = s > 0 ? [tex[0], 0, tex[1], 0] : [0, tex[0], 0, tex[1]];
          const tau = -PHASE_TINT_MAX * Math.max(-1, Math.min(1, q));
          const p = lobeTone(l, [tau, 0.25, 0.28, 1], [0, 0, 0, 0]).rgba;
          const gpu = [0, 1, 2].map((i) => 255 * p[i] + B[i] * (1 - p[3]));
          for (const k of KINDS)
            for (const edge of [bare, gpu]) {
              const r = contrast(simulate(edge, k), simulate(B, k));
              assert.ok(r >= 3, `${e.symbol} q ${q0}, phase ${s} q ${q}, ${k}: ${r.toFixed(2)}:1`);
            }
        }
    }
});
