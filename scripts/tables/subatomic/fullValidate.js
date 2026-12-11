/**
 * Full_Tier checks (task 11.1, Req 7.5, 7.6, 26.1, 26.2, 27.1): sources
 * cited; each entry has a mass with its uncertainty and a consistent
 * half-life; every mode's daughter conserves nucleon number and charge with
 * its particles and is in the table or a Particle_Unbound_Nuclide; every
 * Q-value has an uncertainty and equals the mass difference within 1 eV
 * plus that uncertainty; the header counts and unbound list match. Each
 * message starts with the entry name.
 * @module scripts/tables/subatomic/fullValidate
 */
import { U_KEV } from './entry.js';
import { PARTICLE, kindOf } from './fullKinds.js';
import { emittedAtoms } from './fullQ.js';
import { agreementErrors, rangeErrors } from './fullAgree.js';

const fin = (/** @type {any} */ x) => typeof x === 'number' && Number.isFinite(x);
const BRANCH = /^(\?|[~<>]?[\d.]+(e-?\d+)?#?)$/;

/** Ground-state lookups over the JSON rows. @param {any[]} rows */
function index(rows) {
  const ground = rows.filter((r) => r[2] === 0);
  const gs = new Map(ground.map((r) => [`${r[0]}-${r[0] + r[1]}`, r]));
  const zOfSym = new Map(ground.map((r) => [r[3].replace(/^\d+/, ''), r[0]]));
  const mass = (/** @type {number} */ z, /** @type {number} */ a) => {
    const r = gs.get(`${z}-${a}`);
    return r && { u: r[5], unc: Number(`${r[6]}e-6`) };
  };
  return { gs, zOfSym, mass };
}

/**
 * Problems of mode `m` of row `r`. A daughter outside the listed N range
 * of its Z is a Particle_Unbound_Nuclide by definition (Req 7.6, 27.1).
 * @param {any[]} r @param {any[]} m @param {any} ix
 */
function modeErrors(r, m, ix) {
  const [z, n, , name] = r;
  const [key, branch, , zd, nd, q, qUnc, qSrc] = m;
  const id = `${name} ${key}`;
  const errs = [];
  if (!BRANCH.test(branch)) errs.push(`${id}: branch "${branch}" not understood`);
  let kind;
  try {
    kind = kindOf(key, ix.zOfSym);
  } catch (e) {
    return [`${id}: ${/** @type {Error} */ (e).message}`];
  }
  if (kind.dz === null)
    return zd === null && q === null ? errs : [...errs, `${id}: fission with a daughter`];
  const em = kind.cluster
    ? [[kind.cluster.a, kind.cluster.z]]
    : kind.emitted.map((p) => PARTICLE[p]);
  const absorbed = key === 'EC' ? 1 : 0;
  const sumA = em.reduce((s, p) => s + p[0], 0),
    sumZ = em.reduce((s, p) => s + p[1], 0);
  if (z - absorbed !== zd + sumZ || z + n !== zd + nd + sumA)
    errs.push(`${id}: daughter (Z ${zd}, N ${nd}) does not conserve charge and nucleon number`);
  const inTable = ix.gs.has(`${zd}-${zd + nd}`);
  const range = ix.range.get(zd);
  if (!inTable && range && nd >= range[0] && nd <= range[1])
    errs.push(`${id}: daughter inside the listed N range but missing`);
  if (q === null)
    return inTable ? [...errs, `${id}: no Q-value though the daughter is listed`] : errs;
  if (!fin(q) || !fin(qUnc) || qUnc < 0) errs.push(`${id}: Q-value or its uncertainty missing`);
  const parts = [[zd, zd + nd], ...emittedAtoms(kind)].map(([zz, aa]) => ix.mass(zz, aa));
  const parent = ix.mass(z, z + n);
  if (!parent || parts.some((p) => !p)) return [...errs, `${id}: Q-value without the masses`];
  const qm = (r[5] - parts.reduce((s, p) => s + p.u, 0)) * U_KEV;
  const tol = 1e-3 + (qSrc.startsWith('c') ? 0 : qUnc);
  if (Math.abs(qm - q) > tol)
    errs.push(`${id}: Q ${q} keV differs from the mass difference ${qm.toFixed(4)} keV`);
  return errs;
}

/**
 * Every problem of a Full_Tier document (and its agreement with the
 * Detailed_Tier document), each naming the entry.
 * @param {any} doc
 * @param {any} detailed
 * @returns {string[]}
 */
export function validateFull(doc, detailed) {
  const errs = [];
  const rows = Array.isArray(doc?.nuclides) ? doc.nuclides : [];
  if (!rows.length) return ['nuclides: empty Full_Tier'];
  for (const [k, s] of Object.entries(doc.sources ?? {})) {
    if (!s?.citation || !(s.url || s.doi))
      errs.push(`source ${k}: missing citation with url or doi`);
    if (s.file && !s.sha256) errs.push(`source ${k}: no SHA-256 for ${s.file}`);
  }
  const ix = { ...index(rows), range: new Map() };
  errs.push(...rangeErrors(rows, ix.range));
  for (const r of rows) {
    const [, , iso, name, flags, mass, massUnc, hl] = r;
    if (!fin(mass) || mass <= 0 || !fin(massUnc) || massUnc < 0)
      errs.push(`${name}: mass or its uncertainty missing`);
    if (!/^S?U?m?e?l?n?$/.test(flags)) errs.push(`${name}: flags "${flags}" not understood`);
    if (flags.includes('S') !== (hl[0] === 'stbl')) errs.push(`${name}: stable flag ≠ half-life`);
    const timed = !flags.includes('S') && !flags.includes('n');
    if (timed !== (fin(hl[3]) && hl[3] > 0)) errs.push(`${name}: half-life seconds missing`);
    if (iso > 0 && flags.includes('U')) errs.push(`${name}: an isomer flagged unbound`);
    for (const m of r[9]) errs.push(...modeErrors(r, m, ix));
  }
  const names = rows.filter((r) => r[4].includes('U')).map((r) => r[3]);
  if (JSON.stringify(names) !== JSON.stringify(doc.unbound))
    errs.push('unbound: the header list differs from the U flags');
  const c = doc.counts ?? {};
  if (c.entries !== rows.length || c.unbound !== names.length)
    errs.push('counts: the header counts differ from the rows');
  errs.push(...agreementErrors(rows, detailed));
  return errs;
}
