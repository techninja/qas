/**
 * The Orbitals_Mode phase palette (canvas-first-ui task 23.3; design §24
 * "Contrast and colour for attention"): the + and − phases differ in hue
 * and in luminance under normal vision and under the Machado–Oliveira–
 * Fernandes (2009) simulations of protanopia, deuteranopia and tritanopia,
 * at any partial charge (the tint keeps each phase's luminance); and every
 * lobe edge, as either path draws it, holds the WCAG 2.1 non-text contrast
 * of 3:1 against the #050811 background, the − phase's double rim included.
 * **Validates: Requirements 31.12, 31.13, 31.14**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKGROUND,
  CVD,
  contrast,
  deltaE,
  luminance,
  matchLuminance,
  simulate,
} from '#sim/splat/splatPalette.js';
import { PHASE_MINUS, PHASE_PLUS, PHASE_TINT_MAX, phaseColour } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE as S, edgeColour, lobeFill } from '#sim/splat/splatLobeStyle.js';
import { lobeTone } from '#sim/splat/splatLobeTone.js';

/** @type {('normal' | keyof typeof CVD)[]} */
const KINDS = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];
const GRID = Array.from({ length: 61 }, (_, i) => -1.5 + i * 0.05);
/** Hue (degrees) of an sRGB colour. @param {number[]} c */
const hue = ([r, g, b]) => {
  const [mx, mn] = [Math.max(r, g, b), Math.min(r, g, b)];
  const h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); // prettier-ignore
  return (60 * h + 360) % 360;
};
/** A premultiplied tone texel (0–1) over the background, sRGB 0–255. @param {number[]} p */
const onBg = (p) => [0, 1, 2].map((i) => 255 * p[i] + BACKGROUND[i] * (1 - p[3]));

test('the WCAG and CVD helpers: 21:1 for white on black, greys kept, a protan sees red darker', () => {
  assert.ok(Math.abs(contrast([255, 255, 255], [0, 0, 0]) - 21) < 1e-9);
  assert.ok(Math.abs(luminance(BACKGROUND) - 0.0025) < 2e-4, 'the #050811 background');
  for (const k of KINDS)
    for (const v of [0, 64, 128, 255])
      simulate([v, v, v], k).forEach((c) => assert.ok(Math.abs(c - v) < 0.05, `${k} grey ${v}`));
  assert.ok(luminance(simulate([255, 0, 0], 'protanopia')) < 0.6 * luminance([255, 0, 0]));
  assert.ok(deltaE([255, 0, 0], [0, 128, 0]) > 4 * deltaE(...[[255, 0, 0], [0, 128, 0]].map((c) => simulate(c, 'deuteranopia'))), 'red–green collapses'); // prettier-ignore
  const m = matchLuminance([0, 96, 255], PHASE_PLUS);
  assert.ok(Math.abs(luminance(m) - luminance(PHASE_PLUS)) < 1e-6 && m[2] > m[0], 'hue kept');
});

test('the phases differ in hue and luminance, normal and under each simulated deficiency', () => {
  assert.ok(hue([...PHASE_PLUS]) > 30 && hue([...PHASE_PLUS]) < 50, 'the Okabe–Ito orange hue');
  assert.ok(hue([...PHASE_MINUS]) > 195 && hue([...PHASE_MINUS]) < 215, 'the Okabe–Ito blue hue');
  for (const k of KINDS) {
    const [p, m] = [simulate(PHASE_PLUS, k), simulate(PHASE_MINUS, k)];
    assert.ok(contrast(p, m) >= 1.7, `${k}: luminance ${contrast(p, m).toFixed(2)}:1`);
    assert.ok(luminance(p) > luminance(m), `${k}: + is the lighter phase`);
    assert.ok(deltaE(p, m) >= 60, `${k}: ΔE ${deltaE(p, m).toFixed(1)}`);
  }
  assert.ok(contrast(PHASE_PLUS, PHASE_MINUS) >= 2, 'normal vision: at least 2:1');
});

test('at any partial charge the tinted phases keep their separation; the tint stays subtle', () => {
  for (const q of [...GRID, NaN])
    for (const k of KINDS) {
      const [p, m] = [simulate(phaseColour(1, q), k), simulate(phaseColour(-1, q), k)];
      assert.ok(contrast(p, m) >= 1.6, `${k} at q ${q}: ${contrast(p, m).toFixed(2)}:1`);
      assert.ok(deltaE(p, m) >= 50, `${k} at q ${q}: ΔE ${deltaE(p, m).toFixed(1)}`);
    }
  assert.equal(PHASE_TINT_MAX, 0.25);
  for (const [s, base] of /** @type {const} */ ([
    [1, PHASE_PLUS],
    [-1, PHASE_MINUS],
  ]))
    for (const q of [-1, 1]) {
      const c = phaseColour(s, q);
      const dE = deltaE(c, base);
      assert.ok(dE > 5 && dE < 30, `phase ${s} at q ${q}: ΔE ${dE.toFixed(1)} from its base`);
      assert.ok(
        Math.abs(hue(c) - hue([...base])) < 25,
        `phase ${s} at q ${q} keeps its hue family`,
      );
    }
});

test('each lobe edge holds ≥ 3:1 against the background, on both paths and under each deficiency', () => {
  for (const q of [-1, 0, 1])
    for (const s of [1, -1]) {
      const c = phaseColour(s, q);
      // The faintest edge: the rim's peak over nothing (the Canvas stroke's outer half).
      const bare = edgeColour(c);
      // The WebGPU iso line: the rim at its peak over half the fill (the edge's smoothstep), on
      // the dark side (shade 0.5) of the dimmest atom (value 0.5), its charge tint τ.
      const tex = [lobeFill(S.iso), S.rim];
      const l = s > 0 ? [tex[0], 0, tex[1], 0] : [0, tex[0], 0, tex[1]];
      const gpu = onBg(lobeTone(l, [-PHASE_TINT_MAX * q, 0.25, 0.28, 1], [0, 0, 0, 0]).rgba);
      for (const k of KINDS)
        for (const e of [bare, gpu]) {
          const r = contrast(simulate(e, k), simulate(BACKGROUND, k));
          assert.ok(r >= 3, `phase ${s}, q ${q}, ${k}: ${r.toFixed(2)}:1`);
        }
    }
});

test('the − phase’s inner rim line reads against its own body', () => {
  // A pixel inside an owning − body (shade 0.8), with and without the inner line over it.
  const body = (/** @type {number} */ rim) =>
    onBg(lobeTone([0.8, 0.7, 0, rim], [0, 0.8, 0, 1], [1, 0.8, 0.05, 1]).rgba);
  const r = contrast(body(S.rim), body(0));
  assert.ok(r >= 1.5, `the double line against the − body: ${r.toFixed(2)}:1`);
  assert.ok(S.rimGap >= 2 * S.rimPx + 1, 'a visible gap between the two lines');
});
