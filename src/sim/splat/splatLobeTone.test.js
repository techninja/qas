/**
 * The phase-tie rule of the Orbitals_Mode lobes on both paths (canvas-first-ui
 * task 23.3; design §24 "Contrast and colour for attention"), through the CPU
 * references: the lobe fragment (`lobeColumn`, `lobeFill`, `lobeRim`,
 * `lobeRimMinus`, `lobeNormal`, `lobeShade`) blended as WebGPU blends its
 * three targets, then the tone pass (`lobeTone`); and the Canvas fallback's
 * compositing order (the W3C formulas on one pixel's stack) over the parts'
 * silhouettes (`createOutline`). Inside an owning − body only the − phase
 * draws, so both phases of a lone C, O or Cl p orbital read whole on both
 * paths (on WebGPU the 2s or 3s shell used to leave only a cap of the −
 * lobe); a + body beats a − halo; and a body pixel draws one phase's colour,
 * never a mix of the two.
 * **Validates: Requirements 31.4, 31.12, 31.13**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLobeInstances, LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import { lobeColumn } from '#sim/splat/splatLobePack.js';
import { LOBE_STYLE as S, lobeFill, lobeRim, lobeRimMinus, ownsBody, rimGapPx, smoothstep } from '#sim/splat/splatLobeStyle.js'; // prettier-ignore
import { LOBE_LIGHT, lobeNormal, lobeShade } from '#sim/splat/splatLobeShade.js';
import { HALO_BLEND, LOBE_TONE_WGSL, OWN_RAMP, lobeTone } from '#sim/splat/splatLobeTone.js';
import { LOBE_WGSL } from '#sim/splat/splatLobeShaders.js';
import { createOutline } from '#sim/splat/splatCanvasLobeShape.js';
import { CONTOUR_RAYS } from '#sim/splat/splatLobeContour.js';
import { PHASE_MINUS, PHASE_PLUS } from '#sim/splat/splatCharge.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const SIZE = 400;
const C = [1000, 600, 0];
const view = { xf: viewTransform({ width: SIZE, height: SIZE }, { ppm: 1.25, box: [2000, 1200, 600], focus: C }), radius: Infinity }; // prettier-ignore
/** A lone neutral atom at the view centre. @param {string} sym */
function lone(sym) {
  const A = new Float64Array(ATOM_STRIDE);
  A.set([1, EL_SYMBOLS.indexOf(sym), 1, 0, ...C, 0, 0, 0, NaN]);
  return { nAtoms: 1, atoms: A, nBonds: 0, bonds: new Float64Array(0) };
}
/** WebGPU's three targets at pixel (x, y): every part's fragment, blended add / max / max. */
function texels(r, x, y) {
  const [t, l, q] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  const parts = [];
  for (let i = 0; i < r.count; i++) {
    const d = r.data.subarray(i * LOBE_FLOATS, (i + 1) * LOBE_FLOATS);
    const { n, gx, gy } = lobeColumn(r.gauss, d[16], d[17], x, y);
    const gl = Math.hypot(gx, gy);
    const [keep, blur, minus] = [d[7], d[12], d[11] < 0];
    const ew = Math.max(S.soft + S.blurSoft * blur, gl);
    const inside = smoothstep(S.iso - ew, S.iso + ew, n);
    const fill = lobeFill(n, keep, blur, gl);
    const sd = (n - S.iso) / Math.max(gl, 1e-6);
    const rimOf = minus ? lobeRimMinus(sd, rimGapPx(d[18]), keep, blur) : lobeRim(sd, keep, blur);
    const rim = d[6] > S.iso ? rimOf : 0;
    parts.push({ n, minus, own: ownsBody(d[11], keep) && d[6] > S.iso });
    if (fill <= 0 && rim <= 0) continue;
    const { shade, glint } = lobeShade(lobeNormal(gx, gy, n, d[18]), inside);
    const tau = d[13] - d[14];
    const w = keep * 2 ** (LOBE_LIGHT.sharp * (Math.min(n, 1.5) - 1));
    [w * tau, w * shade * d[32], w * glint, w].forEach((v, k) => (t[k] += v));
    (minus ? [0, fill, 0, rim] : [fill, 0, rim, 0]).forEach((v, k) => (l[k] = Math.max(l[k], v)));
    if (parts.at(-1)?.own)
      [inside, shade * d[32], glint, tau + 1].forEach((v, k) => (q[k] = Math.max(q[k], v)));
  }
  return { l, t, q, parts };
}
/** Whether (x, y) lies inside the closed polygon `p`. @param {Float32Array} p */
function inPoly(p, x, y) {
  let inside = false;
  for (let i = 0, j = CONTOUR_RAYS - 1; i < CONTOUR_RAYS; j = i++) {
    const [xi, yi, xj, yj] = [p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The Canvas path's silhouettes of the records: per part its iso polygon (or null). */
function polygons(r) {
  const { pts, outline } = createOutline();
  return Array.from({ length: r.count }, (_, i) => {
    const b = i * LOBE_FLOATS;
    return r.data[b + 6] > S.iso && outline(r.data, b, S.iso) ? Float32Array.from(pts) : null;
  });
}
const hueOf = ([r, g, b]) => {
  const [mx, mn] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (mx - mn < 1e-3) return NaN;
  const h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); // prettier-ignore
  return (60 * h + 360) % 360;
};
const HUE = { 1: hueOf([...PHASE_PLUS]), [-1]: hueOf([...PHASE_MINUS]) };
const dHue = (/** @type {number} */ a, /** @type {number} */ b) =>
  Math.abs(((a - b + 540) % 360) - 180);

test('the rule at one pixel: an owning − body draws over a denser + body, a + body over a − halo', () => {
  const t = [0, 0.9, 0.1, 1];
  // − body (own) over the 2s shell's + body and its rim: the − fill, its own shade, no + rim.
  const a = lobeTone([0.82, 0.6, S.rim, 0], t, [1, 0.7, 0.05, 1]);
  const b = lobeTone([0.82, 0.6, 0, 0], t, [1, 0.7, 0.05, 1]);
  assert.equal(a.phase, -1);
  assert.ok(Math.abs(a.rgba[3] - 0.6) < 1e-9, 'the − fill');
  assert.deepEqual(a.rgba, b.rgba, 'a + rim inside an owning − body is hidden');
  const want = PHASE_MINUS.map((c) => (c / 255) * 0.7 * 0.95 + 0.05);
  a.rgba.slice(0, 3).forEach((v, i) => assert.ok(Math.abs(v / 0.6 - want[i]) < 1e-9, 'pure −'));
  // A + body with a − halo: the + phase, unmixed.
  const c = lobeTone([0.7, 0.1, 0, 0], t, [0, 0, 0, 0]);
  assert.equal(c.phase, 1);
  const p = PHASE_PLUS.map((v) => Math.min(1, (v / 255) * 0.9 * 0.9 + 0.1));
  c.rgba.slice(0, 3).forEach((v, i) => assert.ok(Math.abs(v / 0.7 - p[i]) < 1e-9, 'pure +'));
  // A − body that does not own (out of focus) loses to a larger + fill; two halos blend.
  assert.equal(lobeTone([0.5, 0.3, 0, 0], t, [0, 0, 0, 0]).phase, 1);
  const g = lobeTone([0.06, 0.03, 0, 0], t, [0, 0, 0, 0]);
  const pureB = (PHASE_PLUS[2] / 255) * 0.9 * 0.9 + 0.1;
  assert.ok(g.phase === 1 && g.rgba[2] / g.rgba[3] > pureB + 0.1, 'the faint glow blends');
});

test('the WGSL carries the rule: three lobe targets, the ownership ramp, the double rim', () => {
  assert.match(LOBE_WGSL, /@location\(2\) minus: vec4f/);
  assert.match(LOBE_WGSL, /const RIM_GAP = /);
  assert.match(LOBE_WGSL, /keep >= OWN_KEEP/);
  assert.match(LOBE_TONE_WGSL, /@binding\(2\) var minus/);
  assert.ok(LOBE_TONE_WGSL.includes(`smoothstep(${OWN_RAMP[0].toFixed(8)}, ${OWN_RAMP[1].toFixed(8)}, q.r)`)); // prettier-ignore
  assert.ok(ownsBody(-1, 1) && !ownsBody(-1, S.ownKeep - 0.01) && !ownsBody(1, 1));
});

for (const sym of ['C', 'O', 'Cl'])
  test(`lone ${sym}: the − p lobes draw whole and alike on both paths; body pixels are one phase`, () => {
    const r = buildLobeInstances(lone(sym), view);
    const polys = polygons(r);
    const owning = polys.map((p, i) => (p && ownsBody(r.data[i * LOBE_FLOATS + 11], r.data[i * LOBE_FLOATS + 7]) ? p : null)); // prettier-ignore
    assert.ok(owning.some(Boolean), 'a side-on p orbital has an owning − part');
    let [sil, silMinus, silMax, gpuMinus, cvMinus, both, body, pure] = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let y = 0; y < SIZE; y += 2)
      for (let x = 0; x < SIZE; x += 2) {
        const { l, t, q, parts } = texels(r, x, y);
        const tone = lobeTone(l, t, q);
        // The − silhouettes (owning parts, clear of their 1 px edge), on the WebGPU reference.
        if (parts.some((p) => p.own && p.n > S.iso + 0.05)) {
          sil++;
          silMinus += tone.phase < 0 ? 1 : 0;
          silMax += lobeTone(l, t, [0, 0, 0, 0]).phase < 0 ? 1 : 0; // the larger fill alone
        }
        const g = tone.own >= 0.5;
        const cv = owning.some((p) => p && inPoly(p, x, y));
        [gpuMinus, cvMinus, both] = [gpuMinus + +g, cvMinus + +cv, both + +(g && cv)];
        // Body pixels clear of the rims and the ownership edge: the hue of one phase.
        const a = tone.rgba[3];
        if (Math.max(l[0], l[1]) < HALO_BLEND[1] || l[2] > 0.01 || l[3] > 0.01) continue;
        if (tone.own > 0.02 && tone.own < 0.98) continue;
        body++;
        const h = hueOf(tone.rgba.slice(0, 3).map((v) => v / a));
        if (Number.isNaN(h) || dHue(h, HUE[tone.phase]) < 12) pure++;
      }
    assert.ok(silMinus / sil >= 0.99, `${sym}: − over ${((100 * silMinus) / sil).toFixed(1)} % of its lobes`); // prettier-ignore
    assert.ok(silMax / sil < 0.6, `${sym}: by the larger fill alone (task 23.1) only a cap, ${((100 * silMax) / sil).toFixed(1)} %`); // prettier-ignore
    const iou = both / (gpuMinus + cvMinus - both);
    assert.ok(iou >= 0.9, `${sym}: the − regions of the two paths overlap, IoU ${iou.toFixed(3)}`);
    assert.ok(pure / body >= 0.995, `${sym}: ${body - pure} of ${body} body pixels off both phase hues`); // prettier-ignore
  });

/** The W3C compositing of a premultiplied source over a backdrop, per operation. */
const OP = {
  lighten: (s, d) => [...[0, 1, 2].map((i) => s[i] + d[i] - Math.min(s[i] * d[3], d[i] * s[3])), s[3] + d[3] - s[3] * d[3]], // prettier-ignore
  'source-over': (s, d) => s.map((v, i) => v + d[i] * (1 - s[3])),
  'destination-out': (s, d) => d.map((v) => v * (1 - s[3])),
};
const pm = (/** @type {readonly number[]} */ c, /** @type {number} */ a) => [...c.map((v) => (v / 255) * a), a]; // prettier-ignore
const stack = (/** @type {[string, number[]][]} */ ops) => ops.reduce((d, [op, s]) => OP[op](s, d), [0, 0, 0, 0]); // prettier-ignore

test('the Canvas order draws the same rule: one phase per body pixel, never a mix', () => {
  const mask = [0, 0, 0, 1];
  const [plusBody, minusBody] = [pm(PHASE_PLUS, 0.82), pm(PHASE_MINUS, 0.6)];
  const [plusHalo, minusHalo, plusRim] = [pm(PHASE_PLUS, S.glow), pm(PHASE_MINUS, S.glow), pm([251, 219, 131], S.rim)]; // prettier-ignore
  // An owning − body over the + shell: halos, the + cut and body (buffer); the + rim, the − cut and body.
  const own = stack([['lighten', plusHalo], ['lighten', minusHalo], ['destination-out', mask], ['lighten', plusBody], ['source-over', plusRim], ['destination-out', mask], ['source-over', minusBody]]); // prettier-ignore
  own.forEach((v, i) => assert.ok(Math.abs(v - minusBody[i]) < 1e-12, 'only the − body'));
  // A + body over a − halo: the cut leaves no blue under it.
  const plus = stack([['lighten', minusHalo], ['lighten', plusHalo], ['destination-out', mask], ['lighten', plusBody]]); // prettier-ignore
  plus.forEach((v, i) => assert.ok(Math.abs(v - plusBody[i]) < 1e-12, 'only the + body'));
  // Without the cut (task 23.1), `lighten` tinted the + body by the − halo.
  const before = stack([
    ['lighten', minusHalo],
    ['lighten', plusBody],
  ]);
  assert.ok(before[2] - plusBody[2] > 0.02, 'the old per-channel max mixed in the − blue');
});
