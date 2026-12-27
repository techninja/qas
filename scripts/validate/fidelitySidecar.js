/**
 * Fidelity_Report sidecar document and method notes (split from fidelity.js).
 * @module scripts/validate/fidelitySidecar
 */
import { relative } from 'node:path';
import { ROOT } from '../toolchain/probe.js';
import { tally } from './fidelityTests.js';
import { ARGON, DRIFT, ITEM_METRICS, METRICS, VEL, WATER } from './fidelityMetrics.js';

/** Method notes by metric block key, then the general rules. */
const METHOD_BLOCKS = {
  water: `water: ${WATER.scene} bath ${WATER.bath} K, frames ${WATER.frames.join(' and ')}; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over ${WATER.frames[1] - WATER.frames[0]} frames (1.5 fs each).`,
  argon: `Ar₂: ${ARGON.scene} at ${ARGON.bath} K bath, ${ARGON.frames} frames, ${ARGON.seeds} seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr ${ARGON.dr} pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).`,
  vel: `BAOAB: ${VEL.scene} ${VEL.frames} frames with --atoms, frames ≥ ${VEL.from} every ${VEL.every}th; in-plane speeds vs Rayleigh (MB marginal) by two-sample KS D, per-element T vs bath.`,
  table:
    "BOND_TABLE pair metrics: r0, De, and ω = α·√(2De/μ) (IUPAC atomic weights) of each pair whose entry differs between the variants, from `BOND_TABLE` with the preset's `pair_overrides` (config.rs) applied; no simulation. Only like-kind reference entries (r_e, D_e, ω_e) count.",
  path: 'Path_Profile barriers: `qas_sim --path-profile <reaction> --config <preset>` per variant (oh_h2, h_h2, o_h2), `barrier_nr_kj` when printed else `barrier_kj`, against the REF1 `rxn.<reaction>.barrier` entries; no Matrix_Sweep.',
  so: 'Spin–orbit Path_Profiles: `qas_sim --path-profile <reaction> --config <preset>` per variant (oh_h2, cl_h2, o_h2); `so.<r>.barrier`/`.reaction` are the full `barrier_kj`/`reaction_kj` (spin–orbit term included under a preset with it) against the REF2 `rxn.<r>.barrier_so`/`reaction_energy_so` entries (T66); `so.<r>.barrier_nr` is `barrier_nr_kj` (else `barrier_kj`) against the REF1 `rxn.<r>.barrier` (T27/T29); no Matrix_Sweep.',
  drift: `T15 drift: ${DRIFT.scene} ${DRIFT.frames} frames, γ = 0, etot_drift_max against 0.`,
};
const METHOD = [
  'Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.',
  'Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.',
];

/**
 * The `.json` sidecar (and input of `renderMarkdown`) of one report.
 * @param {Record<string, any>} r  Report inputs gathered by `fidelity.main`.
 * @param {Record<string, any>} b  Baseline_Test records and the sweep.
 */
export function buildSidecar(r, b) {
  const { args, canonical, date, doc, entries, metrics, extra, pairs, v } = r;
  const { tests, details, approvedUpdates, required, rb, rc, ids, sweep } = b;
  const strip = (/** @type {Record<string, any>} */ r) =>
    Object.fromEntries(
      Object.entries(r).map(([id, x]) => [
        id,
        { pass: x.pass, metric: x.metric, expected: x.expected },
      ]),
    );
  return {
    item: args.item,
    canonicalItem: canonical,
    baseline: args.baseline,
    candidate: args.candidate,
    generated: date.toISOString(),
    referenceVersion: `realism.v${doc.version}`,
    referenceIds: [...new Set(metrics.map((m) => m.ref).filter(Boolean))],
    unmeasured: entries.map((e) => e.id).filter((id) => !metrics.some((m) => m.ref === id)),
    ...(pairs.length ? { pairs } : {}),
    metrics,
    score: v.score,
    realismGain: v.realismGain,
    baselineTests: {
      base: tally(rb, ids),
      cand: tally(rc, ids),
      required,
      failing: v.failing,
      unapproved: v.unapproved,
      missing: v.missing,
      knownFailures: tests.filter((t) => t.knownFailure).map((t) => t.id),
      approvedUpdates,
      results: { base: strip(rb), cand: strip(rc) },
    },
    failingDetails: details,
    verdict: v.verdict,
    sweep: {
      cells: sweep.cells,
      jsonlPath: relative(ROOT, sweep.jsonlPath),
      matrixPath: sweep.matrixPath ? relative(ROOT, sweep.matrixPath) : null,
    },
    method: [
      ...new Set([
        ...ITEM_METRICS[canonical].map((id) => METRICS[id].block),
        ...(extra.length
          ? [canonical === 'leps' ? 'path' : canonical === 'so' ? 'so' : 'table']
          : []),
      ]),
    ]
      .map((k) => METHOD_BLOCKS[k])
      .concat(METHOD),
  };
}
