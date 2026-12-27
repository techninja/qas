/**
 * Pure styles of the Trap visualization (canvas-first-ui Req 24.3–24.6,
 * 24.10–24.12; design §13, §20, "Tether model"; Property 14): the Tether and
 * force-field hint styles from the force fraction f = |F| / cap and the
 * Tool, and the force and work readout text. No DOM and no SimState, so
 * Node tests them.
 *
 * - The colour depends on the Tool only (Tailwind): Optical_Tweezer
 *   cyan-400, AFM_Tip amber-500, Force_Hand fuchsia-400, Slingshot green-400.
 * - Width, glow, hint radius, hint opacity, and hint stroke are
 *   non-decreasing in f and reach their maximum at f = 1, the Force_Cap. The
 *   tweezer and AFM_Tip Tether is 1.5 + 4.5·f px wide with a 12·f px glow.
 * - The Force_Hand's "impossible force" style (Req 24.11): a bolder dashed
 *   Tether that always glows, with a white-hot core and dashes marching to
 *   the target, and a hint of turning radial field lines instead of rings.
 * Sizes are CSS px (the sim canvas is sized in CSS px) with an 11 px
 * readout, so they read at the 768 px tablet and 1024 px desktop reference
 * sizes (Req 24.12).
 * @module sim/rendererTrapStyle
 */
import { DASH } from '#sim/energyFormat.js';

/** pN per kJ/mol/pm: 1 kJ/mol/pm = 10⁶ / N_A pN ≈ 1.66054 nN. */
export const PN_PER_KJ_MOL_PM = 1660.54;
/** Readout font size, CSS px: the smallest text the pass draws (Req 24.12). */
export const READOUT_FONT_PX = 11;

/** Tool colours (Tailwind palette). */
export const TOOL_COLOURS = Object.freeze({
  tweezer: '#22d3ee', // cyan-400
  afm: '#f59e0b', // amber-500
  hand: '#e879f9', // fuchsia-400
  slingshot: '#4ade80', // green-400
});
/** Colour of an id not in TOOL_COLOURS (slate-300). */
export const OTHER_COLOUR = '#cbd5e1';

/** `f` clamped into [0, 1]; NaN and negatives give 0. @param {number} f */
export const clampFrac = (f) => (f > 0 ? Math.min(f, 1) : 0);

/** @param {string} id @returns {string} */
const colourOf = (id) =>
  Object.hasOwn(TOOL_COLOURS, id) ? /** @type {any} */ (TOOL_COLOURS)[id] : OTHER_COLOUR;

/**
 * @typedef {object} TetherStyle
 * @property {string} colour  stroke and glow colour, by Tool
 * @property {number} width  px
 * @property {number} glow  shadowBlur, px
 * @property {number[]} dash  line dash, px ([] solid)
 * @property {number} flow  dash travel toward the target per hint period, px (0: still)
 * @property {string | null} core  colour of a bright inner line, or null
 * @property {number} coreWidth  px
 */

/**
 * Tether style at force fraction `f` for Tool `toolId` (Req 24.3, 24.4, 24.11).
 * @param {number} f @param {string} toolId @returns {TetherStyle}
 */
export function tetherStyle(f, toolId) {
  const x = clampFrac(f);
  const colour = colourOf(toolId);
  if (toolId === 'hand') {
    const [width, glow, coreWidth] = [2.5 + 5.5 * x, 6 + 18 * x, 1 + 1.5 * x];
    return { colour, width, glow, dash: [10, 6], flow: 32, core: '#fdf4ff', coreWidth };
  }
  const [width, glow] = [1.5 + 4.5 * x, 12 * x];
  return { colour, width, glow, dash: [], flow: 0, core: null, coreWidth: 0 };
}

/**
 * @typedef {object} FieldHintStyle
 * @property {string} colour
 * @property {'rings' | 'ring' | 'lines'} kind  rings closing in on the anchor, one
 *   dashed turning ring, or turning radial field lines
 * @property {number} count  rings or lines
 * @property {number} radius  outer radius, px
 * @property {number} alpha  peak opacity
 * @property {number} width  stroke, px
 * @property {number} period  animation period, ms (held still under reduced motion)
 */

/**
 * Per Tool: kind, count, period (ms), and [base, slope] of the radius (px),
 * opacity, and stroke (px), each base + slope·f.
 */
const HINTS = {
  tweezer: { kind: 'rings', count: 3, period: 1400, r: [12, 24], a: [0.3, 0.6], w: [1.5, 1] },
  afm: { kind: 'ring', count: 1, period: 2000, r: [12, 20], a: [0.35, 0.55], w: [1.5, 1.5] },
  hand: { kind: 'lines', count: 10, period: 600, r: [16, 26], a: [0.5, 0.5], w: [2, 1.5] },
  slingshot: { kind: 'rings', count: 2, period: 900, r: [12, 28], a: [0.25, 0.6], w: [1.5, 1.5] },
};

/**
 * Force-field hint style at force fraction `f` for `toolId` (Req 24.10, 24.11):
 * radius, opacity, and stroke grow with f; an unknown id draws the tweezer's rings.
 * @param {number} f @param {string} toolId @returns {FieldHintStyle}
 */
export function fieldHintStyle(f, toolId) {
  const x = clampFrac(f);
  const h = Object.hasOwn(HINTS, toolId) ? /** @type {any} */ (HINTS)[toolId] : HINTS.tweezer;
  const at = (/** @type {number[]} */ [base, slope]) => base + slope * x;
  const kind = /** @type {FieldHintStyle['kind']} */ (h.kind);
  const [radius, alpha, width] = [at(h.r), at(h.a), at(h.w)];
  return { colour: colourOf(toolId), kind, count: h.count, radius, alpha, width, period: h.period };
}

/** Two significant figures without exponent notation. @param {number} v */
function sig2(v) {
  const s = v.toPrecision(2);
  return s.includes('e') ? String(Number(s)) : s;
}

/**
 * Force |F| (kJ/mol/pm) in pN below 1 nN (one decimal below 10 pN, whole
 * pN above) and in nN with two significant figures at or above 1 nN (Req 24.5).
 * @param {number} fMag
 */
export function formatForce(fMag) {
  if (!Number.isFinite(fMag)) return DASH;
  const pN = Math.abs(fMag) * PN_PER_KJ_MOL_PM;
  if (pN < 1000) return `${pN < 10 ? pN.toFixed(1) : Math.round(pN)} pN`;
  return `${sig2(pN / 1000)} nN`;
}

/** Work added since the grab, kJ/mol with one decimal and a sign (Req 24.6). @param {number} dW */
export function formatWork(dW) {
  if (!Number.isFinite(dW)) return `ΔW ${DASH} kJ/mol`;
  const r = Math.round(dW * 10) / 10;
  return `ΔW ${r > 0 ? '+' : ''}${(r === 0 ? 0 : r).toFixed(1)} kJ/mol`;
}

/**
 * The readout beside the Trap target: force and work lines.
 * @param {number} fMag  |F|, kJ/mol/pm @param {number} dW  ΔW, kJ/mol
 * @returns {{ force: string, work: string }}
 */
export const formatTrapReadout = (fMag, dW) => ({ force: formatForce(fMag), work: formatWork(dW) });
