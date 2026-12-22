/**
 * Phase C validation metrics over CLI_Harness IX and PR rows.
 * The rows come from the kernel's Interaction_Log and Photon_Rays, so these
 * checks measure the command path rather than a duplicate interaction model.
 * @module scripts/validate/tests/subCMetrics
 */
export const HC_EV_NM = 1239.8419843320026;
export const RYDBERG_M_INV = 1.0967758e7;
export const COMPTON_PM = 2.42631023867;
export const ANNIHILATION_KEV = 510.99895;
export const TOL = Object.freeze({ balmerNm: 1e-6, photoKev: 1e-12, comptonPm: 1e-9, annihilationKev: 1e-3, opposite: 1e-12 }); // prettier-ignore
const g = (x, n = 8) => (Number.isFinite(x) ? +x.toPrecision(n) : x);
const norm = (v) => Math.hypot(...v);
const direction = (r) => {
  const v = [r[4] - r[1], r[5] - r[2], r[6] - r[3]];
  const n = norm(v);
  return v.map((x) => x / n);
};
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const wavelengthNm = (ray) => HC_EV_NM / ray[7];

/** Rydberg wavelength in nm for `upper` → `lower`. */
export const rydbergNm = (lower, upper) =>
  1e9 / (RYDBERG_M_INV * (1 / lower ** 2 - 1 / upper ** 2));

/** One emitted Balmer line against the Rydberg formula. */
export function balmerMetric(upper, rays) {
  const reference = rydbergNm(2, upper);
  const escaped = rays.filter((r) => (r[8] & 1) !== 0 && r[7] > 0);
  const observed =
    escaped
      .map(wavelengthNm)
      .sort((a, b) => Math.abs(a - reference) - Math.abs(b - reference))[0] ?? NaN;
  const error = Math.abs(observed - reference);
  return {
    pass: error <= TOL.balmerNm,
    metrics: { [`H${upper}_nm`]: g(observed), [`H${upper}_error_nm`]: g(error, 4) },
    expected: { [`H${upper}_rydberg_nm`]: `${g(reference)} ± ${TOL.balmerNm} nm` },
    detail: `H n=${upper}→2: ${g(observed)} nm vs Rydberg ${g(reference)} nm; |Δ| ${g(error, 4)} nm`,
  };
}

/** Below/above-threshold photoelectric probes. */
export function photoelectricMetric(below, above) {
  const lo = below.filter((r) => r[1] === 5);
  const hi = above.filter((r) => r[1] === 5);
  const row = hi[0];
  const residual = row ? Math.abs(row[11] - (row[8] - row[9])) : NaN;
  const pass = lo.length === 0 && hi.length === 1 && residual <= TOL.photoKev;
  return {
    pass,
    metrics: { below_photoelectrons: lo.length, above_photoelectrons: hi.length, threshold_ev: g((row?.[9] ?? NaN) * 1e3), electron_ke_residual_kev: g(residual, 4) }, // prettier-ignore
    expected: { threshold_behavior: `0 below, 1 above; |K−(E−B)| ≤ ${TOL.photoKev} keV` },
    detail: `photoelectric: below ${lo.length}, above ${hi.length}; B ${g((row?.[9] ?? NaN) * 1e3)} eV, K residual ${g(residual, 4)} keV`,
  };
}

/** One Compton event and its incoming/scattered Photon_Rays. */
export function comptonMetric(interactions, rays) {
  const events = interactions.filter((r) => r[1] === 6);
  const incoming = rays.find((r) => (r[8] & 4) !== 0);
  const at = incoming ? incoming.slice(4, 7) : [];
  const outgoing = incoming
    ? rays.find((r) => r !== incoming && norm(r.slice(1, 4).map((x, i) => x - at[i])) < 1e-7)
    : null;
  const event = events[0];
  const scatteredEv = incoming?.[7] ?? NaN;
  // A scattered PR row records the photon's post-interaction energy. Recover
  // the incident energy from the IX event's recoil-electron energy.
  const incidentEv = event ? scatteredEv + event[8] * 1e3 : NaN;
  const c = incoming && outgoing ? dot(direction(incoming), direction(outgoing)) : NaN;
  const observed = HC_EV_NM * 1e3 * (1 / scatteredEv - 1 / incidentEv);
  const expected = COMPTON_PM * (1 - c);
  const error = Math.abs(observed - expected);
  const energyResidual = outgoing ? Math.abs(outgoing[7] - scatteredEv) : NaN;
  const pass = events.length >= 1 && error <= TOL.comptonPm && energyResidual <= 1e-6;
  return {
    pass,
    metrics: { events: events.length, angle_deg: g(Math.acos(c) * 180 / Math.PI), shift_pm: g(observed), shift_error_pm: g(error, 4), energy_residual_ev: g(energyResidual, 4) }, // prettier-ignore
    expected: { compton_shift_pm: `λC(1−cos θ), |Δ| ≤ ${TOL.comptonPm} pm` },
    detail: `Compton θ ${g((Math.acos(c) * 180) / Math.PI)}°, shift ${g(observed)} pm vs ${g(expected)} pm; |Δ| ${g(error, 4)} pm`,
  };
}

/** One stopped-positron annihilation and its tagged Photon_Rays. */
export function annihilationMetric(interactions, rays) {
  const events = interactions.filter((r) => r[1] === 7);
  const pair = rays.filter((r) => (r[8] & 8) !== 0);
  const energies = pair.map((r) => r[7] * 1e-3);
  const energyError = energies.length
    ? Math.max(...energies.map((e) => Math.abs(e - ANNIHILATION_KEV)))
    : NaN;
  const opposite =
    pair.length === 2 ? norm(direction(pair[0]).map((x, i) => x + direction(pair[1])[i])) : NaN;
  const pass =
    events.length === 1 &&
    pair.length === 2 &&
    energyError <= TOL.annihilationKev &&
    opposite <= TOL.opposite;
  return {
    pass,
    metrics: { photons: pair.length, mean_energy_kev: g(energies.reduce((a, b) => a + b, 0) / energies.length), max_energy_error_kev: g(energyError, 4), momentum_unit_residual: g(opposite, 4) }, // prettier-ignore
    expected: {
      annihilation: `2 × ${ANNIHILATION_KEV} keV ± ${TOL.annihilationKev} keV; |u₁+u₂| ≤ ${TOL.opposite}`,
    },
    detail: `annihilation: ${pair.length} photons, mean ${g(energies.reduce((a, b) => a + b, 0) / energies.length)} keV; max |ΔE| ${g(energyError, 4)} keV, |u₁+u₂| ${g(opposite, 4)}`,
  };
}
