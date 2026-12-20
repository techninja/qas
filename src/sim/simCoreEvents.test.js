/**
 * The Radiation_Delivery through the Sim_Worker core (subatomic-expansion
 * task 13.1, Req 44.3, 44.4) on the real vendored wasm: every frame's
 * Particle_Births since the previous snapshot reach its delivery bit for
 * bit and once, a spawn between two frames first; the Decay, Capture and
 * Interaction_Event rows arrive with the slot column as the page id and the
 * kernel rows untouched; a delivery with births or events alone is built; a
 * layer-off step reads none of the five exports; the snapshot caps drop and
 * count; the publisher transfers every typed array once.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { BIRTH_F, BIRTH_STRIDE, MAX_SNAP_BIRTHS } from './simProtocolTracks.js';
import { EVENT_LOGS, deliveryBuffers, radiationDelivery } from './simCoreEvents.js';
import { trackRecord } from './simCoreTracks.js';
import { createPublisher } from './simWorkerPublish.js';
import { DECAY_STRIDE } from './simCoreDecayCmds.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {ArrayLike<number>} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));
const ID_BASE = 900;
const P = (kind, x, y, z, dx, dy, dz, ke) => ({ type: 'particle', kind, x, y, z, dx, dy, dz, ke });
const POSITRON = P('positron', 300, 900, 0, 0.3, -1, 0.2, 20);
const NEUTRON = P('neutron', 400, 1000, 0, 1, 0.2, 0, 2.53e-5);
/** The parity script's frame-0 α past atom_builder's lone H, and the neutron its ¹H captures. */
const ALPHA_PAST_H = P('alpha', 600, 380, 0, 1, 0, 0, 5000);
const NEUTRON_AT_H = P('neutron', 999.8, 377.2, -0.4, 1, 0, 0, 2.53e-5);

/** A core over `wasm` with `scene` loaded. */
function core(scene = 'atom_builder', wasm = kernel) {
  const c = createSimCore(wasm, () => out.memory);
  c.submit({ type: 'loadScene', id: scene, idBase: ID_BASE });
  return c;
}
const ask = (c, cmd) => {
  let v;
  c.submit(cmd, (r) => (v = r));
  return v;
};
const step = (c) => c.submit({ type: 'step', n: 1 });
/** The next snapshot's Radiation_Delivery. */
const delivery = (c) => c.snapshot().tracks;
const kernelLogs = () => EVENT_LOGS.map((l) => Array.from(kernel[l.read]()));
/** Kernel rows with the slot column as the page id, as the delivery carries them. */
function translated(c, flat, log) {
  const rows = Array.from(flat);
  for (let o = log.slot; o < rows.length; o += log.stride) rows[o] = c.slotToId.get(rows[o]) ?? -1;
  return rows;
}

test('every frame’s Particle_Births reach the next delivery bit for bit, once', () => {
  const c = core();
  delivery(c);
  for (const p of [POSITRON, NEUTRON]) ask(c, p);
  step(c);
  const b1 = Array.from(kernel.get_particle_births());
  ask(c, ALPHA_PAST_H);
  step(c);
  const b2 = Array.from(kernel.get_particle_births());
  // The spawns between the frames come first: the positron, the neutron, then the 511 keV pair.
  assert.deepEqual([b1[BIRTH_F.KIND], b1[BIRTH_F.KE], b1[BIRTH_STRIDE + BIRTH_F.KIND]], [2, 20, 4]);
  assert.ok(b1.length >= 4 * BIRTH_STRIDE && b2[BIRTH_F.KIND] === 3, `${b1.length} ${b2[1]}`);
  const d = delivery(c);
  assert.equal(d.nBirths, (b1.length + b2.length) / BIRTH_STRIDE);
  assert.deepEqual(bits(d.births), bits([...b1, ...b2]));
  assert.ok(d.nTrackVerts > 0 && d.nPhotonRays >= 2, 'the Track_Delivery parts are kept');
  assert.equal(delivery(c), null, 'handed over once');
  const info = ask(c, { type: 'trackInfo' });
  assert.deepEqual([info.births, info.birthOverflow], [d.nBirths, 0]);
  assert.deepEqual(
    bits(ask(c, { type: 'particleBirths' })),
    bits(b2),
    'the read is the last frame’s',
  );
});

test('the event rows carry page ids; the kernel rows are untouched', () => {
  const c = core();
  ask(c, { type: 'crossSectionScale', scale: 1e12 });
  delivery(c);
  for (const p of [ALPHA_PAST_H, NEUTRON_AT_H]) ask(c, p);
  step(c);
  const f1 = kernelLogs();
  ask(c, { type: 'decayScale', scale: 1e40 }); // every radioactive atom decays at the next boundary
  step(c);
  const f2 = kernelLogs();
  const d = delivery(c);
  const counts = [d.nDecay, d.nCapture, d.nInteract];
  assert.ok(
    counts.every((n) => n > 0),
    `decays, captures, interactions: ${counts}`,
  );
  const got = [d.decayEvents, d.captureEvents, d.interactEvents];
  for (const [i, log] of EVENT_LOGS.entries()) {
    const want = [...translated(c, f1[i], log), ...translated(c, f2[i], log)];
    assert.equal(counts[i], want.length / log.stride, log.key);
    assert.deepEqual(bits(got[i]), bits(want), log.key);
    const slots = new Set(f2[i].filter((_, k) => k % log.stride === log.slot));
    for (const s of slots)
      if (s >= 0) assert.ok(c.slotToId.get(s) >= ID_BASE, `${log.key} slot ${s}`);
  }
  assert.deepEqual(kernelLogs(), f2, 'the kernel rows keep their slots');
});

test('births or events alone make a delivery; none makes no delivery', () => {
  const c = core();
  delivery(c);
  ask(c, NEUTRON);
  step(c);
  const d = delivery(c);
  assert.deepEqual(
    [d?.nBirths, d?.nTrackVerts, d?.nPhotonRays],
    [1, 0, 0],
    'a neutron leaves no vertex',
  );
  assert.equal(delivery(c), null);
  // A Decay_Event alone, as an electron capture with only its neutrino gives.
  const r = trackRecord(c);
  r.decays.push(...Array.from({ length: DECAY_STRIDE }, (_, k) => k));
  const e = radiationDelivery(c, { verts: [], rays: [], nv: 0, nr: 0 });
  assert.deepEqual([e?.nDecay, e?.nBirths, e?.decayEvents.length], [1, 0, DECAY_STRIDE]);
});

test('a layer-off step reads no birth or event export; the snapshot caps drop and count', () => {
  const calls = new Map();
  const counted = new Proxy(kernel, {
    get(t, k) {
      const v = /** @type {any} */ (t)[k];
      if (typeof v !== 'function') return v;
      return (/** @type {any[]} */ ...a) => (calls.set(k, (calls.get(k) ?? 0) + 1), v(...a));
    },
  });
  const off = core('water_cluster', counted);
  calls.clear();
  for (let k = 0; k < 5; k++) step(off);
  const reads = ['wasm_birth_len', 'get_particle_births', ...EVENT_LOGS.map((l) => l.read)];
  assert.deepEqual(
    reads.map((k) => calls.get(k) ?? 0),
    [0, 0, 0, 0, 0],
  );
  assert.equal(calls.get('wasm_get_subatomic'), 5, 'one layer test per step');
  assert.equal(delivery(off), null);
  // 5 frames of 500 photons: 2500 births, 2048 in the snapshot, 452 dropped and counted.
  const c = core();
  delivery(c);
  const ph = (k) => P('photon', 1000, 600, 0, Math.cos(k), Math.sin(k), 0.2, 1);
  for (let f = 0; f < 5; f++) {
    for (let k = 0; k < 500; k++) ask(c, ph(k));
    step(c);
  }
  const d = delivery(c);
  const info = ask(c, { type: 'trackInfo' });
  assert.equal(d.nBirths, Math.min(MAX_SNAP_BIRTHS, info.births));
  assert.ok(info.births > 0);
  assert.equal(info.snapshotDropped[2], Math.max(0, info.births - d.nBirths));
});

test('the publisher posts a births-only delivery and transfers each typed array once', () => {
  const c = core();
  /** @type {{ m: any, t: Transferable[] }[]} */
  const posts = [];
  const pub = createPublisher(c, { post: (m, t = []) => posts.push({ m, t }) }, () => 0);
  pub.setTransport(false);
  ask(c, NEUTRON);
  step(c);
  pub.ack();
  pub.publish(true);
  const sent = posts.filter((p) => p.m.type === 'tracks');
  assert.equal(sent.length, 1);
  const { m, t } = sent[0];
  assert.deepEqual([m.nBirths, m.nTrackVerts, m.births[BIRTH_F.KIND]], [1, 0, 4]);
  assert.equal(new Set(t).size, 7, 'the six blocks of task 13.1 and the photolysis hits (15.8)');
  assert.deepEqual(t, deliveryBuffers(m));
  assert.doesNotThrow(() => structuredClone(m, { transfer: t }));
});
