/**
 * The Photon_Rays (subatomic-expansion task 3.29; Req 35.2–35.5, 18.1, 18.2;
 * design Component 19 "Photon_Rays"): every ray of the page's Track_Buffer,
 * drawn at once in its Particle_Palette colour and faded on the tracks' fade
 * clock (rayStyle.js: τ = 0.1 s to t_max = 0.4 s), a flash. Only in the
 * normal view (a real cloud chamber shows no photons) and while the ray
 * toggle is on.
 *
 * - Intensity (Req 35.4) by accumulation, not the additive `lighter` blend,
 *   which the Reference_Device's software canvas cannot afford (task 3.28):
 *   rays of one colour bin whose projected ends fall in the same `CELL` px
 *   cells share one path, of weight W = Σ exp(−age/τ), drawn once at its
 *   level's look (rayStyle.js), so N photons along one path draw brighter
 *   and whiter, as added light does.
 * - Buckets: (colour bin, level), one Path2D each, at most 54 × 18. 1 px
 *   lines styled by band: visible solid, IR and UV dashed, X and γ a double
 *   line 2.5 px apart; while at most `CASING_MAX` paths show and the squiggle
 *   is off, each over a 3 px dark casing, so a pale γ ray reads over clouds.
 * - Squiggle (Req 35.5; the option, off by default): one sine along each path
 *   instead of its line, at its photon's period, labelled not to scale by the
 *   key; past `SQUIGGLE_POINTS` points a frame the paths draw straight.
 * The scratch is allocated on the first frame with a ray; nothing per ray.
 * @module sim/rendererTracksRays
 */
import { viewSettings } from '#sim/renderView.js';
import { RAY_CAPACITY, RAY_KEPT } from '#sim/trackBuffer.js';
import { BIN_COUNT, bandOfBin, photonBin } from '#sim/particlePalette.js';
import { LEVELS, LOOKS, RAY_MAX_S, rayColour, rayLevel, rayWeight } from '#sim/rayStyle.js';
import { rayPath, squigglePeriod, squigglePoints } from '#sim/rayStyle.js';

/** px: rays with ends in the same cells share a path. Hash slots (≥ 2 × RAY_CAPACITY). */
const CELL = 2;
const TABLE = 4096;
const BUCKETS = BIN_COUNT * LEVELS;
/** The squiggle's points a frame at most. */
export const SQUIGGLE_POINTS = 20000;
const [DASH, SOLID] = [[5, 4], []];
/** A dark casing 3 px wide under each ray, so a pale ray reads over bright clouds, while few show. */
export const CASING_MAX = 400;
const CASING = 'rgb(2 6 23)';
const PLAIN = [{ width: 1, alpha: 1, dark: false }];
const CASED = [{ width: 3, alpha: 0.55, dark: true }, ...PLAIN];

/** The ray toggle (on by default) and the squiggle option (off by default), from `ui.view`. */
export const raysOn = () => /** @type {any} */ (viewSettings()).photonRays !== false;
export const squiggleOn = () => /** @type {any} */ (viewSettings()).raySquiggle === true;
/** The birth of the newest ray kept, or −∞. @param {import('#sim/trackBuffer.js').TrackBuffer} b */
export const newestRay = (b) =>
  b.rays && b.nRay ? b.rays[((b.nRay - 1) % RAY_CAPACITY) * RAY_KEPT + 7] : -Infinity;

/** @type {Record<string, any> | null} */
let S = null;
const scratch = () =>
  (S ??= {
    ...{ pts: new Float32Array(RAY_CAPACITY * 4), q: new Int32Array(RAY_CAPACITY * 5) },
    ...{ w: new Float32Array(RAY_CAPACITY), e: new Float32Array(RAY_CAPACITY) },
    ...{ table: new Int32Array(TABLE), key: new Int16Array(RAY_CAPACITY) },
    ...{ order: new Int32Array(RAY_CAPACITY), n: new Int32Array(BUCKETS), at: new Int32Array(BUCKETS + 1) }, // prettier-ignore
  });

/** Sum the live rays of `b` (projected by `f`) into paths; returns [rays, paths]. */
function accumulate(/** @type {any} */ b, /** @type {any} */ f, /** @type {number} */ now) {
  const s = scratch();
  const [R, t, q] = [b.rays, f.tmp, s.q];
  s.table.fill(0);
  let [rays, paths, lastE, bin] = [0, 0, NaN, 0];
  for (let i = 0; i < Math.min(b.nRay, RAY_CAPACITY); i++) {
    const o = i * RAY_KEPT;
    const age = now - R[o + 7];
    // A Float32 birth may round past the clock by 1e-7 s: a just-born ray is age 0.
    if (age >= RAY_MAX_S || !f.segment(R, o, t, 0)) continue;
    rays++;
    if (R[o + 6] !== lastE) bin = photonBin((lastE = R[o + 6])); // a source's rays share one energy
    const q0 = Math.round(t[0] / CELL);
    const q1 = Math.round(t[1] / CELL);
    const q2 = Math.round(t[2] / CELL);
    const q3 = Math.round(t[3] / CELL);
    let h = (Math.imul(q0, 73856093) ^ Math.imul(q1, 19349663) ^ Math.imul(q2, 83492791) ^ Math.imul(q3, 50331653) ^ bin) & (TABLE - 1); // prettier-ignore
    let p = s.table[h] - 1;
    while (
      p >= 0 &&
      !(
        q[5 * p] === q0 &&
        q[5 * p + 1] === q1 &&
        q[5 * p + 2] === q2 &&
        q[5 * p + 3] === q3 &&
        q[5 * p + 4] === bin
      )
    ) {
      // prettier-ignore
      h = (h + 1) & (TABLE - 1);
      p = s.table[h] - 1;
    }
    if (p >= 0) {
      s.w[p] += rayWeight(age);
      continue;
    }
    p = paths++;
    s.table[h] = p + 1;
    [q[5 * p], q[5 * p + 1], q[5 * p + 2], q[5 * p + 3], q[5 * p + 4]] = [q0, q1, q2, q3, bin];
    s.pts.set(t, 4 * p);
    [s.w[p], s.e[p]] = [rayWeight(age), R[o + 6]];
  }
  return [rays, paths];
}

/** Add path `p` of the scratch `s` in `style`, squiggled while `left` points remain; returns those left. */
function addRay(/** @type {Path2D} */ path, /** @type {any} */ s, p, style, left) {
  const P = s.pts;
  const len = Math.hypot(P[4 * p + 2] - P[4 * p], P[4 * p + 3] - P[4 * p + 1]);
  const per = left > 0 ? squigglePeriod(s.e[p]) : 0;
  const wave = per > 0 && squigglePoints(len, per) <= left ? per : 0;
  return left - rayPath(path, P, 4 * p, style, wave);
}

/**
 * Draw the live Photon_Rays of `b` through the projection `f` at fade-clock
 * `now`, as squiggles when `squiggle`.
 * @param {CanvasRenderingContext2D} ctx @param {import('#sim/trackBuffer.js').TrackBuffer} b
 * @param {any} f @param {number} now @param {boolean} squiggle
 * @returns {[number, number, number]} the rays, the paths and the strokes drawn
 */
export function drawRays(ctx, b, f, now, squiggle) {
  if (!(now - newestRay(b) < RAY_MAX_S)) return [0, 0, 0];
  const [rays, paths] = accumulate(b, f, now);
  const s = /** @type {any} */ (S);
  s.n.fill(0);
  for (let p = 0; p < paths; p++) s.n[(s.key[p] = s.q[5 * p + 4] * LEVELS + rayLevel(s.w[p]))]++;
  for (let k = 0; k < BUCKETS; k++) s.at[k + 1] = s.at[k] + s.n[k];
  s.n.fill(0);
  for (let p = 0; p < paths; p++) s.order[s.at[s.key[p]] + s.n[s.key[p]]++] = p;
  let [strokes, left] = [0, squiggle ? SQUIGGLE_POINTS : 0];
  const looks = paths <= CASING_MAX && !squiggle ? CASED : PLAIN; // a cased wave cost 15 fps
  for (let k = 0; k < BUCKETS; k++) {
    if (s.at[k] === s.at[k + 1]) continue;
    const [bin, lvl] = [Math.floor(k / LEVELS), k % LEVELS];
    const { style } = bandOfBin(bin);
    const path = new Path2D();
    for (let j = s.at[k]; j < s.at[k + 1]; j++) left = addRay(path, s, s.order[j], style, left);
    ctx.setLineDash(style === 'dash' ? DASH : SOLID);
    for (const c of looks) {
      ctx.globalAlpha = LOOKS[lvl].alpha * c.alpha;
      [ctx.lineWidth, ctx.strokeStyle] = [c.width, c.dark ? CASING : rayColour(bin, lvl)];
      ctx.stroke(path);
      strokes++;
    }
  }
  if (strokes) ctx.setLineDash(SOLID);
  return [rays, paths, strokes];
}
