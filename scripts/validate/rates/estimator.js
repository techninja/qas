// Rate_Estimator (Req 37.3, 37.4): rate constants from reactive event counts, with the
// event count and an exact Garwood 95 % Poisson interval on every estimate.
// Output units: bimolecular k in cm³ molecule⁻¹ s⁻¹, first-order k in s⁻¹.
import { garwood } from './gamma.js';

const CM3_PER = { pm3: 1e-30, nm3: 1e-21, cm3: 1 };
const S_PER = { fs: 1e-15, ps: 1e-12, s: 1 };

function positive(name, v) {
  if (!(Number.isFinite(v) && v > 0))
    throw new RangeError(`${name} must be a finite number > 0, got ${v}`);
  return v;
}

function count(name, v) {
  if (!Number.isInteger(v) || v < 0)
    throw new RangeError(`${name} must be a non-negative integer, got ${v}`);
  return v;
}

/** Exactly one of `${base}Pm3|Nm3|Cm3` (volume) or `${base}Fs|Ps|S` (time), converted to cm³ or s. */
function pick(opts, base, table) {
  const hits = Object.keys(table).filter(
    (u) => opts[base + u[0].toUpperCase() + u.slice(1)] !== undefined,
  );
  if (hits.length !== 1) {
    const names = Object.keys(table).map((u) => base + u[0].toUpperCase() + u.slice(1));
    throw new TypeError(`give exactly one of ${names.join(', ')}`);
  }
  const key = base + hits[0][0].toUpperCase() + hits[0].slice(1);
  return positive(key, opts[key]) * table[hits[0]];
}

const volumeCm3 = (opts) => pick(opts, 'volume', CM3_PER);
const timeS = (opts) => pick(opts, 'time', S_PER);

/** Point estimate and interval for k = events · perEvent. */
function poissonRate(events, perEvent, level) {
  const [lo, hi] = garwood(events, level);
  return { k: events * perEvent, ci: [lo * perEvent, hi * perEvent], events, level };
}

/**
 * Bimolecular A + B: k = events / (t · c_A · c_B · V), cm³ molecule⁻¹ s⁻¹.
 * Concentrations come from molecule counts `nA`, `nB` in the box volume, or directly as
 * number densities `cA`, `cB` in molecule cm⁻³. For A + A pass nB = nA − 1 and halve as needed.
 * Volume: volumePm3 | volumeNm3 | volumeCm3. Time: timeFs | timePs | timeS.
 */
export function bimolecular(opts) {
  const { level = 0.95 } = opts;
  const events = count('events', opts.events);
  const V = volumeCm3(opts);
  const t = timeS(opts);
  const byCount = opts.nA !== undefined || opts.nB !== undefined;
  const cA = byCount ? positive('nA', opts.nA) / V : positive('cA', opts.cA);
  const cB = byCount ? positive('nB', opts.nB) / V : positive('cB', opts.cB);
  const out = poissonRate(events, 1 / (t * cA * cB * V), level);
  return { ...out, units: 'cm3 molecule-1 s-1', cA, cB, volumeCm3: V, timeS: t };
}

/**
 * Unimolecular A → products from counted events over `n` reactant molecules:
 * k = events / (n · t), s⁻¹ (valid while depletion is small; use firstOrderFromSurvival otherwise).
 */
export function unimolecular(opts) {
  const { level = 0.95 } = opts;
  const events = count('events', opts.events);
  const n = positive('n', opts.n);
  const t = timeS(opts);
  return { ...poissonRate(events, 1 / (n * t), level), units: 's-1', n, timeS: t };
}

/**
 * First-order loss from survival: k = ln(n0 / nT) / t, s⁻¹, with events = n0 − nT.
 * The interval maps the Garwood bounds on the event count through k(e) = −ln(1 − e/n0)/t;
 * the upper bound is Infinity when the upper event bound reaches n0.
 */
export function firstOrderFromSurvival(opts) {
  const { level = 0.95 } = opts;
  const n0 = count('n0', opts.n0);
  const nT = count('nT', opts.nT);
  if (n0 === 0) throw new RangeError('n0 must be > 0');
  if (nT > n0) throw new RangeError(`nT (${nT}) must not exceed n0 (${n0})`);
  const t = timeS(opts);
  const events = n0 - nT;
  const kOf = (e) => (e >= n0 ? Infinity : -Math.log1p(-e / n0) / t);
  const [lo, hi] = garwood(events, level);
  return { k: kOf(events), ci: [kOf(lo), kOf(hi)], events, level, units: 's-1', n0, nT, timeS: t };
}
