/**
 * The Photolysis_Record through the Sim_Worker core (subatomic-expansion
 * task 15.8, Req 56.1, 56.5, 56.6) on the real vendored wasm, with the
 * Subatomic_Layer off: ozone's photolysis armed at frame 10 reaches the
 * next Radiation_Delivery once, by page id, bit for bit against the kernel
 * rows and the `qas_sim --photolysis` PH lines; a Spark sent between two
 * frames is the next frame's; a step without a kick makes one length read
 * and no delivery; the snapshot cap drops and counts; a load drops the record.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { MAX_SNAP_PHOTOLYSIS, PHOTOLYSIS_F, PHOTOLYSIS_STRIDE } from './simProtocolTracks.js';
import { PHOTOLYSIS_SOURCES } from './simProtocolTracks.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {ArrayLike<number>} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));
const ID_BASE = 900;

/** A core over `wasm` with `scene` loaded, its own ignition armed when `autoSpark`. */
function core(scene, wasm = kernel, autoSpark = false) {
  const c = createSimCore(wasm, () => out.memory);
  c.submit({ type: 'loadScene', id: scene, idBase: ID_BASE, autoSpark });
  return c;
}
const ask = (c, cmd) => {
  let v;
  c.submit(cmd, (r) => (v = r));
  return v;
};
const step = (c) => c.submit({ type: 'step', n: 1 });
const delivery = (c) => c.snapshot().tracks;
/** Kernel rows with the two slot columns as page ids, as the delivery carries them. */
const translated = (c, flat) =>
  Array.from(flat, (x, k) =>
    k % PHOTOLYSIS_STRIDE <= PHOTOLYSIS_F.J ? (c.slotToId.get(x) ?? -1) : x,
  );

test('ozone’s photolysis at frame 10 reaches the next delivery once, by page id, with the layer off', () => {
  const c = core('ozone', kernel, true);
  for (let f = 0; f < 10; f++) step(c);
  assert.equal(delivery(c)?.nPhotolysis ?? 0, 0, 'nothing before the firing frame');
  step(c);
  const flat = Array.from(kernel.get_photolysis_hits());
  assert.equal(kernel.wasm_get_subatomic(), false, 'the layer is off');
  const d = delivery(c);
  assert.equal(d.nPhotolysis, 8);
  assert.deepEqual(bits(d.photolysis), bits(translated(c, flat)));
  for (let o = 0; o < d.photolysis.length; o += PHOTOLYSIS_STRIDE) {
    const h = d.photolysis.subarray(o, o + PHOTOLYSIS_STRIDE);
    assert.ok(h[PHOTOLYSIS_F.I] >= ID_BASE && h[PHOTOLYSIS_F.J] >= ID_BASE, `page ids ${h}`);
    const [e, s, f] = [h[PHOTOLYSIS_F.E_KJ], h[PHOTOLYSIS_F.SOURCE], h[PHOTOLYSIS_F.FRAME]];
    assert.deepEqual([e, PHOTOLYSIS_SOURCES[s], f], [984, 'photolysis', 10]);
  }
  assert.deepEqual([d.nBirths, d.nTrackVerts, d.nDecay], [0, 0, 0], 'a photolysis-only delivery');
  assert.deepEqual(bits(ask(c, { type: 'photolysisHits' })), bits(flat), 'the read is by slot');
  step(c);
  assert.equal(delivery(c), null, 'handed over once');
  if (!existsSync(BIN)) return;
  // Property 44: the delivered hits are the PH lines' pairs, each slot as its page id.
  const args = ['ozone', '11', '--spark-at', '10', '--photolysis', '--no-timing'];
  const { stderr } = spawnSync(BIN, args, { encoding: 'utf8' });
  const ph = stderr.split('\n').filter((l) => l.startsWith('PH\t11\t'));
  const rows = ph.flatMap((l) => {
    const [, , i, j, e, s, f] = l.split('\t');
    return [Number(i), Number(j), Number(e), PHOTOLYSIS_SOURCES.indexOf(s), Number(f)];
  });
  assert.deepEqual(bits(d.photolysis), bits(translated(c, rows)));
});

test('a Spark between two frames is the next frame’s; a step without a kick makes one length read', () => {
  const calls = new Map();
  const counted = new Proxy(kernel, {
    get(t, k) {
      const v = /** @type {any} */ (t)[k];
      if (typeof v !== 'function') return v;
      return (/** @type {any[]} */ ...a) => (calls.set(k, (calls.get(k) ?? 0) + 1), v(...a));
    },
  });
  const c = core('knallgas_3d', counted);
  delivery(c);
  calls.clear();
  for (let f = 0; f < 3; f++) step(c);
  const reads = ['wasm_photolysis_len', 'get_photolysis_hits'].map((k) => calls.get(k) ?? 0);
  assert.deepEqual(reads, [3, 0], 'one length read a step, no hit read');
  assert.equal(delivery(c), null);
  assert.equal(ask(c, { type: 'spark' }), 'ignition', 'the Spark tool: the photon-mode ignition');
  assert.equal(delivery(c), null, 'nothing before the next step');
  step(c);
  const d = delivery(c);
  assert.ok(d.nPhotolysis > 0, `${d.nPhotolysis} hits`);
  const col = (k) => Array.from({ length: d.nPhotolysis }, (_, r) => d.photolysis[r * PHOTOLYSIS_STRIDE + k]); // prettier-ignore
  assert.deepEqual([...new Set(col(PHOTOLYSIS_F.SOURCE))], [2], 'photon');
  assert.deepEqual([...new Set(col(PHOTOLYSIS_F.FRAME))], [3], 'fired between frames 3 and 4');
  step(c);
  assert.equal(delivery(c), null, 'not again on frame 5');
});

test('the snapshot cap drops and counts; a load drops the record', () => {
  const c = core('knallgas_3d');
  delivery(c);
  // Energy-0 photon kicks of every bonded pair: the same pairs each time, no motion.
  const inject = () => ask(c, { type: 'inject', mode: 0, elA: 255, elB: 255, energy: 0 });
  for (let f = 0; f < 2; f++) {
    for (let k = 0; k < 6; k++) inject();
    step(c);
  }
  const info = ask(c, { type: 'photolysisInfo' });
  assert.ok(info.hits > MAX_SNAP_PHOTOLYSIS && info.overflow === 0, JSON.stringify(info));
  assert.equal(delivery(c).nPhotolysis, MAX_SNAP_PHOTOLYSIS);
  assert.equal(ask(c, { type: 'photolysisInfo' }).snapshotDropped, info.hits - MAX_SNAP_PHOTOLYSIS);
  inject();
  step(c);
  c.submit({ type: 'loadScene', id: 'knallgas_3d', idBase: ID_BASE });
  assert.equal(delivery(c), null, 'a load starts a new record');
  assert.deepEqual(ask(c, { type: 'photolysisInfo' }), { hits: 0, overflow: 0, snapshotDropped: 0 }); // prettier-ignore
});
