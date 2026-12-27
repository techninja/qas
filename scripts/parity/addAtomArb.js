/**
 * Z_Placement generator for the Property 6 parity cases (subatomic-expansion
 * task 13.3, Req 41.8; `caseArb.js::compCaseArb` draws up to two per case).
 * A placement is an `addAtom` case command (`addAtoms.js`, `caseCommands.js`).
 *
 * Generated, at a frame in [0, frames): Z from 1 to 118; N omitted (the
 * natural nuclide of Z) or a bound ground-state N of Z listed in the
 * Nuclide_Page_Data (`src/data/nuclidesFull.json`, the Full_Tier rows the
 * kernel holds); a charge from −1 to +2, so that the legs also agree on the
 * refusals (q > Z on H, an unbound anion on N or a noble gas); a point in
 * the x–y box at |z| ≤ 100 pm; and, each half the time, a velocity within
 * ±1 pm/fs and a local temperature, else the Commands_File defaults.
 * @module scripts/parity/addAtomArb
 */
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

const UNBOUND = 2; // `nuclideFull.js::FULL_FLAG.UNBOUND`
const doc = JSON.parse(readFileSync(new URL('../../src/data/nuclidesFull.json', import.meta.url), 'utf8')); // prettier-ignore
/** The bound ground-state N of each Z, ascending (index Z). */
export const BOUND_N = Array.from({ length: 119 }, () => /** @type {number[]} */ ([]));
for (const [z, n, iso, flags] of doc.rows)
  if (z >= 1 && z <= 118 && iso === 0 && !(flags & UNBOUND)) BOUND_N[z].push(n);

/** Uniform by value in [lo, hi] (`fc.double` crowds next to 0). */
const num = (lo, hi) =>
  fc.integer({ min: 0, max: 2 ** 32 - 1 }).map((i) => lo + ((hi - lo) * i) / (2 ** 32 - 1));

/** One `addAtom` case command on scene `s` (`{ box }`) at a frame < frames. */
export function addAtom(s, frames) {
  const z = fc.integer({ min: 1, max: 118 });
  return z.chain((protons) =>
    fc
      .record({
        atFrame: fc.nat(frames - 1),
        neutrons: fc.option(fc.constantFrom(...BOUND_N[protons]), { nil: undefined }),
        charge: fc.integer({ min: -1, max: 2 }),
        x: num(0, s.box[0]),
        y: num(0, s.box[1]),
        z: num(-100, 100),
        v: fc.option(fc.tuple(num(-1, 1), num(-1, 1), num(-1, 1)), { nil: undefined }),
        tEff: fc.option(fc.constantFrom(298, 600), { nil: undefined }),
      })
      .map(({ neutrons, v, tEff, ...m }) => ({
        ...m,
        type: 'addAtom',
        protons,
        ...(neutrons === undefined ? {} : { neutrons }),
        ...(v === undefined ? {} : { vx: v[0], vy: v[1], vz: v[2] }),
        ...(tEff === undefined ? {} : { tEff }),
      })),
  );
}

/** Up to `max` placements, each with its index `atom` (the worker id `addAtoms.js::placedId`). */
export const addAtoms = (s, frames, max = 2) =>
  fc
    .array(addAtom(s, frames), { maxLength: max })
    .map((list) => list.map((m, atom) => ({ ...m, atom })));
