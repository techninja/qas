/**
 * The Energy_Histogram's reference spectra (subatomic-expansion task 13.18;
 * Req 45.8, 45.6, 45.7; design Component 26 "Reference spectra"), through
 * the Sim_Worker core on the real vendored Wasm_Build: each scene loads and
 * steps there, and every Snapshot's Radiation_Delivery goes into the
 * Radiation_Analysis store and a "since open" histogram, as on the page. A
 * placed source sends the page's own emissions (`dueEmissions`, `emission`,
 * `nucleonEmission`) before each step. Each line lies within one bin of its
 * reference energy, and each β continuum ends at or below its endpoint
 * tick, which lies within one bin of the reference endpoint.
 * - tritium_decay: the ³H continuum and its 18.59 keV endpoint.
 * - decay_chain: ²¹⁰Bi to 1161.2 keV (illustrative), the ²²Na positrons to
 *   545.7 keV, the ²²Na γ line at 1274.5 keV and the ²¹⁰Po α line near
 *   5.30 MeV, one count per α decay. Finding: at the scene's Range_Scale
 *   10⁷ every positron leaves the box before it stops, so no 511 keV
 *   photon is born; the β⁺ source below gives that line.
 * - neutron_activation: the ¹²⁸I continua with an endpoint per fed level
 *   and the free neutron's; the capture γ rays illustrative (split E*). The
 *   scene holds no ¹H, so its 2224.6 keV count is its ¹H captures, none.
 * - n + ¹H: water_cluster with the layer on, a thermal Neutron_Source and a
 *   Cross_Section_Scale of 10¹⁰: one 2224.6 keV line count per capture on ¹H.
 * - superheavy_chain: the three α lines near 11.71, 10.85 and 10.21 MeV,
 *   12 counts each, illustrative.
 * - The α, β⁻, β⁺ and γ sources in atom_builder: lines at 5485.56 keV,
 *   661.657 keV and the annihilation line at m_ec², and continua to 545.9
 *   and 545.7 keV.
 * **Validates: Requirements 45.8, 45.6, 45.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from './simCoreCaptureCmds.js';
import { DECAY_COLUMNS } from './simCoreDecayCmds.js';
import { createRadiationStore, ingestRadiation } from './radiationIngest.js';
import { N_BINS, binOf, createHistogram, syncHistogram } from './radiationHistogram.js';
import { histogramLines, illustrativeKinds } from './radiationHistogramLines.js';
import { M_E_KEV, emission, sourceKind } from './radiationSources.js';
import { dueEmissions, sceneKey, sourceSeed } from './radiationSchedule.js';
import { nucleonEmission } from './radiationNucleons.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const [PHOTON, ELECTRON, POSITRON, ALPHA] = [0, 1, 2, 3];
const CX = Object.fromEntries(['z0', 'n0'].map((k) => [k, CAPTURE_COLUMNS.indexOf(k)]));
const DX = Object.fromEntries(
  ['z0', 'mode', 'level_kev'].map((k) => [k, DECAY_COLUMNS.indexOf(k)]),
);

/**
 * Run `scene` for `frames` through the worker core, with placed `sources`
 * (kind keys) at the box centre, and histogram every birth since the load.
 * @param {string} scene @param {number} frames
 * @param {{ sources?: string[], layer?: boolean, xs?: number }} [o]
 */
function run(scene, frames, { sources = [], layer = false, xs } = {}) {
  const c = createSimCore(kernel, () => out.memory);
  c.submit({ type: 'loadScene', id: scene, idBase: 1000 });
  if (layer) c.submit({ type: 'subatomic', on: true });
  if (xs) c.submit({ type: 'crossSectionScale', scale: xs });
  const m = JSON.parse(kernel.wasm_get_scene_meta(scene));
  const [x, y, z] = [m.width_pm / 2, m.height_pm / 2, m.depth_pm / 2];
  const list = sources.map((kind, i) => ({ id: i + 1, seed: sourceSeed(i + 1, sceneKey(scene)), kind, x, y, z, dir: null, f0: 0, n: 0 })); // prettier-ignore
  const s = createRadiationStore();
  let hCaptures = 0;
  for (let f = 0; f < frames; f++) {
    for (const src of list) {
      const { emit, skip } = dueEmissions(src, f);
      const k = /** @type {any} */ (sourceKind(src.kind));
      src.n += skip;
      if (!k.spectrum)
        for (let i = 0; i < emit; i++) c.submit({ type: 'particle', ...emission(src, src.n++, m.depth_pm) }); // prettier-ignore
      else if (emit) c.submit({ type: 'emitNucleon', ...nucleonEmission(src, k, emit) });
      if (k.spectrum) src.n += emit;
    }
    c.submit({ type: 'step', n: 1 });
    const d = c.snapshot().tracks;
    if (!d) continue;
    for (let r = 0; r < d.nCapture; r++) {
      const o = r * CAPTURE_STRIDE;
      if (d.captureEvents[o + CX.z0] === 1 && d.captureEvents[o + CX.n0] === 0) hCaptures++;
    }
    ingestRadiation(s, d);
  }
  const h = createHistogram();
  syncHistogram(h, s, { frames: Infinity, since: { epoch: s.epoch, frame: 0 }, now: s.frame });
  return {
    s,
    h,
    hCaptures,
    ...histogramLines(h, s.parents),
    illus: illustrativeKinds(h, s.parents),
  };
}

/** Within one bin of the reference energy `keV` (Req 45.8). */
const nearBin = (
  /** @type {number} */ bin,
  /** @type {number} */ keV,
  /** @type {string} */ what,
) => assert.ok(Math.abs(bin - binOf(keV)) <= 1, `${what}: bin ${bin}, reference ${binOf(keV)}`);
/** The line labelled `text`. @param {{ lines: any[] }} r @param {string} text */
function line(r, text) {
  const l = r.lines.find((x) => x.text === text);
  assert.ok(l, `no line "${text}" in ${JSON.stringify(r.lines.map((x) => x.text))}`);
  return l;
}
/** The births of `kind` above `bin`, of parent `parent` (all parents when undefined). */
function above(/** @type {any} */ h, kind, bin, parent = undefined) {
  let n = 0;
  for (let b = bin + 1; b < N_BINS; b++)
    for (const [p, c] of h.cells.get(kind * N_BINS + b) ?? [])
      if (parent === undefined || p === parent) n += c;
  return n + (parent === undefined ? h.over[kind] : 0);
}
/** Each tick's continuum ends at or below it. @param {{ h: any, ticks: any[] }} r */
const continuaEnd = (r) => r.ticks.forEach((t) => assert.equal(above(r.h, t.kind, t.bin, t.parent), 0, t.text)); // prettier-ignore

test('tritium_decay: the ³H β⁻ continuum ends at its 18.59 keV endpoint tick', () => {
  const r = run('tritium_decay', 1200);
  const tick = r.ticks.find((t) => t.text === '³H endpoint 18.59 keV');
  assert.ok(tick && r.ticks.length === 1, JSON.stringify(r.ticks));
  nearBin(tick.bin, 18.59, 'endpoint');
  continuaEnd(r);
  assert.ok(r.h.totals[ELECTRON] > 20 && r.s.total >= r.h.totals[ELECTRON], 'the β⁻ births are counted; interactions may add secondaries'); // prettier-ignore
  assert.deepEqual([r.lines, r.illus[ELECTRON]], [[], false], 'a continuum, not a line; measured');
});

test('decay_chain: the ²²Na γ and ²¹⁰Po α lines, the ²¹⁰Bi and ²²Na endpoints, and no 511 keV line', () => {
  const r = run('decay_chain', 3600);
  const gamma = line(r, '²²Na γ 1274.5 keV');
  nearBin(gamma.bin, 1274.5, '²²Na γ');
  assert.ok(
    gamma.count >= 10 && gamma.count <= r.h.totals[PHOTON],
    'the ²²Na γ line among interaction photons',
  );
  const po = line(r, '²¹⁰Po α 5.30 MeV');
  nearBin(po.bin, 5304, '²¹⁰Po α');
  const poDecays = r.s.parents.filter((p) => p.type === 'decay' && p.row[DX.z0] === 84 && p.row[DX.mode] === 0); // prettier-ignore
  assert.equal(
    po.count,
    poDecays.reduce((a, p) => a + p.count, 0),
    'one count per ²¹⁰Po α decay',
  );
  assert.ok(po.count >= 10 && !po.illustrative, `${po.count} α`);
  const bi = r.ticks.find((t) => t.text === '²¹⁰Bi endpoint 1161.2 keV');
  const na = r.ticks.find((t) => t.text.startsWith('²²Na endpoint'));
  assert.ok(bi?.illustrative && na && !na.illustrative, JSON.stringify(r.ticks));
  nearBin(bi.bin, 1161.2, '²¹⁰Bi endpoint');
  nearBin(na.bin, 545.7, '²²Na β⁺ endpoint');
  assert.deepEqual([bi.kind, na.kind], [ELECTRON, POSITRON]);
  continuaEnd(r);
  assert.ok(
    r.illus[ELECTRON] && !r.illus[ALPHA],
    'the ²¹⁰Bi series is illustrative (Full_Tier only)',
  );
  assert.equal(r.h.cells.get(PHOTON * N_BINS + binOf(M_E_KEV)), undefined, 'Range_Scale 10⁷: no positron stops in the box'); // prettier-ignore
});

test('neutron_activation: the ¹²⁸I continua end at their endpoints; no ¹H, no 2224.6 keV count', () => {
  const r = run('neutron_activation', 3600);
  const i128 = r.ticks.filter((t) => t.text.startsWith('¹²⁸I endpoint'));
  assert.ok(i128.length >= 2 && i128.every((t) => t.kind === ELECTRON), JSON.stringify(r.ticks));
  // Q_β⁻ of ¹²⁸I (AME2020) less the level each decay fed.
  for (const t of i128) nearBin(t.bin, 2122.5 - r.s.parents[t.parent].row[DX.level_kev], t.text);
  assert.ok(i128.some((t) => t.text === '¹²⁸I endpoint 2122.5 keV'));
  assert.ok(
    r.ticks.some((t) => t.text === '¹n endpoint 782.3 keV'),
    'free neutrons decay in flight',
  );
  continuaEnd(r);
  assert.ok(r.illus[PHOTON], 'the ¹²⁷I capture γ rays split E* by illustrative draws');
  assert.equal(r.hCaptures, 0);
  assert.equal(
    r.h.cells.get(PHOTON * N_BINS + binOf(2224.6)),
    undefined,
    'a count per ¹H capture: none',
  );
});

test('n + ¹H: a 2224.6 keV line with one count per capture on ¹H', () => {
  const r = run('water_cluster', 1200, { sources: ['n-thermal'], layer: true, xs: 1e10 });
  // The photon carries E* = S_n = 2224.57 keV less the deuteron's recoil, E*²/2Mc² = 1.32 keV.
  const l = line(r, 'n + ¹H → ²H γ 2223.2 keV');
  nearBin(l.bin, 2224.6, 'n + ¹H γ');
  assert.ok(r.hCaptures >= 10 && l.count === r.hCaptures && !l.illustrative, `${l.count} of ${r.hCaptures}`); // prettier-ignore
});

test('superheavy_chain: three α lines near 11.71, 10.85 and 10.21 MeV, 12 counts each, illustrative', () => {
  const r = run('superheavy_chain', 7200);
  const want = [['²⁹⁴Og α 11.71 MeV', 11706], ['²⁹⁰Lv α 10.85 MeV', 10845], ['²⁸⁶Fl α 10.21 MeV', 10210]]; // prettier-ignore
  for (const [text, keV] of want) {
    const l = line(r, /** @type {string} */ (text));
    nearBin(l.bin, /** @type {number} */ (keV), /** @type {string} */ (text));
    assert.deepEqual([l.count, l.illustrative], [12, true], /** @type {string} */ (text));
  }
  assert.equal(r.lines.filter((l) => l.kind === ALPHA).length, 3);
  assert.deepEqual([r.h.totals[ALPHA], r.illus[ALPHA]], [36, true]);
});

test('the α, β⁻, β⁺ and γ sources: 5485.56 and 661.657 keV lines, the annihilation line, continua to 545.9 and 545.7 keV', () => {
  const r = run('atom_builder', 1200, { sources: ['alpha', 'beta-', 'beta+', 'gamma'] });
  const a = line(r, 'α 5.49 MeV (source or beam)');
  const g = line(r, 'γ 661.7 keV (source or beam)');
  const ann = line(r, 'annihilation γ 511.0 keV');
  [[a, 5485.56], [g, 661.657], [ann, M_E_KEV]].forEach(([l, keV]) => nearBin(l.bin, keV, l.text)); // prettier-ignore
  assert.equal(a.count, r.h.totals[ALPHA]);
  assert.ok(
    ann.count >= 6 && ann.count % 2 === 0,
    `${ann.count} annihilation photons, two per positron`,
  );
  assert.deepEqual(
    [above(r.h, ELECTRON, binOf(545.9), -1), above(r.h, POSITRON, binOf(545.7))],
    [0, 0],
  );
  assert.ok(r.h.totals[ELECTRON] > 20 && r.h.totals[POSITRON] > 10);
  assert.deepEqual(
    [r.ticks, r.illus],
    [[], Array(6).fill(false)],
    'no Decay_Event, nothing illustrative',
  );
});
