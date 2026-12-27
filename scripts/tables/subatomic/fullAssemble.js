/**
 * The Full_Tier of the Nuclide_Table (task 11.1, design Component 14, Req
 * 26.1–26.4, 27.1): every NUBASE2020 ground state (Z 0–118) and every
 * isomer (i = 1–6) with a measured half-life of at least 1 ms or stable,
 * with AME2020 masses and Q-values. A pure function of the cached files, so
 * `check.js` rebuilds it in memory and compares.
 * @module scripts/tables/subatomic/fullAssemble
 */
import { parseAmeMass, parseNubase } from './parseAmdc.js';
import { RCT1, RCT2, parseRct } from './parseRct.js';
import { fullEntry } from './fullEntry.js';
import { halfLife } from './fullHalfLife.js';
import { fullHeader } from './fullHeader.js';
import { FULL_AMDC, fullAmdcFile } from './sourcesFull.js';

/** Isomers enter with a measured half-life of at least this (s), or when stable. */
export const ISOMER_MIN_S = 1e-3;

/** Element symbol → Z, read from the NUBASE2020 ground-state names (`128I`, `1n`). */
function symbols(/** @type {Map<string, any>} */ nubase) {
  const out = new Map();
  for (const r of nubase.values()) if (r.isomer === 0) out.set(r.name.replace(/^\d+/, ''), r.z);
  return out;
}

/**
 * True when a NUBASE row is in the Full_Tier. An isomer NUBASE2020 marks
 * `non-exist` (a refuted state, origin RN) has no excitation energy and is
 * left out.
 * @param {any} r @param {any} hl
 */
export const selected = (r, hl) =>
  r.isomer === 0 ||
  (r.isomer <= 6 &&
    Number.isFinite(r.exc?.value) &&
    (hl.stable || (hl.measured && hl.s >= ISOMER_MIN_S)));

/**
 * @param {(file: string) => string} read - cached source text by file name
 * @param {Record<string, { url: string, retrieved: string, sha256: string }>} manifest
 * @param {any} detailed - the Detailed_Tier document (`reference/nuclides.subatomic.v1.json`)
 */
export function assembleFull(read, manifest, detailed) {
  const ame = parseAmeMass(read(fullAmdcFile('ame2020_mass')));
  const src = {
    ame,
    rct1: parseRct(read(fullAmdcFile('ame2020_rct1')), RCT1),
    rct2: parseRct(read(fullAmdcFile('ame2020_rct2')), RCT2),
    zOfSym: new Map(),
    mass: (/** @type {number} */ z, /** @type {number} */ a) => {
      const m = ame.get(`${z}-${a}`);
      return m && { u: Number(m.massU), unc: Number(`${m.massUncUu}e-6`), est: m.estimated };
    },
  };
  const nubase = parseNubase(read(fullAmdcFile('nubase2020')));
  src.zOfSym = symbols(nubase);
  const entries = [];
  for (const r of nubase.values()) {
    if (r.isomer > 6) continue;
    const hl = halfLife(r.raw);
    if (selected(r, hl)) entries.push(fullEntry(r, hl, src));
  }
  entries.sort((x, y) => x.z - y.z || x.n - y.n || x.iso - y.iso);
  const at = new Map(entries.map((e, k) => [`${e.z}-${e.n}-${e.iso}`, k]));
  for (const d of detailed.nuclides) {
    const k = at.get(`${d.z}-${d.n}-${d.isomer}`);
    if (k === undefined) throw new Error(`Detailed_Tier ${d.id} has no Full_Tier row`);
    entries[k].detailed = d.id;
  }
  return { ...fullHeader(entries, manifest, FULL_AMDC), entries };
}
