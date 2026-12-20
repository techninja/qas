/**
 * Track vertices and Photon_Rays through the Sim_Worker (subatomic-expansion
 * task 3.27, Req 34.1, 35.1) on the real vendored wasm: after each step the
 * core keeps the frame's vertices and rays, and a snapshot carries every
 * frame's since the previous one, decoding to the kernel reads bit for bit
 * through a plain buffer and the triple buffer; the `trackVerts` and
 * `photonRays` reads equal the `qas_sim --tracks` TV and PR lines;
 * `rangeScale` sets the Range_Scale until the next load; the snapshot caps
 * drop and count; a switch-off empties the blocks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { RAY_F, RAY_FLAG, RAY_STRIDE, TRACK_F, TRACK_FLAG, TRACK_STRIDE } from './simProtocol.js';
import { TRACK_KIND_SHIFT, trackKind } from './simProtocol.js';
import { createTripleBuffer, decodeSnapshot, tripleReader, tripleWriter } from './simProtocol.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {ArrayLike<number>} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));
const ALPHA = { kind: 'alpha', x: 300, y: 1000, z: 0, dx: 1, dy: 0, dz: 0.1, ke: 5000 };
const POSITRON = { kind: 'positron', x: 300, y: 900, z: 0, dx: 0.3, dy: -1, dz: 0.2, ke: 20 };
const ELECTRON = { kind: 'electron', x: 1500, y: 300, z: 50, dx: -1, dy: 0.4, dz: 0, ke: 100 };

/** A core with atom_builder loaded (layer on at load). */
function builder() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 900 });
  return core;
}
/** Submit `cmd` and return its reply. */
const ask = (core, cmd) => {
  let v;
  core.submit(cmd, (r) => (v = r));
  return v;
};
/** The core's next snapshot, decoded from a plain buffer. */
function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}

test('two frames of tracks and rays reach the next snapshot bit for bit', () => {
  const core = builder();
  snap(core);
  for (const p of [ALPHA, POSITRON]) ask(core, { type: 'particle', ...p });
  core.submit({ type: 'step', n: 1 });
  const [v1, r1] = [Array.from(kernel.get_track_verts()), Array.from(kernel.get_photon_rays())];
  ask(core, { type: 'particle', ...ELECTRON });
  core.submit({ type: 'step', n: 1 });
  const [v2, r2] = [Array.from(kernel.get_track_verts()), Array.from(kernel.get_photon_rays())];
  assert.ok(
    v1.length && v2.length && r1.length,
    'both frames have vertices, the first the annihilation rays',
  );
  const { len, fill } = core.snapshot();
  const sab = createTripleBuffer(len);
  tripleWriter(sab).write(len, fill);
  for (const s of [decodeSnapshot(tripleReader(sab).read())]) {
    assert.deepEqual([s.nTrackVerts, s.nPhotonRays], [(v1.length + v2.length) / TRACK_STRIDE, (r1.length + r2.length) / RAY_STRIDE]); // prettier-ignore
    assert.deepEqual(bits(s.trackVerts), bits([...v1, ...v2]));
    assert.deepEqual(bits(s.photonRays), bits([...r1, ...r2]));
    const flags = (o) => s.trackVerts[o + TRACK_F.FLAGS];
    const ends = [];
    for (let o = 0; o < s.trackVerts.length; o += TRACK_STRIDE)
      if (flags(o) & TRACK_FLAG.END) ends.push(flags(o));
    assert.ok(
      ends.some((f) => f & TRACK_FLAG.ANNIHILATION),
      'the positron ends in an annihilation',
    );
    const pair = [0, RAY_STRIDE].map((o) => s.photonRays[o + RAY_F.FLAGS] & RAY_FLAG.ANNIHILATION);
    assert.deepEqual(pair, [RAY_FLAG.ANNIHILATION, RAY_FLAG.ANNIHILATION]);
    assert.ok(Math.abs(s.photonRays[RAY_F.E_EV] - 510998.95) < 1e-3, 'two 511 keV photons');
  }
  const again = snap(core);
  assert.deepEqual([again.nTrackVerts, again.nPhotonRays], [0, 0], 'handed over once');
  // A switch-off empties the kernel's buffers; nothing reaches the next snapshot.
  ask(core, { type: 'particle', ...ALPHA });
  ask(core, { type: 'subatomic', on: false });
  core.submit({ type: 'step', n: 1 });
  assert.deepEqual([kernel.wasm_track_len(), snap(core).nTrackVerts], [0, 0]);
});

test('rangeScale sets the Range_Scale until the next load; trackInfo counts', () => {
  const core = builder();
  const info0 = ask(core, { type: 'trackInfo' });
  assert.equal(info0.rangeScale, 7.25e7);
  assert.deepEqual(ask(core, { type: 'rangeScale', scale: -1 }), { ok: false, scale: 7.25e7 });
  assert.deepEqual(ask(core, { type: 'rangeScale', scale: 0 }), { ok: true, scale: 0 });
  ask(core, { type: 'particle', ...ALPHA });
  core.submit({ type: 'step', n: 1 });
  const v = ask(core, { type: 'trackVerts' });
  const last = v.slice(-TRACK_STRIDE);
  assert.ok(last[TRACK_F.KE] > 4990, 'the medium off: the α keeps its energy to its diagonal');
  assert.equal(
    last[TRACK_F.FLAGS],
    TRACK_FLAG.END | (3 << TRACK_KIND_SHIFT),
    'an α end (task 3.28)',
  );
  assert.equal(trackKind(last[TRACK_F.FLAGS]), 3);
  /** @type {string[]} */
  const logged = ask(core, { type: 'eventLog' }).map((/** @type {any} */ e) => e.cmd.type);
  assert.ok(logged.includes('rangeScale') && !logged.includes('trackInfo'), 'reads are not logged');
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 1900 });
  assert.equal(
    ask(core, { type: 'trackInfo' }).rangeScale,
    7.25e7,
    'a load sets the default again',
  );
  // Caps: 300 photons make 300 rays; the kernel keeps 256 and counts 44, then 100 more
  // in the next frame overflow the snapshot's 256 and the worker counts them.
  const ph = (k) => ({ kind: 'photon', x: 1000, y: 600, z: 0, dx: Math.cos(k), dy: Math.sin(k), dz: 0.2, ke: 1 }); // prettier-ignore
  snap(core);
  for (let k = 0; k < 300; k++) ask(core, { type: 'particle', ...ph(k) });
  core.submit({ type: 'step', n: 1 });
  for (let k = 0; k < 100; k++) ask(core, { type: 'particle', ...ph(k) });
  core.submit({ type: 'step', n: 1 });
  assert.equal(snap(core).nPhotonRays, 256);
  const info = ask(core, { type: 'trackInfo' });
  // snapshotDropped: [verts, rays, births, decays, captures, interactions] (task 13.1).
  assert.ok(info.rays >= 356, `${info.rays} rays include scattered photon segments`);
  assert.equal(info.rayOverflow, 44);
  assert.deepEqual(info.snapshotDropped, [0, info.rays - 256, 0, 0, 0, 0]);
});

test(
  'the trackVerts and photonRays reads equal the qas_sim --tracks TV and PR lines',
  { skip: !existsSync(BIN) },
  () => {
    const core = builder();
    for (const p of [ALPHA, POSITRON, ELECTRON]) ask(core, { type: 'particle', ...p });
    core.submit({ type: 'step', n: 1 });
    const [v, r] = [ask(core, { type: 'trackVerts' }), ask(core, { type: 'photonRays' })];
    const spec = (m) => `0:${m.kind}:${m.x},${m.y},${m.z}:${m.dx},${m.dy},${m.dz}:${m.ke}`;
    const args = ['atom_builder', '1', '--tracks', '--no-timing'];
    for (const p of [ALPHA, POSITRON, ELECTRON]) args.push('--particle', spec(p));
    const cli = spawnSync(BIN, args, { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    const rows = (p) => cli.stderr.split('\n').filter((l) => l.startsWith(p)).flatMap((l) => l.split('\t').slice(2).map(Number)); // prettier-ignore
    assert.ok(
      v.length > 20 * TRACK_STRIDE && r.length >= 2 * RAY_STRIDE,
      `${v.length} ${r.length}`,
    );
    assert.deepEqual(bits(rows('TV\t1\t')), bits(v));
    assert.deepEqual(bits(rows('PR\t1\t')), bits(r));
    assert.match(cli.stderr, /^\[tracks\] range_scale=7\.25e7 verts=\d+ rays=\d+ track_overflow=0 ray_overflow=0 thermalised=\d+ annihilated=1$/m); // prettier-ignore
  },
);
