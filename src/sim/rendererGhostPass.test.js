/**
 * Periodic_Ghosts in the renderer passes (canvas-first-ui task 28.3; design
 * §29), over a real `buildView` at the Zoom_Fit: the atom pass draws a ghost
 * only within the Ghost_Margin, at `ghostAlphaAt` of its drawn point, visits
 * only the tiles whose margin band reaches the canvas, and draws no more
 * ghosts zoomed out than at the fit; the wrap-edge ghost bonds fade by the
 * same alpha at their midpoint and are skipped past the margin; a pick at a
 * ghost's drawn point never returns the ghost; and on the Canvas_LOD path
 * (task 31.3) the glow atoms' ghosts fade and cull alike while the cloud set's
 * atoms have none. Recorded 2D-context calls.
 * **Validates: Requirements 36.2, 36.3, 36.4, 36.7, 41.7**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView, pickAtom } from '#sim/renderView.js';
import { drawAtomPass, lastAtomPass } from '#sim/rendererAtomPass.js';
import { bondGeometry, lastBondGhosts } from '#sim/rendererBondWrap.js';
import { GHOST_MARGIN_FRAC, fitScale } from '#sim/renderFit.js';
import { GHOST_ALPHA_MIN, ghostAlpha, ghostAlphaAt, ghostMargin } from '#sim/renderGhost.js';
import { setSplatClouds } from '#sim/splat/splatChoice.js';

const CANVAS = { width: 1100, height: 700 };
const [W, H] = [2000, 1200];
const atom = (id, x, y) => ({ id, symbol: 'O', mass: 16, charge: 0, electrons: 8, x, y, z: 0 });
// Near the left edge, the centre, the bottom-right corner, and 300 pm in (past the 240 pm margin).
const ATOMS = [atom(1, 50, 600), atom(2, 1000, 600), atom(3, 1950, 1150), atom(4, 300, 600)];

/** A 2D context that records every call, with the globalAlpha in effect at each arc. */
function recorder() {
  const arcs = [];
  const arc = (t, a) => arcs.push({ x: a[0], y: a[1], alpha: t.globalAlpha });
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({ globalAlpha: 1 }), {
    get: (t, k) => (k in t ? t[k] : (...a) => k === 'arc' && arc(t, a)),
  });
  return { ctx: /** @type {any} */ (ctx), arcs };
}

/** Run the atom pass on the view as `renderer.js` does; the arcs drawn (one per atom here). */
function atomPass(view) {
  const world = SimState.atoms;
  const { ctx, arcs } = recorder();
  const sxd = (pm) => pm * view.scale + view.offX;
  const syd = (pm) => pm * view.scale + view.offY;
  const g = { full: view.full, w: CANVAS.width, h: CANVAS.height, dw: W, dh: H, sxd, syd, k: 1 };
  SimState.atoms = view.atoms;
  try {
    drawAtomPass(ctx, g);
  } finally {
    SimState.atoms = world;
  }
  return arcs;
}

/** The ghosts the margin allows, worked out in pm: copy (x + tx·W, y + ty·H) and its alpha. */
function expectedGhosts() {
  const out = [];
  const [mx, my] = [GHOST_MARGIN_FRAC * W, GHOST_MARGIN_FRAC * H];
  for (const a of ATOMS)
    for (const tx of [-1, 0, 1])
      for (const ty of [-1, 0, 1]) {
        if (!tx && !ty) continue;
        const [x, y] = [a.x + tx * W, a.y + ty * H];
        const dx = Math.max(-x, x - W, 0),
          dy = Math.max(-y, y - H, 0);
        const alpha = Math.min(ghostAlpha(dx, mx), ghostAlpha(dy, my));
        if (alpha >= GHOST_ALPHA_MIN) out.push({ id: a.id, x, y, alpha });
      }
  return out;
}

beforeEach(() => {
  Object.assign(SimState, { domainW: W, domainH: H, domainDepth: 0, fitRect: null });
  SimState.pxPerPm = fitScale([W, H, 0], GHOST_MARGIN_FRAC, { w: 1100, h: 700 }, false);
  Object.assign(SimState, { showGaussian: false, showMonteCarlo: false, ehtAtomIds: [] });
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  setSplatClouds(false);
});
afterEach(() => setSplatClouds(false));

test('the atom pass draws ghosts only within the Ghost_Margin, faded by their distance out', () => {
  const view = buildView(CANVAS);
  const arcs = atomPass(view);
  const want = expectedGhosts();
  assert.deepEqual(
    want.map((g) => g.id).sort(),
    [1, 3, 3, 3],
    'atom 1 right, atom 3 at the corner',
  );
  const t = lastAtomPass();
  assert.deepEqual([t.ghostTiles, t.ghosts, t.body], [8, want.length, ATOMS.length]);
  const ghosts = arcs.slice(0, t.ghosts); // drawn before the primaries
  const box = { x: view.offX, y: view.offY, w: W * view.scale, h: H * view.scale };
  for (const [i, g] of want.entries()) {
    const d = ghosts[i] ?? {};
    const at = [g.x * view.scale + view.offX, g.y * view.scale + view.offY];
    assert.ok(Math.abs(d.x - at[0]) < 1e-9 && Math.abs(d.y - at[1]) < 1e-9, `ghost ${i} placed`);
    assert.ok(Math.abs(d.alpha - g.alpha) < 1e-12, `ghost ${i} at alpha ${g.alpha.toFixed(4)}`);
    assert.ok(Math.abs(d.alpha - ghostAlphaAt(d.x, d.y, box, ghostMargin(box))) < 1e-12);
    assert.ok(d.alpha > 0 && d.alpha < 0.28);
  }
  assert.ok(
    arcs.slice(t.ghosts).every((a) => a.alpha === 1),
    'the primaries at full opacity',
  );
});

test('zoomed out no more ghosts are drawn; zoomed in the off-canvas tiles are skipped whole', () => {
  const at = (cam) => {
    Object.assign(SimState.view, cam);
    atomPass(buildView(CANVAS));
    return [lastAtomPass().ghostTiles, lastAtomPass().ghosts];
  };
  const fit = at({ zoom: 1 });
  assert.deepEqual(at({ zoom: 0.7 }), fit, 'the rubber-band zoom-out: the same ghosts');
  assert.deepEqual(at({ zoom: 0.3 }), fit);
  assert.deepEqual(at({ zoom: 6 }), [0, 0], 'on the box middle: no tile reaches the canvas');
  assert.deepEqual(at({ zoom: 6, panX: W / 2 }), [1, 1], 'on the right edge: its tile only');
  setSplatClouds(true);
  assert.deepEqual(at({ zoom: 1, panX: 0 }), [0, 0], 'none over the clouds');
});

test('the Canvas_LOD path (task 31.3): the glow atoms keep their faded, culled ghosts; clouds none', () => {
  setSplatClouds(true, new Set([3])); // the corner atom is a cloud, the rest glow
  const view = buildView(CANVAS);
  const arcs = atomPass(view);
  const want = expectedGhosts().filter((g) => g.id !== 3);
  const t = lastAtomPass();
  assert.deepEqual([t.ghostTiles, t.ghosts, t.body, t.symbol], [8, want.length, 3, 1]);
  for (const [i, g] of want.entries()) {
    const d = arcs[i];
    const at = [g.x * view.scale + view.offX, g.y * view.scale + view.offY];
    assert.ok(Math.abs(d.x - at[0]) < 1e-9 && Math.abs(d.y - at[1]) < 1e-9, `ghost ${i} placed`);
    assert.ok(Math.abs(d.alpha - g.alpha) < 1e-12, `ghost ${i} at alpha ${g.alpha.toFixed(4)}`);
  }
  const at = (cam) => {
    Object.assign(SimState.view, cam);
    atomPass(buildView(CANVAS));
    return [lastAtomPass().ghostTiles, lastAtomPass().ghosts];
  };
  assert.deepEqual(at({ zoom: 6 }), [0, 0], 'zoomed in on the middle: every tile culled');
  assert.deepEqual(at({ zoom: 6, panX: W / 2 }), [1, 1], 'the right edge: atom 1’s copy');
  setSplatClouds(true, new Set([1]));
  assert.deepEqual(at({ zoom: 6, panX: W / 2 }), [1, 0], 'atom 1 a cloud: no copy of it');
});

test('a wrap-edge ghost bond fades by the alpha at its midpoint and is skipped past the margin', () => {
  const view = buildView(CANVAS);
  const s = view.scale;
  const { offX, offY } = view;
  const g = { view, worldById: new Map(), full: true, dw: W, dh: H, ppm: s, offX, offY };
  const geo = bondGeometry(g);
  const box = { x: offX, y: offY, w: W * s, h: H * s };
  const px = (x, y) => [x * s + offX, y * s + offY];
  const ctx = { globalAlpha: 1 };
  const run = (a, d) => {
    const segs = [];
    const strokeFn = (x1, y1, x2, y2) =>
      segs.push({ mid: [(x1 + x2) / 2, (y1 + y2) / 2], alpha: ctx.globalAlpha });
    geo.bondSeg(ctx, ...px(...a), d[0] * s, d[1] * s, strokeFn);
    assert.equal(ctx.globalAlpha, 1, 'the opacity is restored');
    return segs;
  };
  // 50 pm in from the left edge to a partner 10 pm past it: the copy runs from the right.
  const [primary, ghost, ...more] = run([50, 600], [-60, 0]);
  assert.deepEqual([primary.alpha, more.length], [1, 0]);
  assert.ok(Math.abs(ghost.mid[0] - px(2020, 600)[0]) < 1e-9, 'the copy is mirrored');
  assert.ok(Math.abs(ghost.alpha - ghostAlpha(20, GHOST_MARGIN_FRAC * W)) < 1e-12);
  assert.equal(ghost.alpha, ghostAlphaAt(...ghost.mid, box, ghostMargin(box)), 'the atoms’ fade');
  assert.ok(ghost.alpha < 0.28 && ghost.alpha > ghostAlpha(50, GHOST_MARGIN_FRAC * W));
  // Over a corner: two copies, each at its own midpoint's alpha.
  const corner = run([30, 20], [-60, -50]);
  assert.equal(corner.length, 3);
  for (const g of corner.slice(1))
    assert.equal(g.alpha, ghostAlphaAt(...g.mid, box, ghostMargin(box)));
  // A copy whose midpoint lies 250 pm out (past the 240 pm margin) is not drawn.
  assert.equal(run([600, 600], [-700, 0]).length, 1);
  assert.equal(lastBondGhosts().culled, 1);
  assert.equal(lastBondGhosts().drawn, 3);
});

test('a pick at a ghost’s drawn point never returns the ghost', () => {
  const view = buildView(CANVAS);
  const arcs = atomPass(view);
  const ghosts = arcs.slice(0, lastAtomPass().ghosts);
  assert.ok(ghosts.length > 0);
  let empty = 0;
  for (const g of ghosts) {
    const hit = pickAtom(g.x, g.y);
    const v = hit && view.byId.get(hit.id);
    if (!hit) empty++;
    else assert.ok(Math.hypot(v._sx - g.x, v._sy - g.y) < 48, 'only a primary drawn there');
  }
  assert.equal(empty, ghosts.length, 'no primary is near these ghosts, so nothing is picked');
  const p = view.byId.get(1);
  assert.equal(pickAtom(p._sx, p._sy)?.id, 1, 'the primary itself is picked');
});
