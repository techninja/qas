/**
 * Decay-mode kinds of the Full_Tier (task 11.1, design Component 14): each
 * NUBASE2020 mode key with its kernel code, the daughter shift (ΔZ, ΔA) and
 * the particles that leave the nucleus. Atomic masses are used throughout,
 * so a β⁺ or EC has Q = Q_EC and the e⁺ shares Q − 2 m_e c².
 * @module scripts/tables/subatomic/fullKinds
 */

/**
 * `key ΔZ ΔA NAME emitted…` in code order (code = line + 1). ΔZ `x` is
 * fission (no daughter). Emitted: e-, e+, n, p, d, t, h (³He), a (⁴He),
 * c (the cluster of a `cluster` record); EC absorbs an atomic e⁻ instead.
 * NAME is the kernel constant `FULL_KIND_<NAME>`. B+ is NUBASE2020's β⁺
 * and EC together; e+ and EC are its parts when listed.
 */
const LIST = `B- 1 0 BETA_MINUS e-
B+ -1 0 BETA_PLUS_EC e+
EC -1 0 EC
e+ -1 0 POSITRON e+
A -2 -4 ALPHA a
IT 0 0 IT
SF x x SF
n 0 -1 N n
2n 0 -2 TWO_N n n
3n 0 -3 THREE_N n n n
4n 0 -4 FOUR_N n n n n
p -1 -1 P p
2p -2 -2 TWO_P p p
3p -3 -3 THREE_P p p p
d -1 -2 D d
3H -1 -3 T t
3He -2 -3 HE3 h
B-n 1 -1 BETA_MINUS_N e- n
B-2n 1 -2 BETA_MINUS_TWO_N e- n n
B-3n 1 -3 BETA_MINUS_THREE_N e- n n n
B-4n 1 -4 BETA_MINUS_FOUR_N e- n n n n
B-p 0 -1 BETA_MINUS_P e- p
B-d 0 -2 BETA_MINUS_D e- d
B-t 0 -3 BETA_MINUS_T e- t
B-A -1 -4 BETA_MINUS_ALPHA e- a
B-SF x x BETA_MINUS_SF e-
B+p -2 -1 BETA_PLUS_P e+ p
B+2p -3 -2 BETA_PLUS_TWO_P e+ p p
B+3p -4 -3 BETA_PLUS_THREE_P e+ p p p
B+A -3 -4 BETA_PLUS_ALPHA e+ a
B+pA -4 -5 BETA_PLUS_P_ALPHA e+ p a
B+SF x x BETA_PLUS_SF e+
2B- 2 0 DOUBLE_BETA_MINUS e- e-
2B+ -2 0 DOUBLE_BETA_PLUS e+ e+
cluster x x CLUSTER c`;

/**
 * @typedef {{ key: string, code: number, dz: number|null, da: number|null, name: string,
 *   emitted: string[] }} Kind
 */
/** @type {Map<string, Kind>} */
export const KINDS = new Map(
  LIST.split('\n').map((line, k) => {
    const [key, dz, da, name, ...emitted] = line.split(' ');
    const d = (/** @type {string} */ s) => (s === 'x' ? null : Number(s));
    return [key, { key, code: k + 1, dz: d(dz), da: d(da), name, emitted }];
  }),
);
/** Kinds that emit nucleons directly (the Particle_Unbound_Nuclide rule, Component 14). */
export const NUCLEON_KINDS = new Set(['n', '2n', '3n', '4n', 'p', '2p', '3p']);
/**
 * NUBASE2020 keys read as another kind: `B` (one item, `B=72 8` of the
 * neutron-rich ¹²⁶Pd isomer) as β⁻, and `EC+B+` as B+.
 */
export const ALIAS = { B: 'B-', 'EC+B+': 'B+' };
/** (A, Z) of each emitted particle. */
export const PARTICLE = { 'e-': [0, -1], 'e+': [0, 1], n: [1, 0], p: [1, 1], d: [2, 1] };
Object.assign(PARTICLE, { t: [3, 1], h: [3, 2], a: [4, 2] });

/**
 * `14C` → { z: 6, a: 14 }; `24Ne+26Ne` (a combined item) → its first
 * cluster. null if the key is not a cluster heavier than ⁴He.
 * @param {string} key
 * @param {Map<string, number>} zOfSym - element symbol → Z
 */
export function clusterOf(key, zOfSym) {
  const m = key.match(/^(\d+)([A-Z][a-z]?)(?:\+\d+[A-Z][a-z]?)?$/);
  const z = m ? zOfSym.get(m[2]) : undefined;
  return z === undefined || z < 3 ? null : { z, a: Number(m[1]) };
}

/**
 * Kind of a NUBASE key (aliases resolved), with a cluster's daughter shift.
 * @param {string} key
 * @param {Map<string, number>} zOfSym
 */
export function kindOf(key, zOfSym) {
  const k = KINDS.get(ALIAS[key] ?? key);
  if (k) return { ...k, cluster: null };
  const c = clusterOf(key, zOfSym);
  if (!c) throw new Error(`decay mode "${key}" not known`);
  return { ...KINDS.get('cluster'), key, dz: -c.z, da: -c.a, cluster: c };
}
