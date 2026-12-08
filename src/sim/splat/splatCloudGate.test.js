/**
 * The Cloud_Mode controls' gate (canvas-first-ui task 31.2, Req 41.2, 41.3; design §34) over
 * injected orbital-layer states: the clouds can draw on WebGPU, on the splat Canvas fallback
 * within the limit, under the Canvas_LOD flag (task 31.3), and while the WebGPU check is
 * pending; they cannot over the limit with WebGPU absent or lost, and the reason is the
 * Renderer_Readout's wording. The Gaussian Splats toggle never decides whether they can draw,
 * and `canDrawClouds` agrees with `chooseRenderer` with the toggle on.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS_SPLAT_MAX_ATOMS as MAX, chooseRenderer } from '#sim/splat/splatChoice.js';
import { NO_ADAPTER } from '#sim/splat/splatStatus.js';
import { GLOW_ONLY, SPLATS_OFF } from '#sim/splat/splatCloudGate.js';
import { canDrawClouds, cloudGate, cloudsReason } from '#sim/splat/splatCloudGate.js';

const ADAPTER = { vendor: 'apple', architecture: 'metal-3', description: '', fallback: false };
/** An orbital-layer `state()`: the splat Canvas fallback, secure, `navigator.gpu` present. */
const at = (/** @type {object} */ o = {}) => ({
  kind: /** @type {any} */ ('splat-canvas'),
  gpu: /** @type {any} */ (null),
  fallback: /** @type {any} */ ({ reason: NO_ADAPTER }),
  lost: '',
  drawn: 40,
  atoms: 45,
  max: MAX,
  splats: true,
  api: true,
  secure: true,
  isolated: false,
  ...o,
});
/** The maintainer's Pixel Tablet case: knallgas_3d over plain http on the LAN. */
const lanHttp = at({ kind: 'canvas', atoms: 192, api: false, secure: false });
const TABLET =
  'Clouds need WebGPU here: 192 atoms > 64; WebGPU absent: not a secure context (http)';

test('the clouds can draw on WebGPU, within the limit, under the Canvas_LOD, and while checking', () => {
  const webgpu = at({ kind: 'webgpu', gpu: { adapter: ADAPTER }, fallback: null, atoms: 192 });
  const checking = at({ kind: 'canvas', fallback: null, atoms: 192 });
  for (const s of [webgpu, at(), at({ atoms: MAX }), checking, { ...lanHttp, lod: true }, null]) {
    assert.equal(canDrawClouds(s), true, JSON.stringify(s));
    assert.deepEqual(cloudGate(s), { clouds: '', splats: '' });
  }
  assert.equal(canDrawClouds(at({ kind: 'canvas', atoms: MAX })), true, 'the fallback is starting');
});

test('the Canvas_LOD path (task 31.3): clouds can draw while it draws; its budget joins the reason', () => {
  const lodOn = { ...lanHttp, kind: /** @type {any} */ ('splat-canvas'), lod: true, clouds: 64 };
  assert.equal(canDrawClouds(lodOn), true, 'the kind it draws');
  assert.equal(canDrawClouds({ ...lodOn, kind: 'canvas' }), true, 'the lod flag alone');
  assert.deepEqual(cloudGate(lodOn), { clouds: '', splats: '' }, 'both controls active');
  const lodOver = { ...lanHttp, lod: false, lodOver: '36.9 fps < 57.0 fps over 40 frames' };
  assert.equal(canDrawClouds(lodOver), false, 'over its budget: the plain glow');
  const why = `${TABLET}; the Canvas_LOD is over its frame budget (36.9 fps < 57.0 fps over 40 frames)`;
  assert.deepEqual(cloudGate(lodOver), { clouds: why, splats: `${GLOW_ONLY} ${why}` });
});

test('over the limit without WebGPU: the reason in the readout words, absent or lost', () => {
  assert.equal(canDrawClouds(lanHttp), false);
  assert.equal(cloudsReason(lanHttp), TABLET);
  assert.deepEqual(cloudGate(lanHttp), { clouds: TABLET, splats: `${GLOW_ONLY} ${TABLET}` });
  const lost = at({
    kind: 'canvas',
    fallback: { reason: 'GPU hung' },
    lost: 'GPU hung',
    atoms: 192,
  });
  const noApi = at({ kind: 'canvas', fallback: { reason: 'x' }, api: false, atoms: MAX + 1 });
  const noAdapter = at({ kind: 'canvas', atoms: 384 });
  assert.deepEqual([lost, noApi, noAdapter].map(cloudsReason), [
    'Clouds need WebGPU here: 192 atoms > 64; WebGPU lost: device lost: GPU hung',
    'Clouds need WebGPU here: 65 atoms > 64; WebGPU absent: navigator.gpu missing',
    'Clouds need WebGPU here: 384 atoms > 64; WebGPU absent: adapter request failed',
  ]);
});

test('the Gaussian Splats toggle off: the renderer still decides; Cloud_Mode says the toggle is off', () => {
  const off = at({ kind: 'canvas', splats: false });
  assert.equal(canDrawClouds(off), true);
  assert.deepEqual(cloudGate(off), { clouds: SPLATS_OFF, splats: '' }, 'the toggle stays plain');
  const offOver = { ...lanHttp, splats: false };
  assert.equal(canDrawClouds(offOver), false);
  assert.deepEqual(cloudGate(offOver), { clouds: TABLET, splats: `${GLOW_ONLY} ${TABLET}` });
});

test('canDrawClouds agrees with chooseRenderer with the toggle on, once WebGPU has settled', () => {
  const gpus = [
    { gpu: { adapter: ADAPTER }, fallback: null, lost: '' },
    { gpu: null, fallback: { reason: NO_ADAPTER }, lost: '' },
    { gpu: null, fallback: { reason: 'GPU hung' }, lost: 'GPU hung' },
  ];
  for (const g of gpus) {
    for (const atoms of [0, 1, MAX - 1, MAX, MAX + 1, 128, 192, 384]) {
      for (const splats of [true, false]) {
        const kind = chooseRenderer({ gpuSupported: Boolean(g.gpu), atomCount: atoms, userToggle: splats }); // prettier-ignore
        const on = chooseRenderer({ gpuSupported: Boolean(g.gpu), atomCount: atoms, userToggle: true }); // prettier-ignore
        const s = at({ ...g, kind, atoms, splats });
        assert.equal(canDrawClouds(s), on !== 'canvas', `${JSON.stringify(g)} ${atoms} ${splats}`);
        assert.equal(cloudsReason(s) === '', on !== 'canvas');
      }
    }
  }
});
