/**
 * The Radiation context's Snapshot listener on the real vendored Wasm_Build
 * through the Sim_Worker core (subatomic-expansion task 3.13; Req 17.4, 17.5,
 * 17.8, 18.4, 18.5), atom_builder with the layer on at load:
 * - an α beam and an isotropic γ source send exactly their scheduled
 *   `particle` Commands, each spawned (an id, no refusal) and logged
 *   frame-stamped;
 * - a Geiger_Counter on the beam counts every α once from the Track_Deliveries'
 *   track vertices (task 3.28: one per Snapshot, so a Snapshot the page
 *   mirror skips still counts), and the γ rays that cross it, and calls
 *   `onGeigerHit` per hit;
 * - the same session replays to the same hits, and the CLI run of the
 *   logged Commands (`qas_sim --commands`) reaches the worker's state hash;
 * - a Snapshot with the layer off sends nothing and mirrors no particle;
 * - a new epoch removes the sources and the detector;
 * - a Neutron_Source (task 3.32) sends its bursts as `emitNucleon` Commands
 *   by the same schedule; its thermal beam is captured by ¹H and its 20 MeV
 *   proton beam by the Cl⁻, and the logged session replays on the CLI.
 * **Validates: Requirements 17.4, 17.5, 17.8, 18.4, 18.5, 33.1, 33.2, 33.3**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from '#sim/simCore.js';
import { decodeSnapshot } from '#sim/simProtocol.js';
import { mirroredParticles } from '#sim/particleMirror.js';
import { radiationListener, radiationStats, radiationTracks } from './sandboxFieldRadiationBind.js';
import * as src from './sandboxFieldRadiationSource.js';
import { emissionFrame } from '#sim/radiationSchedule.js';
import { geiger, onGeigerHit, placeGeiger, removeGeiger } from './sandboxFieldRadiationGeiger.js';

const WASM = fileURLToPath(
  new URL('../../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url),
);
const BIN = fileURLToPath(new URL('../../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const hex = (/** @type {bigint} */ h) => h.toString(16).padStart(16, '0');
const FRAMES = 150;

/** The core's next Snapshot, decoded from a plain buffer, and its Track_Delivery (task 3.28). */
function next(core) {
  const { len, fill, tracks } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return { s: decodeSnapshot(buf), tracks };
}
const snap = (core) => next(core).s;

/**
 * atom_builder with an α beam at (300, 600) along +x, a γ source, a detector at
 * x = 600. The page mirror reads every `seen`-th Snapshot only (the newest-only
 * read skipping the rest); every Track_Delivery reaches the counter.
 */
function session(seen = 1) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  const replies = [];
  const send = (/** @type {object} */ args) =>
    core.submit({ type: 'particle', ...args }, (v) => replies.push(v));
  const mirror = radiationListener(/** @type {any} */ (undefined), send);
  const counter = radiationTracks(() => {}); // the Track_Buffer is rendererTracks.test.js's
  let k = 0;
  const listen = ({ s, tracks }) => {
    if (k++ % seen === 0) mirror(s);
    if (tracks) counter(tracks);
  };
  src.chooseSourceKind('alpha');
  src.placeSource({ x: 300, y: 600, z: 0 }, [1, 0, 0], 0);
  src.chooseSourceKind('gamma');
  src.placeSource({ x: 300, y: 600, z: 0 }, null, 0);
  placeGeiger({ x: 600, y: 600, z: 0 }, [2000, 1200, 0]);
  /** @type {any[]} */
  const hits = [];
  const off = onGeigerHit((e) => hits.push(e));
  for (let f = 0; f < FRAMES; f++) {
    listen(next(core));
    core.submit({ type: 'step', n: 1 });
  }
  listen(next(core));
  off();
  /** @type {any[]} */
  let log = [];
  core.submit({ type: 'eventLog' }, (v) => (log = v));
  return { core, replies, hits, log, placed: src.sources().slice() };
}

/**
 * The Snapshot frames source `s` emits at, one Snapshot a frame to `last`:
 * the first frame at or after each of its random emission times (task 3.16).
 */
function emitFrames(/** @type {any} */ s, last = FRAMES) {
  const out = [];
  for (let n = 0, t = emissionFrame(s, 0); t <= last; t = emissionFrame(s, ++n)) out.push(Math.ceil(t)); // prettier-ignore
  return out;
}

beforeEach(() => {
  src.clearSources();
  removeGeiger();
});

test('the sources send their scheduled particles; the counter counts the beam and the rays', () => {
  const { core, replies, hits, log, placed } = session();
  // α 1/s and γ 4/s on average from frame 0, at random times, to the last Snapshot at 150.
  const [alphaAt, gammaAt] = placed.map((s) => emitFrames(s));
  const want = { alpha: alphaAt.length, photon: gammaAt.length };
  assert.ok(want.alpha >= 1 && want.photon > want.alpha, JSON.stringify(want));
  const sent = log.filter((e) => e.cmd.type === 'particle');
  const by = (k) => sent.filter((e) => e.cmd.kind === k).length;
  assert.deepEqual([by('alpha'), by('photon')], [want.alpha, want.photon]);
  assert.equal(replies.length, sent.length);
  assert.ok(replies.every(Number.isInteger), `ids, no refusal: ${replies}`);
  assert.deepEqual(
    sent.filter((e) => e.cmd.kind === 'alpha').map((e) => e.frame),
    alphaAt,
    'stamped with the frame they were applied at',
  );
  const charged = hits.filter((h) => h.kind === 'charged');
  const alphaIds = new Set(
    sent.flatMap((e, i) => (e.cmd.kind === 'alpha' ? [replies[i]] : [])),
  );
  assert.equal(
    charged.filter((h) => alphaIds.has(h.id)).length,
    want.alpha,
    'every α crosses the disc once; interaction secondaries are separate',
  );
  const photons = hits.filter((h) => h.kind === 'photon');
  assert.ok(photons.length < want.photon, `the rays that cross: ${photons.length}`);
  assert.ok(photons.every((h) => Math.abs(h.keV - 661.657) < 1e-6));
  assert.deepEqual(
    hits.map((h) => h.total),
    hits.map((_, i) => i + 1),
  );
  assert.equal(core.st.frame, FRAMES);
});

test('Snapshots the page mirror never reads still count: every Track_Delivery reaches the counter', () => {
  const before = radiationStats();
  const sparse = session(3); // the mirror reads one Snapshot in three (task 3.13's finding)
  const after = radiationStats();
  // The sources send at the Snapshots the mirror reads (task 3.16: their times are random,
  // so a sparser mirror sends later and is compared with its own sends).
  const alphas = sparse.log.filter((e) => e.cmd.type === 'particle' && e.cmd.kind === 'alpha');
  assert.ok(alphas.length >= 1 && alphas.every((e) => e.frame % 3 === 0), 'sent at read Snapshots');
  const charged = sparse.hits.filter((h) => h.kind === 'charged');
  assert.ok(charged.length >= alphas.length, 'all α hits plus any interaction secondaries');
  assert.ok(
    charged.every((h) => h.frame % 3 !== 0),
    'each counted from a Snapshot never read',
  );
  assert.equal(after.snapshots - before.snapshots, Math.ceil((FRAMES + 1) / 3));
  assert.ok(after.deliveries > before.deliveries && after.lost === before.lost, 'none lost');
});

test('the session replays to the same hits; the CLI reaches the same state hash', () => {
  const a = session();
  src.clearSources();
  removeGeiger();
  const b = session();
  assert.deepEqual(
    b.hits.map((h) => [h.id, h.kind, h.frame]),
    a.hits.map((h) => [h.id, h.kind, h.frame]),
  );
  assert.equal(b.core.stateHash(), a.core.stateHash());
  if (!existsSync(BIN)) return;
  const entries = a.log
    .filter((e) => e.cmd.type === 'particle')
    .map(({ frame, cmd: { type, kind, x, y, z, dx, dy, dz, ke } }) => ({
      ...{ atFrame: frame, type, kind, x, y, z, dx, dy, dz, ke },
    }));
  const file = join(mkdtempSync(join(tmpdir(), 'qas-3.13-')), 'commands.json');
  writeFileSync(file, JSON.stringify(entries));
  const argv = ['atom_builder', String(FRAMES), '--commands', file, '--no-timing', '--state-hash'];
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.trim().split('\n').at(-1), `HASH\t${hex(a.core.stateHash())}`);
  const plain = spawnSync(BIN, [...argv.slice(0, 2), ...argv.slice(4)], { encoding: 'utf8' });
  assert.notEqual(plain.stderr.trim().split('\n').at(-1), `HASH\t${hex(a.core.stateHash())}`);
});

test('a Neutron_Source sends emitNucleon bursts that capture and replay on the CLI (task 3.32)', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  core.submit({ type: 'crossSectionScale', scale: 1e12 });
  /** @type {any[]} */
  const replies = [];
  const send = (/** @type {object} */ args, type = 'particle') =>
    core.submit({ type, ...args }, (v) => replies.push([type, v]));
  const listen = radiationListener(/** @type {any} */ (undefined), send);
  src.chooseSourceKind('n-thermal');
  src.placeSource({ x: 970, y: 380, z: 0 }, [1, 0, 0], 0); // at the lone ¹H (1000, 380)
  src.chooseSourceKind('p-20');
  src.placeSource({ x: 760, y: 780, z: 0 }, [1, 0, 0], 0); // at the Cl⁻ (836.08, 780)
  for (let f = 0; f < FRAMES; f++) {
    listen(snap(core));
    core.submit({ type: 'step', n: 1 });
  }
  listen(snap(core));
  /** @type {any[]} */
  let log = [];
  core.submit({ type: 'eventLog' }, (v) => (log = v));
  const bursts = log.filter((e) => e.cmd.type === 'emitNucleon');
  const total = (/** @type {string} */ k) =>
    bursts.filter((e) => e.cmd.kind === k).reduce((a, e) => a + e.cmd.count, 0);
  // 4 and 2 per second on average from frame 0 to the last Snapshot at 150 (task 3.16).
  const due = src.sources().map((s) => emitFrames(s).length);
  assert.deepEqual([total('neutron'), total('proton')], due);
  assert.ok(
    bursts.every((e) => e.cmd.spectrum === (e.cmd.kind === 'neutron' ? 'thermal' : 'mono')),
  );
  assert.ok(replies.every(([t, v]) => t === 'emitNucleon' && Number.isInteger(v) && v >= 1), `${replies}`); // prettier-ignore
  /** @type {any} */
  let info = null;
  core.submit({ type: 'captureInfo', id: 706, z: 17, n: 18 }, (v) => (info = v));
  assert.ok(info.protons >= 1 && info.captured > info.protons, `captures ${JSON.stringify(info)}`);
  if (!existsSync(BIN)) return;
  const kept = new Set(['emitNucleon', 'crossSectionScale']);
  const entries = log
    .filter((e) => kept.has(e.cmd.type))
    .map(({ frame, cmd: { atFrame, ...c } }) => ({ atFrame: frame, ...c }));
  const file = join(mkdtempSync(join(tmpdir(), 'qas-3.32-')), 'commands.json');
  writeFileSync(file, JSON.stringify(entries));
  const argv = ['atom_builder', String(FRAMES), '--commands', file, '--no-timing', '--state-hash'];
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.trim().split('\n').at(-1), `HASH\t${hex(core.stateHash())}`);
});

test('with the layer off nothing is sent or mirrored; a new epoch removes the sources', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  const sent = [];
  const listen = radiationListener(/** @type {any} */ (undefined), (a) => sent.push(a));
  src.placeSource({ x: 300, y: 600, z: 0 }, null, 0);
  placeGeiger({ x: 600, y: 600, z: 0 }, [2000, 1200, 0]);
  core.submit({ type: 'subatomic', on: false });
  listen(snap(core));
  assert.deepEqual([sent.length, mirroredParticles().n], [0, 0]);
  core.submit({ type: 'subatomic', on: true });
  listen(snap(core));
  assert.equal(sent.length, 1, 'the layer back on: the first emission');
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  listen(snap(core));
  assert.deepEqual([src.sources().length, geiger()], [0, null]);
});
