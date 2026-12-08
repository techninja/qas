/**
 * Renderer_Readout model (canvas-first-ui task 31.1, Req 41.1, 41.6; design §34): the readout
 * (splatStatus.js) and the console note (splatGlowNote.js) over injected orbital-layer states:
 * WebGPU available, lost (with its reason), and absent (not a secure context, `navigator.gpu`
 * missing, no adapter, another set-up failure), the kind drawn, the atom count against the
 * Canvas cloud limit, and `crossOriginIsolated`; and the glow note logs once, on the first
 * fall to the plain glow, not on every frame.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS_SPLAT_MAX_ATOMS as MAX } from '#sim/splat/splatChoice.js';
import { KIND_TEXT, NO_ADAPTER, SECURE_HINT, gpuStatus } from '#sim/splat/splatStatus.js';
import { readoutFace } from '#sim/splat/splatStatus.js';
import { glowNote, glowNoteOnce, lodGlowNote } from '#sim/splat/splatGlowNote.js';

const ADAPTER = { vendor: 'apple', architecture: 'metal-3', description: '', fallback: false };
/** An orbital-layer `state()`: the splat Canvas fallback, secure, `navigator.gpu` present. */
const at = (/** @type {object} */ o = {}) => ({
  kind: 'splat-canvas',
  gpu: null,
  fallback: { reason: NO_ADAPTER },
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
const available = at({ kind: 'webgpu', gpu: { adapter: ADAPTER }, fallback: null, atoms: 192 });
const lost = at({ kind: 'canvas', fallback: { reason: 'GPU hung' }, lost: 'GPU hung', atoms: 192 });
const insecure = at({ fallback: { reason: 'navigator.gpu is absent' }, api: false, secure: false });
const noApi = at({ fallback: { reason: 'navigator.gpu is absent' }, api: false });

test('WebGPU available: the adapter, the WebGPU kind with its splats, and no atom limit', () => {
  const f = readoutFace({ ...available, isolated: true });
  assert.deepEqual(gpuStatus(available), { status: 'available', why: 'apple metal-3' });
  assert.deepEqual(
    [f.tone, f.verdict, f.hint, f.status, f.gpu, f.kind, f.atoms, f.isolated],
    [
      'clouds',
      'Clouds on WebGPU',
      '',
      'available',
      'available: apple metal-3',
      'webgpu (clouds on WebGPU), 40 splats',
      '192, over the Canvas cloud limit of 64; WebGPU: no limit',
      'crossOriginIsolated: yes, SharedArrayBuffer snapshots',
    ],
  );
  const soft = {
    ...ADAPTER,
    vendor: '',
    architecture: '',
    description: 'SwiftShader',
    fallback: true,
  };
  assert.equal(
    readoutFace(at({ gpu: { adapter: soft } })).gpu,
    'available: SwiftShader (software fallback adapter)',
  );
});

test('WebGPU lost: the loss reason, and the plain glow over the limit', () => {
  const f = readoutFace(lost);
  assert.deepEqual(
    [f.tone, f.status, f.gpu, f.kind, f.verdict, f.isolated],
    [
      'glow',
      'lost',
      'lost: device lost: GPU hung',
      KIND_TEXT.canvas,
      'Plain glow: 192 atoms > 64 and WebGPU lost',
      'crossOriginIsolated: no, postMessage snapshots',
    ],
  );
});

test('WebGPU absent: each reason, most basic first', () => {
  const why = (/** @type {object} */ s) => gpuStatus(at(s)).why;
  assert.equal(why({ secure: false, api: false }), 'not a secure context (http)');
  assert.equal(
    why({ api: false, fallback: { reason: 'navigator.gpu is absent' } }),
    'navigator.gpu missing',
  );
  assert.equal(why({}), 'adapter request failed');
  assert.equal(why({ fallback: { reason: 'probe failed' } }), 'set-up failed: probe failed');
  const f = readoutFace(insecure);
  assert.deepEqual(
    [f.status, f.gpu, f.hint, f.verdict],
    [
      'absent',
      'absent: not a secure context (http)',
      SECURE_HINT,
      'Clouds on the Canvas: WebGPU absent',
    ],
  );
  const g = readoutFace(noApi);
  assert.deepEqual(
    [g.tone, g.hint, g.gpu, g.kind, g.atoms, g.verdict],
    [
      'clouds',
      '',
      'absent: navigator.gpu missing',
      'splat-canvas (clouds on the Canvas), 40 splats',
      '45, within the Canvas cloud limit of 64; WebGPU: no limit',
      'Clouds on the Canvas: WebGPU absent',
    ],
  );
});

test('checking, toggled off, and the knallgas case on a plain-http tablet', () => {
  assert.deepEqual(
    [readoutFace(null).tone, readoutFace(null).gpu, readoutFace(null).isolated],
    ['checking', 'checking: the orbital layer is not mounted yet', '–'],
  );
  const pending = at({ kind: 'canvas', fallback: null, atoms: 192 });
  assert.deepEqual([gpuStatus(pending).status, glowNote(pending)], ['checking', '']);
  assert.equal(
    readoutFace(at({ kind: 'canvas', splats: false })).verdict,
    'Plain glow: the Gaussian Splats toggle is off',
  );
  const tablet = at({
    kind: 'canvas',
    fallback: { reason: 'navigator.gpu is absent' },
    atoms: 192,
    api: false,
    secure: false,
  });
  const f = readoutFace(tablet);
  assert.deepEqual(
    [f.verdict, f.hint, f.gpu, f.kind, f.atoms],
    [
      'Plain glow: 192 atoms > 64 and WebGPU absent',
      SECURE_HINT,
      'absent: not a secure context (http)',
      'canvas (plain glow, no clouds)',
      '192, over the Canvas cloud limit of 64; WebGPU: no limit',
    ],
  );
  assert.equal(
    glowNote(tablet),
    '[qas] orbital clouds: plain glow, 192 atoms > CANVAS_SPLAT_MAX_ATOMS (64) and WebGPU absent: ' +
      'not a secure context (http); WebGPU needs https or localhost',
  );
  assert.equal(
    glowNote(lost),
    '[qas] orbital clouds: plain glow, 192 atoms > CANVAS_SPLAT_MAX_ATOMS (64) and WebGPU lost: device lost: GPU hung',
  );
});

test('the glow note logs once, on the first fall to the glow by atom count, not every frame', () => {
  const logs = /** @type {string[]} */ ([]);
  const note = glowNoteOnce((m) => logs.push(m));
  let reads = 0;
  const frames = [
    at({ kind: 'canvas', fallback: null, atoms: 192 }), // still checking WebGPU
    at({ kind: 'canvas', splats: false, atoms: 192 }), // toggled off
    at({ kind: 'canvas', atoms: 192 }), // the first fall: logged
    at({ kind: 'canvas', atoms: 193 }),
    at({ kind: 'splat-canvas', atoms: 10 }),
    at({ kind: 'canvas', atoms: 192 }),
  ];
  for (const s of frames) note(() => (reads++, s));
  assert.deepEqual(logs, [glowNote(frames[2])]);
  assert.equal(reads, 3, 'no state is read once it has logged');
});

test('the Canvas_LOD (task 31.3): its split and frame rate, and its fall to the glow', () => {
  const over = '36.9 fps < 57.0 fps over 40 frames';
  const lod = at({ atoms: 192, drawn: 289, lod: true, clouds: 64, lodFps: 59.24, api: false });
  const f = readoutFace(lod);
  assert.deepEqual(
    [f.tone, f.verdict, f.kind],
    [
      'clouds',
      'Clouds on the Canvas for the 64 nearest atoms; glow for 128',
      'splat-canvas (clouds on the Canvas), 289 splats; Canvas_LOD: 64 clouds + 128 glow, 59.2 fps',
    ],
  );
  assert.equal(
    readoutFace({ ...lod, lodFps: NaN }).kind,
    'splat-canvas (clouds on the Canvas), 289 splats; Canvas_LOD: 64 clouds + 128 glow, measuring',
  );
  assert.equal(
    readoutFace(at({ atoms: 45, drawn: 40, lodOver: over })).kind,
    'splat-canvas (clouds on the Canvas), 40 splats',
    'within the limit a latched Canvas_LOD is not mentioned',
  );
  const fell = at({ kind: 'canvas', atoms: 192, api: false, lod: false, clouds: 0, lodOver: over });
  const g = readoutFace(fell);
  assert.deepEqual(
    [g.tone, g.verdict, g.kind],
    [
      'glow',
      'Plain glow: 192 atoms > 64 and WebGPU absent; Canvas_LOD over budget',
      `canvas (plain glow, no clouds); Canvas_LOD off: ${over}`,
    ],
  );
  assert.equal(glowNote(fell), '', 'the Canvas_LOD fall has its own note');
  assert.equal(
    lodGlowNote(fell),
    `[qas] orbital clouds: plain glow, the Canvas_LOD is over its frame budget (${over}); ` +
      '192 atoms > CANVAS_SPLAT_MAX_ATOMS (64) and WebGPU absent: navigator.gpu missing',
  );
});

test('no glow note at or under the limit, with WebGPU, or with the toggle off', () => {
  const glow = (/** @type {object} */ o) => glowNote(at({ kind: 'canvas', atoms: 192, ...o }));
  assert.notEqual(glow({}), '');
  assert.equal(glow({ atoms: MAX }), '');
  assert.equal(glow({ kind: 'webgpu', gpu: { adapter: ADAPTER } }), '');
  assert.equal(glow({ splats: false }), '');
});
