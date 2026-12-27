/**
 * The Decay_Speed_Control's rules and text (subatomic-expansion task 13.5;
 * Req 42.1, 42.3, 42.4, 42.8, 9.4, 23.3; design Component 24). Pure, so node
 * tests drive it; `decaySpeedState.js` holds the mode and sends the
 * Commands, `decaySpeedControl.js` draws the menu.
 *
 * At 1× speed the worker steps 60 frames of 1.5 fs a second, 90 fs of
 * simulated time (`decayClock.js` `SIM_S_PER_S`), so a half-life t½ shows as
 * t½ / (s · 90 fs) seconds under the Decay_Clock factor s. The Auto_Clock is
 * the factor at which the shortest half-life present shows as 1 s:
 * clamp(t½ / (1 s × 90 fs), 1, 10³⁰) (Req 42.3). Auto sends it rounded to
 * two significant digits, and only when the factor in use lies outside a
 * factor of 2 of the unrounded value (Req 42.4), so after Auto has acted the
 * shortest half-life shows between 0.5 s and 2 s unless it is clamped.
 * @module sim/decaySpeed
 */
import { scaleText } from '#sim/inspectorCompCapture.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { fullTierEntry } from '#sim/nuclideFull.js';
import { halfLifeOf } from '#sim/inspectorCompFullText.js';
import { SIM_S_PER_S, clockSuffix, clockWhy } from '#sim/decayClock.js';

/** The fixed factors the menu offers (Req 42.1). */
export const PRESETS = Object.freeze([1, 1e6, 1e12, 1e18, 1e24]);
/** The Auto_Clock's clamp (Req 42.3). */
export const AUTO_MIN = 1;
export const AUTO_MAX = 1e30;

/** @typedef {'scene' | 'fixed' | 'auto'} SpeedMode */
/** @typedef {import('#sim/simCoreDecayCmds.js').ShortestNuclide} ShortestNuclide */
/**
 * @typedef {{ mode: SpeedMode, factor: number | null, sceneFactor: number | null,
 *   shortest: ShortestNuclide | null }} SpeedView
 */

/** The Auto_Clock of Req 42.3 for the shortest half-life `t` (s); NaN for none. */
export function autoTarget(/** @type {number} */ t) {
  if (!(t > 0) || !Number.isFinite(t)) return NaN;
  return Math.min(AUTO_MAX, Math.max(AUTO_MIN, t / SIM_S_PER_S));
}

/** The factor Auto sends for the half-life `t` (s): the Auto_Clock to two significant digits. */
export const autoClock = (/** @type {number} */ t) => Number(autoTarget(t).toPrecision(2));

/** The Auto_Clock of `t` lies on the clamp: its half-life cannot show as 1 s. */
export const autoClamped = (/** @type {number} */ t) =>
  t / SIM_S_PER_S > AUTO_MAX || t / SIM_S_PER_S < AUTO_MIN;

/** Auto sends: `target` / `current` lies outside [½, 2], or there is no usable current factor. */
export function autoSend(/** @type {number | null} */ current, /** @type {number} */ target) {
  if (!(Number(current) > 0) || !Number.isFinite(Number(current))) return true;
  const r = target / Number(current);
  return !(r >= 0.5 && r <= 2);
}

/** "×10¹²", "×1", "×4.3×10²⁰". @param {number} s */
export const factorText = (s) => `×${scaleText(s)}`;

/** The menu entries: the presets, Auto, and "Scene ×…" for a scene with its own clock. */
export function choices(/** @type {number | null} */ sceneFactor) {
  const out = PRESETS.map((f) => ({ key: String(f), text: factorText(f) }));
  out.push({ key: 'auto', text: 'Auto' });
  if (sceneFactor) out.push({ key: 'scene', text: `Scene ${factorText(sceneFactor)}` });
  return out;
}

/** The entry the state checks: 'auto', 'scene', or the fixed factor's key. @param {SpeedView} v */
export const checkedKey = (v) => (v.mode === 'fixed' ? String(v.factor) : v.mode);

/** The menu button's text: "Decay ×10¹²", "Decay · Auto ×7.8×10⁹", "Decay · Scene ×4.3×10²⁰". */
export function buttonText(/** @type {SpeedView} */ v) {
  const name = v.mode === 'auto' ? ' · Auto' : v.mode === 'scene' ? ' · Scene' : '';
  return `Decay${name}${v.factor === null ? '' : ` ${factorText(v.factor)}`}`;
}

const YEAR_S = 31556926;
const UNITS = /** @type {[number, string][]} */ ([
  [YEAR_S * 1e9, 'Gy'],
  [YEAR_S * 1e6, 'My'],
  [YEAR_S * 1e3, 'ky'],
  [YEAR_S, 'y'],
  [86400, 'd'],
  [3600, 'h'],
  [60, 'min'],
  [1, 's'],
  [1e-3, 'ms'],
  [1e-6, 'µs'],
  [1e-9, 'ns'],
]);

/** A real half-life (s) to four significant digits: "700 µs", "12.32 y", "24.99 min". */
export function halfLifeText(/** @type {number} */ t) {
  if (!(t > 0) || !Number.isFinite(t)) return '—';
  const [u, name] = UNITS.find(([u]) => t >= u) ?? [1e-9, 'ns'];
  const v = Number((t / u).toPrecision(4));
  return `${v >= 1e4 ? scaleText(v) : v} ${name}`;
}

/**
 * The shortest's half-life as the Inspector writes it: NUBASE2020's text
 * from the Nuclide_Page_Data once it is loaded ("0.7 ms"), else `halfLifeText`.
 * @param {ShortestNuclide} sh
 */
export function halfLifeLabel(sh) {
  const e = fullTierEntry(sh.z, sh.n, sh.isomer);
  return e?.halfLife ? halfLifeOf(e).text : halfLifeText(sh.halfLifeS);
}

/**
 * The note under the button (Req 42.8, 9.4, 23.3): the shortest-lived
 * Decaying_Nuclide present with its real half-life and, while the factor is
 * not 1, the half-life it shows at 1× with the factor and the
 * Illustrative_Marker's reason; empty before the first read.
 * @param {SpeedView} v
 * @returns {{ text: string, illustrative: boolean, why: string }}
 */
export function noteView(v) {
  const s = v.factor;
  if (s === null) return { text: '', illustrative: false, why: '' };
  const clocked = s !== 1;
  const why = clocked ? clockWhy(s) : '';
  const sh = v.shortest;
  if (!sh) return { text: 'no decaying nuclide here', illustrative: clocked, why };
  const who = `${nuclideText(sh.z, sh.n, sh.isomer)}${sh.count > 1 ? ` (${sh.count} atoms)` : ''}`;
  const shown = clockSuffix(sh.halfLifeS, s) || ' · real half-life';
  const clamp =
    v.mode === 'auto' && autoClamped(sh.halfLifeS)
      ? ` · Auto clamped at ${factorText(autoClock(sh.halfLifeS))}`
      : '';
  return { text: `shortest: ${who}, t½ ${halfLifeLabel(sh)}${shown}${clamp}`, illustrative: clocked, why }; // prettier-ignore
}
