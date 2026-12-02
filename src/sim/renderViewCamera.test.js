/**
 * `buildView` under the Camera (canvas-first-ui task 11.1, Req 9.1, 9.2,
 * 22.1): at zoom 1 and pan 0 the view is bit-for-bit the pre-Camera
 * projection, and after a zoom and pan the atom drawn at a screen point is
 * the one picked there and the one a trap target lands on.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView, pickAtom } from '#sim/renderView.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import { pickRadiusPx, pointerToWorld } from '#pages/sandbox/sandboxFieldPointer.js';

const CANVAS = { width: 900, height: 520 };
const ATOMS = [
  { id: 1, symbol: 'H', mass: 1.008, x: 300, y: 300, z: 0 },
  { id: 2, symbol: 'O', mass: 15.999, x: 1000, y: 610, z: 120 },
  { id: 3, symbol: 'C', mass: 12.011, x: 1700, y: 900, z: -150 },
  { id: 4, symbol: 'N', mass: 14.007, x: 1500, y: 180, z: 60 },
];
const close = (a, b, msg) =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: ${a} ≉ ${b}`);

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 600, pxPerPm: 0.41 });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.selectedAtomId = 2;
});

/** The pre-Camera `buildView` projection (task 11.1 start), as reference. */
function legacyView(canvas, vs) {
  const [cw, ch] = [canvas.width, canvas.height];
  const [W, H, D, ppm] = [2000, 1200, 600, SimState.pxPerPm];
  const offX = (cw - W * ppm) * 0.5,
    offY = (ch - H * ppm) * 0.5;
  const sel = vs.locality < 1 ? SimState.atoms.find((a) => a.id === SimState.selectedAtomId) : null;
  const focus = sel ? [sel.x, sel.y, sel.z ?? 0] : [W / 2, H / 2, 0];
  const persp = vs.mode === 'persp';
  const camDist = 1.6 * Math.max(W, H, D);
  const scaleAt = (z) => (persp ? camDist / Math.max(0.15 * camDist, camDist - (z - focus[2])) : 1);
  const project = (x, y, z) => {
    const s = scaleAt(z);
    return [cw / 2 + (x - focus[0]) * ppm * s, ch / 2 + (y - focus[1]) * ppm * s, s];
  };
  const unproject = (sx, sy, z = focus[2]) => {
    const s = scaleAt(z);
    const x = focus[0] + (sx - cw / 2) / (ppm * s);
    const y = focus[1] + (sy - ch / 2) / (ppm * s);
    return [((x % W) + W) % W, ((y % H) + H) % H];
  };
  return {
    offX,
    offY,
    project,
    unproject,
    toPm: (sx, sy) => [(sx - offX) / ppm, (sy - offY) / ppm],
  };
}

test('at zoom 1 and pan 0 the view is bit-for-bit the pre-Camera one (2D, 3D, locality)', () => {
  const settings = [
    { mode: 'ortho', locality: 1 },
    { mode: 'persp', locality: 1 },
    { mode: 'ortho', locality: 0.5 },
    { mode: 'persp', locality: 0.6 },
  ];
  for (const base of settings) {
    for (const cam of [{}, { zoom: 1, panX: 0, panY: 0 }]) {
      const vs = { ...base, ...cam };
      SimState.view = vs;
      const v = buildView(CANVAS);
      const ref = legacyView(CANVAS, vs);
      const tag = JSON.stringify(vs);
      assert.deepEqual([v.offX, v.offY, v.scale], [ref.offX, ref.offY, SimState.pxPerPm], tag);
      assert.ok(v.atoms.length > 0, tag);
      for (const a of v.atoms) {
        const [sx, sy, s] = ref.project(a._wx, a._wy, a._wz);
        assert.deepEqual([a._sx, a._sy, a._s], [sx, sy, s], `${tag} atom ${a.id}`);
        assert.deepEqual([a.x, a.y], ref.toPm(sx, sy), `${tag} atom ${a.id} screen pm`);
        assert.deepEqual(
          v.unproject(sx + 13, sy - 7, a._wz),
          ref.unproject(sx + 13, sy - 7, a._wz),
          tag,
        );
      }
    }
  }
});

test('after a zoom and pan, pick(worldToScreen(atom)) is the atom, drawn and trapped there', () => {
  const cameras = [
    { zoom: 2.5, panX: -300, panY: 150 },
    { zoom: 0.4, panX: 500, panY: -200 },
    { zoom: 6, panX: 120, panY: -60 },
  ];
  for (const mode of ['ortho', 'persp']) {
    for (const cam of cameras) {
      SimState.view = { mode, locality: 1, ...cam };
      const v = buildView(CANVAS);
      const xf = viewTransform(
        CANVAS,
        {
          ppm: SimState.pxPerPm,
          box: [2000, 1200, 600],
          focus: [1000, 600, 0],
          persp: mode === 'persp',
        },
        cam,
      );
      const tag = `${mode} ${JSON.stringify(cam)}`;
      assert.equal(v.scale, SimState.pxPerPm * cam.zoom, tag);
      let checked = 0;
      for (const a of SimState.atoms) {
        const va = v.byId.get(a.id);
        if (!va) continue; // culled off-canvas in the 3D view
        const [sx, sy] = worldToScreen(xf, a.x, a.y, a.z);
        // The renderer draws the atom at sxd(x) = x·scale + offX (renderer.js frameGeometry).
        close(va.x * v.scale + v.offX, sx, `${tag} drawn x of ${a.id}`);
        close(va.y * v.scale + v.offY, sy, `${tag} drawn y of ${a.id}`);
        assert.equal(pickAtom(sx, sy, pickRadiusPx())?.id, a.id, `${tag} pick ${a.id}`);
        const t = pointerToWorld(CANVAS, { x: sx, y: sy }, a.id);
        close(t.x, a.x, `${tag} trap target x of ${a.id}`);
        close(t.y, a.y, `${tag} trap target y of ${a.id}`);
        checked++;
      }
      assert.ok(checked > 0, tag);
    }
  }
  // The Camera moved the drawing: zoom 1 draws atom 1 elsewhere.
  SimState.view = { mode: 'ortho', locality: 1, ...cameras[0] };
  const zoomed = buildView(CANVAS).byId.get(1)._sx;
  SimState.view = { mode: 'ortho', locality: 1 };
  assert.notEqual(buildView(CANVAS).byId.get(1)._sx, zoomed);
});

test('the pick radius grows with the zoom, never below PICK_RADIUS_PX', () => {
  SimState.view = { mode: 'ortho', locality: 1, zoom: 0.5 };
  buildView(CANVAS);
  const base = pickRadiusPx();
  SimState.view.zoom = 3;
  buildView(CANVAS);
  assert.equal(pickRadiusPx(), 3 * base);
});
