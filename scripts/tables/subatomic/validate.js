/**
 * Nuclide_Table checks (Req 7.1, 7.5, 7.6; Property 9): every entry has a
 * cited source and the uncertainty of its mass, half-life and Q-values;
 * every decay names a daughter in the table and conserves nucleon number
 * and charge with its emitted and absorbed particles; every Q-value matches
 * the tabulated masses. Each message starts with the entry id.
 * @module scripts/tables/subatomic/validate
 */
import { MODE, PARTICLE } from './modes.js';
import { CDF_POINTS, ME_KEV } from './betaSpectrum.js';
import { U_KEV } from './entry.js';
const fin = (/** @type {any} */ x) => typeof x === 'number' && Number.isFinite(x);
const unc = (/** @type {any} */ x) => fin(x) && x >= 0;
const sum = (/** @type {number[]} */ l) => l.reduce((s, x) => s + x, 0);
const sumOf = (/** @type {string[]} */ ps, /** @type {number} */ k) =>
  sum(ps.map((p) => PARTICLE[p][k]));
/** Problems of one decay mode `m` of entry `e`. */
function modeErrors(e, m, ids) {
  const id = `${e.id} ${m.mode}`;
  const errs = [];
  const shape = MODE[m.mode];
  if (!shape) return [`${id}: unknown mode`];
  if (!fin(m.branch) || m.branch <= 0 || m.branch > 1)
    errs.push(`${id}: branch ${m.branch} not in (0, 1]`);
  if (!fin(m.q_kev) || !(m.q_kev > 0))
    errs.push(`${id}: Q-value ${m.q_kev} missing or not positive`);
  if (!unc(m.q_unc_kev)) errs.push(`${id}: missing Q-value uncertainty`);
  const d = ids.get(m.daughter);
  if (!d) return [...errs, `${id}: daughter ${m.daughter} not in the table`];
  const dz = e.z + sumOf(m.absorbed, 1) - (d.z + sumOf(m.emitted, 1));
  if (dz !== 0)
    errs.push(`${id}: charge not conserved (Z ${e.z} → ${d.z} with ${m.emitted.join('+')})`);
  if (e.a - sumOf(m.absorbed, 0) !== d.a + sumOf(m.emitted, 0)) {
    errs.push(
      `${id}: nucleon number not conserved (A ${e.a} → ${d.a} with ${m.emitted.join('+')})`,
    );
  }
  if (d.z - e.z !== shape.dz || d.a - e.a !== shape.da)
    errs.push(`${id}: daughter ${d.id} is not the ${m.mode} daughter`);
  const he4 = m.mode === 'alpha' ? ids.get('He-4') : null;
  if (m.mode === 'alpha' && !he4) errs.push(`${id}: He-4 not in the table`);
  if (fin(m.q_kev) && (m.mode !== 'alpha' || he4)) {
    const dm =
      (e.mass_u - d.mass_u - (he4?.mass_u ?? 0)) * U_KEV - (m.mode === 'beta+' ? 2 * ME_KEV : 0);
    const sig = Math.hypot(e.mass_unc_u, d.mass_unc_u, he4?.mass_unc_u ?? 0) * U_KEV;
    if (Math.abs(dm - m.q_kev) > 3 * Math.max(sig, m.q_unc_kev) + 1e-3) {
      errs.push(
        `${id}: Q-value ${m.q_kev} keV differs from the mass difference ${dm.toFixed(4)} keV`,
      );
    }
  }
  if (!m.levels?.length) return [...errs, `${id}: no fed level`];
  if (Math.abs(sum(m.levels.map((l) => l.branch)) - 1) > 1e-9)
    errs.push(`${id}: level branches do not sum to 1`);
  for (const l of m.levels) {
    const lid = `${id} level ${l.e_kev} keV`;
    if (
      !fin(l.e_kev) ||
      l.e_kev < 0 ||
      l.e_kev >= m.q_kev + (m.mode === 'beta+' ? 2 * ME_KEV : 0)
    ) {
      errs.push(`${lid}: level energy outside [0, Q)`);
    }
    if (!Array.isArray(l.gammas_kev) || !l.gammas_kev.every((g) => fin(g) && g > 0))
      errs.push(`${lid}: bad gammas`);
    else {
      // The cascade carries the level energy (the IT photon the isomer's), less nuclear recoil.
      const want = m.mode === 'it' ? m.q_kev : l.e_kev;
      const got = sum(l.gammas_kev);
      if (Math.abs(got - want) > 2e-3 * want + 1)
        errs.push(`${lid}: gamma cascade ${got} keV ≠ level energy ${want} keV`);
    }
    if (m.mode === 'beta-' || m.mode === 'beta+') {
      const c = l.cdf;
      const ok =
        Array.isArray(c) && c.length === CDF_POINTS && c[0] === 0 && c[CDF_POINTS - 1] === 1;
      if (!ok || c.some((v, k) => k && v < c[k - 1]))
        errs.push(`${lid}: beta CDF missing or not monotone`);
      if (!(l.particle_kev > 0)) errs.push(`${lid}: beta endpoint missing`);
    }
    if (m.mode === 'alpha' && !(l.particle_kev > 0)) errs.push(`${lid}: alpha energy missing`);
  }
  return errs;
}
/**
 * Every problem of a Nuclide_Table document, each naming the entry id.
 * @param {any} doc
 * @returns {string[]}
 */
export function validate(doc) {
  const errs = [];
  const list = Array.isArray(doc?.nuclides) ? doc.nuclides : [];
  if (!list.length) errs.push('nuclides: empty table');
  const ids = new Map(list.map((e) => [e.id, e]));
  if (ids.size !== list.length) errs.push('nuclides: duplicate ids');
  for (const [k, s] of Object.entries(doc?.sources ?? {})) {
    if (!s?.citation || !(s.url || s.doi))
      errs.push(`source ${k}: missing citation with url or doi`);
  }
  for (const [k, e] of list.entries()) {
    const id = e?.id ?? `nuclides[${k}]`;
    if (!e?.source?.citation || !(e.source.url || e.source.doi))
      errs.push(`${id}: missing source (citation with url or doi)`);
    if (!fin(e?.mass_u) || !(e.mass_u > 0)) errs.push(`${id}: missing atomic mass`);
    if (!unc(e?.mass_unc_u)) errs.push(`${id}: missing mass uncertainty`);
    if (e?.a !== e?.z + e?.n) errs.push(`${id}: A ≠ Z + N`);
    const modes = Array.isArray(e?.modes) ? e.modes : [];
    if (e?.stable) {
      if (e.half_life_s !== null || modes.length)
        errs.push(`${id}: stable entry with a half-life or decay modes`);
      continue;
    }
    if (!fin(e?.half_life_s) || !(e.half_life_s > 0)) errs.push(`${id}: missing half-life`);
    if (!unc(e?.half_life_unc_s)) errs.push(`${id}: missing half-life uncertainty`);
    // A mode the Decay_Engine does not model (¹²⁸Te's 2β⁻, task 3.33) names its daughter only.
    const other = Array.isArray(e?.unmodelled_modes) ? e.unmodelled_modes : [];
    if (!modes.length && !other.length) errs.push(`${id}: radioactive entry without a decay mode`);
    const b = sum([...modes, ...other].map((m) => m.branch ?? 0));
    if (modes.length + other.length && Math.abs(b - 1) > 2e-3)
      errs.push(`${id}: mode branches sum to ${b}`);
    for (const m of modes) errs.push(...modeErrors(e, m, ids));
    for (const m of other)
      if (!ids.has(m.daughter))
        errs.push(`${id} ${m.mode}: daughter ${m.daughter} not in the table`);
  }
  return errs;
}
