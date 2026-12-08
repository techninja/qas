/**
 * Renderer selection of the orbital clouds (canvas-first-ui task 15.2,
 * Req 21.2, 21.7): WebGPU splats where WebGPU works, the splat Canvas
 * fallback up to the measured atom threshold, the Canvas_Renderer glow above
 * it, and no clouds with the "Gaussian Splats" toggle off; the label and the
 * Canvas_Renderer's step-aside flag follow whether clouds are drawn.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CANVAS_SPLAT_MAX_ATOMS,
  chooseRenderer,
  cloudAtom,
  drawsClouds,
  setSplatClouds,
  splatCloudSet,
  splatClouds,
} from '#sim/splat/splatChoice.js';

const pick = (gpuSupported, atomCount, userToggle = true) =>
  chooseRenderer({ gpuSupported, atomCount, userToggle });

test('WebGPU draws the clouds at every scene size', () => {
  for (const n of [0, 3, 45, 192, 384, 4096]) assert.equal(pick(true, n), 'webgpu', `${n} atoms`);
});

test('without WebGPU: the splat Canvas fallback up to the threshold, the canvas glow above it', () => {
  assert.equal(CANVAS_SPLAT_MAX_ATOMS, 64);
  for (const n of [0, 3, 45, CANVAS_SPLAT_MAX_ATOMS]) {
    assert.equal(pick(false, n), 'splat-canvas', `${n} atoms`);
  }
  // The ~200- and ~400-atom reference scenes (knallgas_3d, water_liquid) use the canvas glow.
  for (const n of [CANVAS_SPLAT_MAX_ATOMS + 1, 128, 192, 384, 4096]) {
    assert.equal(pick(false, n), 'canvas', `${n} atoms`);
  }
  assert.equal(
    chooseRenderer({ gpuSupported: false, atomCount: 100, userToggle: true, maxCanvasAtoms: 99 }),
    'canvas',
  );
});

test('the Gaussian Splats toggle off draws no clouds, with or without WebGPU', () => {
  for (const gpu of [true, false]) {
    for (const n of [3, 192, 384]) assert.equal(pick(gpu, n, false), 'canvas');
  }
});

test('clouds (and the illustrative label) only for the splat renderers', () => {
  assert.equal(drawsClouds('webgpu'), true);
  assert.equal(drawsClouds('splat-canvas'), true);
  assert.equal(drawsClouds('canvas'), false);
});

test('the step-aside flag the Canvas_Renderer reads', () => {
  assert.equal(splatClouds(), false, 'off until a splat renderer draws');
  setSplatClouds(true);
  assert.equal(splatClouds(), true);
  setSplatClouds(false);
  assert.equal(splatClouds(), false);
});

test('the Canvas_LOD (task 31.3): the splat Canvas over the limit only while its budget holds', () => {
  const lod = (gpuSupported, atomCount, lodOk, userToggle = true) =>
    chooseRenderer({ gpuSupported, atomCount, userToggle, lod: lodOk });
  for (const n of [CANVAS_SPLAT_MAX_ATOMS + 1, 192, 384]) {
    assert.equal(lod(false, n, true), 'splat-canvas', `${n} atoms, the budget holds`);
    assert.equal(lod(false, n, false), 'canvas', `${n} atoms, over the budget: the plain glow`);
    assert.equal(lod(true, n, true), 'webgpu', 'WebGPU draws every cloud');
    assert.equal(lod(false, n, true, false), 'canvas', 'the toggle off draws no clouds');
  }
  assert.equal(lod(false, 3, false), 'splat-canvas', 'within the limit the budget does not enter');
});

test('per atom: every atom is a cloud, or only the Canvas_LOD cloud set', () => {
  setSplatClouds(true);
  assert.deepEqual([cloudAtom(1), cloudAtom(99), splatCloudSet()], [true, true, null]);
  const set = new Set([1, 2]);
  setSplatClouds(true, set);
  assert.deepEqual(
    [cloudAtom(1), cloudAtom(2), cloudAtom(3), cloudAtom(null)],
    [true, true, false, false],
  );
  assert.equal(splatCloudSet(), set);
  setSplatClouds(false, set);
  assert.deepEqual(
    [splatClouds(), cloudAtom(1), splatCloudSet()],
    [false, false, null],
    'no clouds',
  );
});
