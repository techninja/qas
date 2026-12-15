/**
 * Full_Tier structure and tier agreement (task 11.1, Req 26.3, 27.1): the
 * ground states of each Z form one contiguous run of N (the kernel's
 * "outside the listed range" test needs it), and every Detailed_Tier
 * Nuclide appears in the Full_Tier with the same mass, half-life and decay
 * modes (branches compared per daughter).
 * @module scripts/tables/subatomic/fullAgree
 */
import { MAX_Z, branchFraction } from './fullLayout.js';

/**
 * Problems of the per-Z ground-state N ranges; fills `range` (Z → [min, max]).
 * @param {any[][]} rows @param {Map<number, [number, number]>} range
 */
export function rangeErrors(rows, range) {
  const errs = [];
  for (let z = 0; z <= MAX_Z; z++) {
    const ns = rows.filter((r) => r[0] === z && r[2] === 0).map((r) => r[1]);
    if (!ns.length) {
      errs.push(`Z ${z}: no ground state`);
      continue;
    }
    const [lo, hi] = [Math.min(...ns), Math.max(...ns)];
    if (hi - lo + 1 !== ns.length) errs.push(`Z ${z}: ground-state N ${lo}–${hi} has gaps`);
    range.set(z, [lo, hi]);
  }
  return errs;
}

/**
 * Branch per daughter of the Full_Tier modes, skipping unknown (`?`) items
 * and a B+ item that is the total of listed e+ and EC parts. `approx` lists
 * the daughters whose value is approximate (`~`), which are not compared.
 * @param {any[][]} modes
 */
export function fullBranches(modes) {
  const parts = modes.some((m) => m[0] === 'e+' || m[0] === 'EC');
  const by = new Map(),
    approx = new Set();
  for (const [key, text, , zd, nd] of modes) {
    if (text === '?' || zd === null || (key === 'B+' && parts)) continue;
    const k = `${zd}-${nd}`;
    by.set(k, (by.get(k) ?? 0) + branchFraction(text));
    if (text.startsWith('~')) approx.add(k);
  }
  return { by, approx };
}

/**
 * @param {any[][]} rows - Full_Tier JSON rows
 * @param {any} detailed - Detailed_Tier document
 */
export function agreementErrors(rows, detailed) {
  const errs = [];
  const at = new Map(rows.map((r) => [`${r[0]}-${r[1]}-${r[2]}`, r]));
  const ids = new Map(detailed.nuclides.map((e) => [e.id, e]));
  for (const r of rows)
    if (r[10] !== null && !ids.has(r[10])) errs.push(`${r[3]}: no Detailed ${r[10]}`);
  for (const d of detailed.nuclides) {
    const r = at.get(`${d.z}-${d.n}-${d.isomer}`);
    const id = `${d.id} (Detailed_Tier)`;
    if (!r || r[10] !== d.id) {
      errs.push(`${id}: not linked from a Full_Tier row`);
      continue;
    }
    if (r[5] !== d.mass_u || Number(`${r[6]}e-6`) !== d.mass_unc_u)
      errs.push(`${id}: mass differs`);
    const hl = r[7];
    const same = d.stable
      ? hl[0] === 'stbl'
      : hl[0] === d.half_life.value &&
        hl[1] === d.half_life.unit &&
        hl[2] === d.half_life.unc &&
        Math.abs(hl[3] - d.half_life_s) <= 1e-9 * d.half_life_s;
    if (!same) errs.push(`${id}: half-life differs`);
    const want = new Map();
    for (const m of [...d.modes, ...(d.unmodelled_modes ?? [])]) {
      const dd = ids.get(m.daughter);
      const k = `${dd.z}-${dd.n}`;
      want.set(k, (want.get(k) ?? 0) + m.branch);
    }
    const { by, approx } = fullBranches(r[9]);
    const keys = [...new Set([...want.keys(), ...by.keys()])];
    for (const k of keys) {
      if (!want.has(k) || !by.has(k)) errs.push(`${id}: decay to ${k} in one tier only`);
      else if (!approx.has(k) && Math.abs(want.get(k) - by.get(k)) > 1e-9)
        errs.push(`${id}: branch to ${k} is ${want.get(k)} (Detailed), ${by.get(k)} (Full)`);
    }
  }
  return errs;
}
