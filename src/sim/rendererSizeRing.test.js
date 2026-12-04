/**
 * Size_Reference rings of the canvas renderer (canvas-first-ui task 23.2,
 * Req 31.10; design §24): off by default; when on, one faint dashed ring per
 * drawn atom at its valence mean radius ⟨r⟩ (Slater's rules, at its partial
 * charge) × the drawn px per pm × its perspective scale, faded outside the
 * Focal_Slab, none on a far-LOD dot, and the radius named in pm on a ring
 * large enough. Recorded 2D-context calls, as rendererAtoms.test.js.
 * **Validates: Requirements 31.10**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { LOD } from '#sim/renderCull.js';
import { LABEL_MIN_PX, drawSizeRings, sizeRingPm, sizeRingPx } from '#sim/rendererSizeRing.js';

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
const world = SimState.atoms;
afterEach(() => (SimState.atoms = world));

test('off by default', () => {
  assert.equal(SimState.showSizeRings, false);
});

test('⟨r⟩ from Slater’s rules at the partial charge: Na 253 pm, F 51 pm', () => {
  const na = sizeRingPm({ symbol: 'Na', charge: 0 }),
    f = sizeRingPm({ symbol: 'F', charge: 0 });
  assert.ok(Math.abs(na - 252.6) < 0.5 && Math.abs(f - 50.9) < 0.5, `${na}, ${f}`);
  const ion = sizeRingPm({ symbol: 'Na', qPartial: 0.9, charge: 0 });
  assert.ok(ion < 0.5 * na, `Na at +0.9 draws mostly its 2s2p shell: ${ion}`);
  assert.equal(sizeRingPm({ symbol: 'H', qPartial: 1, charge: 1 }), 0, 'H⁺ has no cloud');
  assert.equal(sizeRingPm({ symbol: 'Xx', charge: 0 }), 0);
  assert.ok(Math.abs(sizeRingPx({ symbol: 'F', charge: 0, _s: 1.5 }, 0.6) - f * 0.9) < 1e-9);
});

test('one dashed ring per drawn atom at ⟨r⟩ px, faded out of the slab, named when large', () => {
  const ppm = 0.5;
  SimState.atoms = /** @type {any} */ ([
    { symbol: 'Na', charge: 0, x: 600, y: 480, _lod: LOD.FULL, _s: 1, _dim: 0 },
    { symbol: 'F', charge: 0, x: 1080, y: 480, _lod: LOD.FULL, _s: 1, _dim: 0.5 },
    { symbol: 'H', charge: 0, x: 100, y: 100, _lod: LOD.FAR, _s: 1, _dim: 0 },
    { symbol: 'O', charge: 0, x: 90000, y: 400, _lod: LOD.FULL, _s: 1, _dim: 0 },
  ]);
  const { ctx, ops } = recorder();
  const g = {
    w: 1000,
    h: 800,
    ppm,
    sxd: (/** @type {number} */ pm) => pm * ppm,
    syd: (/** @type {number} */ pm) => pm * ppm,
  };
  assert.equal(drawSizeRings(ctx, g), 2, 'Na and F; not the far dot or the off-screen O');
  const arcs = ops.filter((o) => o[0] === 'arc');
  const [na, f] = ['Na', 'F'].map((symbol) => sizeRingPm({ symbol, charge: 0 }) * ppm);
  assert.deepEqual(
    arcs.map((a) => a.slice(1, 4)),
    [
      [300, 240, na],
      [540, 240, f],
    ],
  );
  const dashed = ops.find((o) => o[0] === 'setLineDash');
  assert.ok(dashed && dashed[1].length === 2, 'dashed');
  const alphas = ops.filter((o) => o[0] === 'set' && o[1] === 'globalAlpha').map((o) => o[2]);
  assert.deepEqual(alphas.slice(0, 2), [1, 0.5], 'F is half out of the slab');
  const texts = ops.filter((o) => o[0] === 'fillText').map((o) => o[1]);
  assert.ok(na >= LABEL_MIN_PX && f < LABEL_MIN_PX);
  assert.deepEqual(texts, ['253 pm'], 'only the large ring is named');
});
