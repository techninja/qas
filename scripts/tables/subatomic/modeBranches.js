/**
 * Decay-mode branches (NUBASE2020; a `B+` total without the e+/EC split is
 * split by the ENSDF β⁺ and EC intensities) and Q-values (AME2020) of one
 * radioactive Nuclide, plus the per-mode particle bookkeeping (Req 7.6).
 * @module scripts/tables/subatomic/modeBranches
 */
import { ME_KEV } from './betaSpectrum.js';
import { pct } from './parseAmdc.js';
export const hyp = (/** @type {number[]} */ ...v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
/** Round a derived energy to 1e-6 keV (AME energies carry 4 decimals). @param {number} x */
export const r6 = (x) => Math.round(x * 1e6) / 1e6;
/** Round a derived fraction to 1e-12, and an uncertainty to 3 significant digits. */
const r12 = (/** @type {number} */ x) => Math.round(x * 1e12) / 1e12;
const sig3 = (/** @type {number} */ x) => Number(x.toPrecision(3));
/** Daughter (ΔZ, ΔA), emitted and absorbed particles per mode (Req 7.6). */
export const MODE = {
  'beta-': { dz: 1, da: 0, emitted: ['e-', 'antineutrino'], absorbed: [] },
  'beta+': { dz: -1, da: 0, emitted: ['e+', 'neutrino'], absorbed: [] },
  ec: { dz: -1, da: 0, emitted: ['neutrino'], absorbed: ['e-'] },
  alpha: { dz: -2, da: -4, emitted: ['alpha'], absorbed: [] },
  it: { dz: 0, da: 0, emitted: ['gamma'], absorbed: [] },
};
/** (A, charge) of every particle a mode names. */
export const PARTICLE = {
  'e-': [0, -1],
  'e+': [0, 1],
  alpha: [4, 2],
  neutrino: [0, 0],
  antineutrino: [0, 0],
  gamma: [0, 0],
};
/**
 * NUBASE branches → `[mode, fraction, unc|null, derivation|null]`.
 * @param {any[]} items - parsed NUBASE BR items (no `IS`)
 * @param {any} rads - ENSDF radiations of the parent level
 * @returns {[string, number, number|null, string|null][]}
 */
export function branches(items, rads) {
  const known = items.filter((b) => b.op !== '?');
  const get = (/** @type {string} */ k) => known.find((b) => b.key === k);
  /** @type {[string, number, number|null, string|null][]} */
  const out = [];
  /** @type {(b: any) => [number, number|null]} */
  const frac = (b) => [pct(b.text), b.uncText === null ? null : pct(b.uncText)];
  if (get('B-') && get('B-').op === '=') out.push(['beta-', ...frac(get('B-')), null]);
  if (get('A')) out.push(['alpha', ...frac(get('A')), null]);
  if (get('e+')) out.push(['beta+', ...frac(get('e+')), null]);
  if (get('EC')) out.push(['ec', ...frac(get('EC')), null]);
  const bp = get('B+');
  if (bp && !get('e+') && !get('EC')) {
    const [b, bu] = frac(bp);
    const sum = (/** @type {any[]} */ l) => [
      l.reduce((s, x) => s + x.i, 0),
      hyp(...l.map((x) => x.unc ?? 0)),
    ];
    const [ip, ipu] = sum(rads.betaPlus),
      [ie, ieu] = sum(rads.ec);
    const why = 'NUBASE2020 B+ total split by the ENSDF beta+ : EC intensity sums';
    for (const [mode, i, iu] of [
      ['beta+', ip, ipu],
      ['ec', ie, ieu],
    ]) {
      if (!(i > 0)) continue;
      const f = (b * i) / (ip + ie);
      out.push([mode, r12(f), sig3(f * hyp((bu ?? 0) / b, iu / i)), why]);
    }
  }
  const it = get('IT');
  if (it) {
    const rest = out.reduce((s, x) => s + x[1], 0);
    const approx = it.op === '~';
    out.push([
      'it',
      approx ? r12(1 - rest) : pct(it.text),
      approx ? null : frac(it)[1],
      approx ? 'NUBASE2020 IT~100: 1 minus the other branches' : null,
    ]);
  }
  return out;
}
/**
 * Q-value (keV) and its uncertainty per mode, AME2020; an isomer adds its
 * excitation energy. EC/β⁺ read the β⁻ decay energy of the daughter row,
 * negated; β⁺ subtracts 2 m_e c².
 * @param {string} mode
 * @param {{ z: number, a: number, exc: number, excUnc: number }} nuc
 * @param {Map<string, any>} ame
 * @param {Map<string, any>} rct1
 */
export function qValue(mode, nuc, ame, rct1) {
  const add = (/** @type {number} */ q, /** @type {number} */ u, /** @type {string} */ src) => ({
    q: r6(q + nuc.exc),
    unc: r6(hyp(u, nuc.excUnc)),
    src,
  });
  const self = ame.get(`${nuc.z}-${nuc.a}`),
    down = ame.get(`${nuc.z - 1}-${nuc.a}`);
  if (mode === 'beta-') return add(self.qBeta.value, self.qBetaUnc.value, 'ame2020_mass');
  if (mode === 'ec') return add(-down.qBeta.value, down.qBetaUnc.value, 'ame2020_mass');
  if (mode === 'beta+')
    return add(-down.qBeta.value - 2 * ME_KEV, down.qBetaUnc.value, 'ame2020_mass');
  if (mode === 'alpha') {
    const r = rct1.get(`${nuc.z}-${nuc.a}`);
    return add(r.qAlpha.value, r.qAlphaUnc.value, 'ame2020_rct1');
  }
  return { q: nuc.exc, unc: nuc.excUnc, src: 'nubase2020' };
}
