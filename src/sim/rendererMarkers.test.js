/**
 * Nucleus_Marker (canvas-first-ui task 23.4, Req 31.15; design §24): the
 * light core in its dark casing reads at 3:1 or more over the canvas
 * background, both phase colours at every partial charge, the lobe rims,
 * every element's cloud colour and every grey; one marker per drawn nucleus,
 * none off the canvas or fully out of focus, a dimmed one at its opacity.
 * **Validates: Requirements 31.15**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARKER, MARKER_OUTER, drawMarkers, markerContrast, markerPoints, markerReads } from '#sim/rendererMarkers.js'; // prettier-ignore
import { BACKGROUND, contrast } from '#sim/splat/splatPalette.js';
import { PHASE_MINUS, PHASE_PLUS, cloudColour, phaseColour } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE, edgeColour, lighten } from '#sim/splat/splatLobeStyle.js';
import { SPLAT_ELEMENTS } from '#sim/splat/splatElements.js';

/** A 2D context that records every call and property set. */
function recorder() {
  /** @type {any[][]} */
  const ops = [];
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) => (k in t ? t[k] : (/** @type {any[]} */ ...a) => ops.push([k, ...a])),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  return { ctx: /** @type {any} */ (ctx), ops };
}

test('the marker reads at ≥ 3:1 over the background, the phases, the rims and every cloud', () => {
  /** @type {[string, number[]][]} */
  const under = [
    ['background', [...BACKGROUND]],
    ['+', [...PHASE_PLUS]],
    ['−', [...PHASE_MINUS]],
  ];
  for (let q = -1.5; q <= 1.5; q += 0.25)
    for (const ph of [1, -1]) {
      const c = phaseColour(ph, q);
      under.push([`phase ${ph} q ${q}`, c], [`rim ${ph} q ${q}`, edgeColour(c)]);
      under.push([`lit rim ${ph} q ${q}`, lighten(c.map((v) => v / 255), LOBE_STYLE.rimLight).map((v) => 255 * v)]); // prettier-ignore
    }
  for (const e of SPLAT_ELEMENTS)
    for (const q of [-1, 0, 1]) under.push([`${e.symbol} q ${q}`, cloudColour(e.rgb, q)]);
  for (let g = 0; g <= 255; g++) under.push([`grey ${g}`, [g, g, g]]);
  let worst = Infinity;
  for (const [name, bg] of under) {
    const c = markerContrast(bg);
    assert.ok(markerReads(bg), `${name}: core ${c.core.toFixed(2)}, casing ${c.casing.toFixed(2)}, inner ${c.inner.toFixed(2)}`); // prettier-ignore
    worst = Math.min(worst, Math.max(c.core, c.casing));
  }
  assert.ok(worst >= 4, `worst edge ${worst.toFixed(2)}:1`);
  assert.ok(contrast(MARKER.coreRgb, BACKGROUND) > 18, 'the light core on the dark canvas');
  const amber = markerContrast(PHASE_PLUS);
  assert.ok(amber.core < 3 && amber.casing > 8, 'on the bright + phase the casing carries it');
});

test('one marker per drawn nucleus, crisp and fixed in size, dimmed out of focus', () => {
  const atoms = [
    { _sx: 100, _sy: 80 },
    { _sx: 140, _sy: 90, _dim: 0 },
    { _sx: 60, _sy: 40, _dim: 0.5 },
    { _sx: 80, _sy: 60, _dim: 0.97 }, // out of focus: no marker
    { _sx: -50, _sy: 40 }, // off the canvas
  ];
  const pts = markerPoints(atoms, 300, 200);
  assert.deepEqual(pts, [
    { x: 100, y: 80, a: 1 },
    { x: 140, y: 90, a: 1 },
    { x: 60, y: 40, a: 0.5 },
  ]);
  const { ctx, ops } = recorder();
  assert.equal(drawMarkers(ctx, pts), 3);
  const arcs = ops.filter((o) => o[0] === 'arc');
  assert.equal(arcs.length, 6, 'a casing and a core each');
  assert.deepEqual(
    arcs.map((a) => a[3]),
    [MARKER_OUTER, MARKER_OUTER, MARKER.coreR, MARKER.coreR, MARKER_OUTER, MARKER.coreR],
    'the in-focus casings and cores batched, then the dimmed marker',
  );
  assert.equal(ops.filter((o) => o[0] === 'fill').length, 4);
  const alphas = ops.filter((o) => o[0] === 'set' && o[1] === 'globalAlpha').map((o) => o[2]);
  assert.deepEqual(alphas, [1, 0.5]);
  assert.ok(MARKER_OUTER >= 2.5 && MARKER_OUTER <= 3.5, `a small dot: ${MARKER_OUTER} px`);
  assert.equal(drawMarkers(recorder().ctx, []), 0);
});
