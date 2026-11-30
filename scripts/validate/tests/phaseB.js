/**
 * Phase B Target_Tests T42–T48.
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed through `seedReport` of
 * `../phaseReport.js` (Req 8.2–8.4).
 *
 * - T42 (Req 24.2): `qas_sim <mol_*> --relax --config <ctx.config>` for H₂O,
 *   HF, HCl, NH₃ and NaCl (one molecule in a 4000 pm box, FIRE at 0 K); each
 *   |μ| (`dipole_D` of the molecule) against its `dipole.*` entry within
 *   Reference_Tolerance. A relaxation that does not reach the FIRE force
 *   tolerance fails its molecule. The run header's `charge_model` is
 *   reported, so the SQE QEq fallback (HF, HCl, NaCl have no HSTF row) is
 *   visible per molecule.
 * - T43 (Req 22.5): `nacl_crystal` (4×4×4 rock-salt cells) relaxed at 0 K
 *   under `ctx.config` over a box-scale scan (`--relax --box-scale s`;
 *   `--relax` keeps the box fixed), the E(a) minimum fitted by a parabola
 *   (`scanT43`). U = (E_ion_ref − E*)/256 against `nacl.lattice_energy`
 *   (Born–Haber at 0 K from NIST-JANAF, IE, EA) and a* against
 *   `nacl.lattice_constant` (564.02 pm), both within Reference_Tolerance.
 *   E_ion_ref is the kernel energy of the same ions infinitely apart at ±1
 *   (`e_ion_ref_kj`: 0 for fixed charges and EEQBC, the QEq atomic term
 *   under the SQE QEq fallback). A failed Charge_Model solve fails T43.
 * - T44 (Req 24.3): `water_dimer` and `mol_h2o` relaxed under the same
 *   preset; D_e = 2·E(monomer) − E(dimer) against `water_dimer.D_e`
 *   (20.88 kJ/mol, CCSD(T)/CBS) within Reference_Tolerance, and R_OO between
 *   the two O atoms compared with `water_dimer.R_OO` (291.2 pm, Klopper et
 *   al. 2000; `T44_R_OO_REF`, task 5.31). R_OO gates T44 while the approved
 *   T44 `definition` row is in "Approved Threshold Updates" (task 5.39).
 * - T45 (Req 24.4, 24.5): `water_liquid` H_Bond_Count, in `phaseBT45.js`.
 * - T46 (Req 25.1, 25.2): `oil_water` like-neighbour gain, in `phaseBT46.js`.
 * - T47 (Req 25.3, 25.4): `nh3_hcl` NH₄⁺Cl⁻ ion pairs, in `phaseBT47.js`.
 *   T45–T47 are Matrix_Sweep-backed with a Seed_Sweep +0..+5.
 * - T48 (Req 26.1, 26.2): `water_liquid --bench` cost ratio and phase
 *   fractions, in `phaseBT48.js` (exclusive single-process runs).
 *
 * Relaxations are deterministic, so these tests have no seed axis and call
 * the CLI directly, as T27 does for its Path_Profile.
 * @module scripts/validate/tests/phaseB
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { parseRelax } from '../parse.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { parseApprovals, readUpgradeTodo } from '../thresholdApprovals.js';
import { withConfig } from './baseline.js';
import { T45 } from './phaseBT45.js';
import { T46 } from './phaseBT46.js';
import { T47 } from './phaseBT47.js';
import { T48 } from './phaseBT48.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'B';
/** T42 molecules: scene, formula of the reported molecule, reference entry. */
export const T42_MOLECULES = Object.freeze([
  { scene: 'mol_h2o', formula: 'H2O', ref: 'dipole.H2O' },
  { scene: 'mol_hf', formula: 'HF', ref: 'dipole.HF' },
  { scene: 'mol_hcl', formula: 'HCl', ref: 'dipole.HCl' },
  { scene: 'mol_nh3', formula: 'H3N', ref: 'dipole.NH3' },
  { scene: 'mol_nacl', formula: 'ClNa', ref: 'dipole.NaCl' },
]);
/** Box edge of the molecule scenes (pm). */
export const MOL_BOX = 4000;
/** T44 reference entry of the binding energy. */
export const T44_DE_REF = 'water_dimer.D_e';
/**
 * T44 reference entry of the O···O distance (task 5.31): Klopper et al. 2000,
 * R_e = 291.2 ± 0.5 pm. Miliordos & Xantheas 2015 (the `water_dimer.D_e`
 * source) give their geometries only in material that was not accessible.
 * R_OO gates T44 once the T44 `definition` Threshold_Update (task 5.31,
 * approved 2026-11-29, applied by task 5.39) has its row in
 * "Approved Threshold Updates" of UPGRADE_TODO.md; without it R_OO is only
 * reported against this band.
 */
export const T44_R_OO_REF = 'water_dimer.R_OO';
/**
 * True when "Approved Threshold Updates" holds the T44 `definition` row whose
 * new value is the `water_dimer.R_OO` reference (291.2 pm).
 * @param {string} md - Text of `UPGRADE_TODO.md`. @param {number} rRef
 */
export const t44RooApproved = (md, rRef) =>
  parseApprovals(md).some((a) => a.test === 'T44' && a.key === 'definition' && a.value === rRef);
const fmt = (/** @type {number | null | undefined} */ x) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : (+x.toPrecision(4)).toString();
/**
 * Relax `scene` under `ctx.config` and parse the report.
 * @param {string} scene @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function relaxScene(scene, ctx = {}, run = defaultRun) {
  const { stdout } = await run(withConfig([scene, '--relax'], ctx.config));
  return parseRelax(stdout);
}
/** Model label of a relax report: `charge_model` plus the fallback detail. @param {import('../parse.js').Relax} r */
const modelOf = (r) =>
  r.header.charge_model === 'qeq-fallback' ? `qeq-fallback (${r.chargeDetail})` : r.header.charge_model ?? '?';
/**
 * T42 check of one molecule's relax report against its entry.
 * @param {{ scene: string, formula: string, ref: string }} mol
 * @param {import('../parse.js').Relax} r @param {any} [entry]
 */
export function checkDipole(mol, r, entry = refEntry(mol.ref)) {
  const band = bandOf(entry);
  const m = r.molecules.find((x) => x.formula === mol.formula);
  const mu = m?.dipoleD ?? null;
  const ok = mu !== null && withinBand(mu, band);
  const why = !m ? `no ${mol.formula} molecule` : !r.converged ? `not converged (fmax ${r.header.fmax_kj_pm})` : '';
  const pass = ok && r.converged;
  return {
    pass,
    mu,
    model: modelOf(r),
    band,
    text: `${mol.scene}: ${pass ? 'PASS' : 'FAIL'} dipole_D=${fmt(mu)} ref=${fmt(band.reference)} band=${band.text} model=${modelOf(r)}${why ? ` (${why})` : ''}`,
  };
}
/** T42: every molecule's relaxed |μ| within its band. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT42(ctx = {}, run = defaultRun) {
  /** @type {Record<string, unknown>} */ const metrics = {};
  /** @type {Record<string, string>} */ const expected = {};
  const lines = [];
  let pass = true;
  for (const mol of T42_MOLECULES) {
    try {
      const c = checkDipole(mol, await relaxScene(mol.scene, ctx, run));
      metrics[`${mol.formula}_dipole_D`] = c.mu === null ? null : +c.mu.toPrecision(6);
      metrics[`${mol.formula}_model`] = c.model;
      expected[mol.ref] = c.band.text;
      lines.push(c.text);
      pass &&= c.pass;
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      pass = false;
      metrics[`${mol.formula}_exit`] = e.code;
      lines.push(`${mol.scene}: FAIL ${stderrDetail(e.stderr)}`);
    }
  }
  return { pass, metrics, expected, detail: lines.join('\n  ') };
}
/** Minimum-image distance (pm) in the cubic molecule box. */
const micDist = (/** @type {{x:number,y:number,z:number}} */ a, /** @type {{x:number,y:number,z:number}} */ b, L = MOL_BOX) =>
  Math.hypot(...[a.x - b.x, a.y - b.y, a.z - b.z].map((d) => d - L * Math.round(d / L)));
/**
 * T44 check from the dimer and monomer relax reports.
 * Passes when D_e is within its Reference_Tolerance band and both
 * relaxations converged, and, while the T44 R_OO approval row exists in
 * `md`, R_OO is within its band; without the row R_OO is only reported.
 * @param {import('../parse.js').Relax} dimer @param {import('../parse.js').Relax} mono @param {any} [entry]
 * @param {any} [rEntry]
 * @param {string} [md] - Text of `UPGRADE_TODO.md` (default: the repo file).
 */
export function checkT44(
  dimer,
  mono,
  entry = refEntry(T44_DE_REF),
  rEntry = refEntry(T44_R_OO_REF),
  md = readUpgradeTodo(),
) {
  const band = bandOf(entry);
  const rBand = bandOf(rEntry);
  const de = 2 * mono.eKj - dimer.eKj;
  const os = dimer.atoms.filter((a) => a.el === 'O');
  const rOO = os.length === 2 ? micDist(os[0], os[1]) : null;
  const conv = dimer.converged && mono.converged;
  const deOk = withinBand(de, band);
  const rOk = rOO !== null && withinBand(rOO, rBand);
  // R_OO gates only while the approved T44 `definition` row exists (task 5.39).
  const rGates = t44RooApproved(md, rBand.reference);
  const pass = deOk && conv && (!rGates || rOk);
  const why = conv ? '' : ` (not converged: dimer fmax ${dimer.header.fmax_kj_pm}, monomer fmax ${mono.header.fmax_kj_pm})`;
  return {
    pass,
    metrics: {
      D_e_kj: Number.isFinite(de) ? +de.toPrecision(6) : null,
      R_OO_pm: rOO === null ? null : +rOO.toPrecision(6),
      model: modelOf(dimer),
      dimer_steps: Number(dimer.header.steps),
      converged: conv,
    },
    expected: { [entry.id]: band.text, [rEntry.id]: rBand.text },
    detail: [
      `D_e=${fmt(de)} kJ/mol ref=${fmt(band.reference)} band=${band.text} → ${deOk ? 'PASS' : 'FAIL'}${why}`,
      rGates
        ? `R_OO=${fmt(rOO)} pm ref=${fmt(rBand.reference)} band=${rBand.text} → ${rOk ? 'PASS' : 'FAIL'} (approved Threshold_Update)`
        : `R_OO=${fmt(rOO)} pm ref=${fmt(rBand.reference)} band=${rBand.text} → ${rOk ? 'in band' : 'out of band'}; reported, not gating (no approval row)`,
      `model=${modelOf(dimer)} E_dimer=${fmt(dimer.eKj)} E_monomer=${fmt(mono.eKj)} kJ/mol`,
    ].join('\n  '),
  };
}
/** T44: relax `water_dimer` and `mol_h2o`. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT44(ctx = {}, run = defaultRun) {
  try {
    return checkT44(await relaxScene('water_dimer', ctx, run), await relaxScene('mol_h2o', ctx, run));
  } catch (e) {
    if (e instanceof SimError)
      return { pass: false, metrics: { exit: e.code }, expected: {}, detail: stderrDetail(e.stderr) };
    throw e;
  }
}
// ── T43: NaCl crystal lattice energy and lattice constant ────────────────────
/** T43 scene: 4×4×4 rock-salt cells, 256 Na⁺ + 256 Cl⁻. */
export const T43_SCENE = 'nacl_crystal';
/** Conventional cells per box edge (a = box edge / 4). */
export const T43_CELLS = 4;
/** Formula units (Na–Cl pairs) of the scene. */
export const T43_FU = 256;
/** Reference entries. */
export const T43_U_REF = 'nacl.lattice_energy';
export const T43_A_REF = 'nacl.lattice_constant';
/** Coarse box-scale grid 0.84…1.16, step 0.02 (a = 473.8…654.3 pm). */
export const T43_COARSE = Object.freeze(Array.from({ length: 17 }, (_, k) => +(0.84 + 0.02 * k).toFixed(3)));
/** Fine grid: 5 scales at this step around the coarse parabola vertex. */
export const T43_FINE_STEP = 0.004;
/** FIRE step cap per scan point (`--relax-steps`). */
export const T43_STEPS = 2000;
/** Concurrent CLI processes of a scan. */
const T43_JOBS = 8;

/**
 * @typedef {{ s: number, a: number, e: number, eRef: number, converged: boolean,
 *             chargeFailed: boolean, steps: number, qNa: number | null, model: string }} ScanPoint
 */
/**
 * One scan point: `nacl_crystal --relax --box-scale s` under `ctx.config`.
 * @param {number} s @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 * @returns {Promise<ScanPoint>}
 */
export async function relaxAtScale(s, ctx = {}, run = defaultRun) {
  const args = [T43_SCENE, '--relax', '--box-scale', String(s), '--relax-steps', String(T43_STEPS)];
  const r = parseRelax((await run(withConfig(args, ctx.config))).stdout);
  const na = r.atoms.filter((x) => x.el === 'Na');
  return {
    s,
    a: Number(r.header.width_pm) / T43_CELLS,
    e: r.eKj,
    eRef: Number(r.header.e_ion_ref_kj),
    converged: r.converged,
    chargeFailed: r.header.charge_failed === '1',
    steps: Number(r.header.steps),
    qNa: na.length ? na.reduce((t, x) => t + x.q, 0) / na.length : null,
    model: modelOf(r),
  };
}
/** Map `f` over `xs` with at most `jobs` pending at once, results in order. */
async function pool(/** @type {number[]} */ xs, /** @type {(x: number) => Promise<ScanPoint>} */ f, jobs = T43_JOBS) {
  /** @type {ScanPoint[]} */ const out = [];
  for (let i = 0; i < xs.length; i += jobs) out.push(...(await Promise.all(xs.slice(i, i + jobs).map(f))));
  return out;
}
/**
 * Least-squares parabola E = c0 + c1·x + c2·x² through (x, E) with x = a − a₀
 * (a₀ the mean a); vertex (a*, E*) when c2 > 0, else null.
 * @param {{ a: number, e: number }[]} pts
 */
export function parabolaVertex(pts) {
  const a0 = pts.reduce((t, p) => t + p.a, 0) / pts.length;
  // Normal equations of the 3-parameter fit.
  const S = [0, 0, 0, 0, 0];
  const T = [0, 0, 0];
  for (const p of pts) {
    const x = p.a - a0;
    for (let k = 0; k < 5; k++) S[k] += x ** k;
    for (let k = 0; k < 3; k++) T[k] += p.e * x ** k;
  }
  const M = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
  const det3 = (/** @type {number[][]} */ m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det3(M);
  if (!(Math.abs(d) > 0)) return null;
  const col = (/** @type {number} */ j) => det3(M.map((row, i) => row.map((v, k) => (k === j ? T[i] : v)))) / d;
  const [c0, c1, c2] = [col(0), col(1), col(2)];
  if (!(c2 > 0)) return null;
  const x = -c1 / (2 * c2);
  return { a: a0 + x, e: c0 + c1 * x + c2 * x * x, curvature: c2 };
}
/**
 * Box-scale scan of `nacl_crystal` and its E(a) minimum.
 *
 * Method (`--relax` relaxes positions at a fixed box, so the box is
 * scanned): every point is a FIRE relaxation at 0 K (≤ T43_STEPS steps) of
 * the crystal with box and coordinates scaled by s. Coarse grid T43_COARSE;
 * its lowest converged point must have two converged, higher neighbours
 * (minimum bracketed). The parabola through those three gives a centre,
 * and 5 fine points at ±1, ±2 T43_FINE_STEP around it (all converged) are
 * fitted by least squares; the vertex is the lattice constant a* and the
 * minimum energy E*, which must lie inside the fine range. A failed
 * Charge_Model solve at any coarse point fails the scan before the fine grid.
 * @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function scanT43(ctx = {}, run = defaultRun) {
  const at = (/** @type {number} */ s) => relaxAtScale(s, ctx, run);
  const coarse = await pool([...T43_COARSE], at);
  const failed = coarse.find((p) => p.chargeFailed);
  if (failed) return { coarse, fine: [], vertex: null, why: `Charge_Model solve failed at box_scale ${failed.s} (${failed.model})` };
  const ok = coarse.map((p) => p.converged);
  let k = -1;
  coarse.forEach((p, i) => { if (ok[i] && (k < 0 || p.e < coarse[k].e)) k = i; });
  if (k <= 0 || k >= coarse.length - 1 || !ok[k - 1] || !ok[k + 1] || coarse[k - 1].e <= coarse[k].e || coarse[k + 1].e <= coarse[k].e)
    return { coarse, fine: [], vertex: null, why: `E(a) minimum not bracketed by converged coarse points (lowest at box_scale ${coarse[k]?.s ?? 'none'})` };
  const v3 = parabolaVertex(coarse.slice(k - 1, k + 2));
  const s0 = coarse[k].s;
  const sc = v3 ? +((v3.a / coarse[k].a) * s0).toFixed(3) : s0;
  const fineS = [-2, -1, 0, 1, 2].map((j) => +(sc + j * T43_FINE_STEP).toFixed(4));
  const fine = await pool(fineS, at);
  const bad = fine.find((p) => !p.converged || p.chargeFailed);
  if (bad) return { coarse, fine, vertex: null, why: `fine point box_scale ${bad.s} not converged${bad.chargeFailed ? ' (Charge_Model solve failed)' : ''}` };
  const v = parabolaVertex(fine);
  if (!v || v.a < fine[0].a || v.a > fine[fine.length - 1].a)
    return { coarse, fine, vertex: v, why: 'fine-grid parabola has no minimum inside the fine range' };
  return { coarse, fine, vertex: v, why: '' };
}
/**
 * T43 check of a scan: U = (E_ion_ref − E*)/256 and a* against their entries.
 * @param {Awaited<ReturnType<typeof scanT43>>} scan @param {any} [uEntry] @param {any} [aEntry]
 */
export function checkT43(scan, uEntry = refEntry(T43_U_REF), aEntry = refEntry(T43_A_REF)) {
  const uBand = bandOf(uEntry);
  const aBand = bandOf(aEntry);
  const pts = [...scan.coarse, ...scan.fine];
  const p0 = pts[0];
  const v = scan.why ? null : scan.vertex;
  const u = v && p0 ? (p0.eRef - v.e) / T43_FU : null;
  const a = v ? v.a : null;
  // Point nearest the vertex (or box_scale 1) for the charges.
  const near = pts.reduce((b, p) => (Math.abs(p.a - (a ?? 564.02)) < Math.abs(b.a - (a ?? 564.02)) ? p : b), p0);
  const uOk = u !== null && withinBand(u, uBand);
  const aOk = a !== null && withinBand(a, aBand);
  const table = scan.coarse
    .map((p) => `s=${p.s} a=${fmt(p.a)} E/N=${fmt(p.e / T43_FU)}${p.converged ? '' : p.chargeFailed ? ' (charge solve failed)' : ' (unconverged)'}`)
    .join('; ');
  return {
    pass: uOk && aOk,
    metrics: {
      lattice_energy_kj: u === null ? null : +u.toPrecision(6),
      lattice_constant_pm: a === null ? null : +a.toPrecision(6),
      e_min_per_fu_kj: v ? +(v.e / T43_FU).toPrecision(6) : null,
      e_ion_ref_per_fu_kj: p0 ? +(p0.eRef / T43_FU).toPrecision(6) : null,
      q_na_e: near?.qNa === null || near?.qNa === undefined ? null : +near.qNa.toPrecision(4),
      model: p0?.model ?? '?',
      unconverged_points: pts.filter((p) => !p.converged).length,
      scan_points: pts.length,
    },
    expected: { [uEntry.id]: uBand.text, [aEntry.id]: aBand.text },
    detail: [
      `U_lattice=${fmt(u)} kJ/mol ref=${fmt(uBand.reference)} band=${uBand.text} → ${uOk ? 'PASS' : 'FAIL'}`,
      `a=${fmt(a)} pm ref=${fmt(aBand.reference)} band=${aBand.text} → ${aOk ? 'PASS' : 'FAIL'}`,
      `model=${p0?.model ?? '?'} q_Na=${fmt(near?.qNa)} e (at box_scale ${near?.s}) E_ion_ref/N=${fmt(p0 ? p0.eRef / T43_FU : null)} kJ/mol${scan.why ? `; ${scan.why}` : ''}`,
      `coarse scan: ${table}`,
    ].join('\n  '),
  };
}
/** T43: box-scale scan of `nacl_crystal` under `ctx.config`. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT43(ctx = {}, run = defaultRun) {
  try {
    return checkT43(await scanT43(ctx, run));
  } catch (e) {
    if (e instanceof SimError)
      return { pass: false, metrics: { exit: e.code }, expected: {}, detail: stderrDetail(e.stderr) };
    throw e;
  }
}
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'T42',
    kind: 'target',
    name: 'gas-phase dipole moments of H₂O, HF, HCl, NH₃, NaCl (--relax)',
    run: (ctx) => runT42(ctx),
  },
  {
    id: 'T43',
    kind: 'target',
    name: 'NaCl crystal lattice energy and lattice constant (--relax box-scale scan)',
    run: (ctx) => runT43(ctx),
  },
  {
    id: 'T44',
    kind: 'target',
    name: 'water dimer binding energy and O···O distance (--relax)',
    run: (ctx) => runT44(ctx),
  },
  T45,
  T46,
  T47,
  T48,
]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
