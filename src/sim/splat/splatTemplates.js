/**
 * Atom splat templates (pure, deterministic): N Gaussian points sampled from
 * the illustrative valence density of one element in one integer charge
 * state, in pm in the atom frame.
 *
 * Each valence subshell (`valenceShell`, Slater 1930) is split over its real
 * orbitals by Hund's rule (`occupancy`), the N points are shared between the
 * orbitals in proportion to their electrons, and each point is a radius from
 * the subshell's Slater radial density times a direction from the orbital's
 * angular density. Every point carries the same weight, electrons / N, so the
 * template's weights add up to its electron count.
 *
 * An oriented template keeps the p and d lobes on the frame axes (the
 * renderer turns z onto the first bond); an unbonded atom gets the spherical
 * average (every direction uniform), the density of a free atom's degenerate
 * ground state. The seed is the template key, so a key always gives the same
 * points, and the points are shuffled so any prefix is a fair subsample
 * (the renderer's level of detail draws a prefix).
 * @module sim/splat/splatTemplates
 */
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';
import {
  hashSeed,
  occupancy,
  rng,
  sampleDirection,
  sampleRadius,
} from '#sim/splat/orbitalSampling.js';

/**
 * Points per template unless the renderer is given `points`: enough for a
 * smooth close-up; the level of detail (splatFrame.js) draws a prefix sized
 * to the cloud on screen, so small clouds cost far less.
 */
export const DEFAULT_POINTS = 1024;

/**
 * @typedef {object} SplatTemplate
 * @property {string} key
 * @property {Float32Array} points  x, y, z (pm) and w (electrons per point), 4 floats per point
 * @property {number} electrons  electrons the template draws
 * @property {number} meanR  density-weighted ⟨r⟩ of the valence shell, pm (analytic)
 * @property {number} sigma  splat standard deviation, pm
 * @property {number} extent  largest sampled distance from the centre, pm
 * @property {number} [share]  bond templates: electrons each atom gives the bond
 * @property {number} [length]  bond templates: the bond length sampled, pm
 * @property {number} [slot]  set by the registry
 */

/**
 * Splat sigma for a cloud of mean radius `r` drawn with `n` points: a
 * kernel-density bandwidth ∝ n^(−1/6) (Silverman's rule in 2D), about 0.2 r
 * at 1024 points, so the cloud reads as a smooth density and the p lobes,
 * about r across, keep their shape.
 */
export const splatSigma = (/** @type {number} */ r, /** @type {number} */ n) =>
  0.6 * r * n ** (-1 / 6);

/**
 * Largest-remainder split of `n` points over `weights`.
 * @param {number[]} weights @param {number} n @returns {number[]}
 */
export function apportion(weights, n) {
  const total = weights.reduce((t, w) => t + w, 0);
  const raw = weights.map((w) => (total > 0 ? (w / total) * n : 0));
  const out = raw.map(Math.floor);
  let left = n - out.reduce((t, k) => t + k, 0);
  const order = raw
    .map((r, i) => [r - Math.floor(r), i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let j = 0; left > 0 && order.length; j = (j + 1) % order.length, left--) out[order[j][1]]++;
  return out;
}

/** Fisher–Yates shuffle of 4-float points in place. @param {Float32Array} p @param {() => number} rand */
export function shufflePoints(p, rand) {
  for (let i = p.length / 4 - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    for (let c = 0; c < 4; c++) [p[4 * i + c], p[4 * j + c]] = [p[4 * j + c], p[4 * i + c]];
  }
  return p;
}

/**
 * Template of atomic number `Z` in integer charge state `q`.
 * @param {number} Z @param {number} q @param {boolean} oriented  lobes on the axes (bonded) or spherical
 * @param {number} [n]  points
 * @returns {SplatTemplate}
 */
export function atomTemplate(Z, q, oriented, n = DEFAULT_POINTS) {
  const key = `atom|${Z}|${q}|${oriented ? 'o' : 's'}|${n}`;
  const shell = valenceShell(Z, q);
  const electrons = shell.reduce((t, s) => t + s.e, 0);
  if (!electrons) {
    return { key, points: new Float32Array(0), electrons: 0, meanR: 0, sigma: 0, extent: 0 };
  }
  const orbitals = shell.flatMap((s) =>
    occupancy(s.l, s.e).map((o) => ({ ...o, form: oriented ? o.form : 's', s })),
  );
  const counts = apportion(
    orbitals.map((o) => o.e),
    n,
  );
  const rand = rng(hashSeed(key));
  const points = new Float32Array(4 * n);
  let p = 0,
    extent = 0;
  orbitals.forEach((o, i) => {
    for (let k = 0; k < counts[i]; k++, p++) {
      const r = sampleRadius(rand, o.s.nStar, o.s.zeff) * A0_PM;
      const [x, y, z] = sampleDirection(rand, /** @type {any} */ (o.form));
      points.set([x * r, y * r, z * r, electrons / n], 4 * p);
      extent = Math.max(extent, r);
    }
  });
  const meanR = (shell.reduce((t, s) => t + s.e * s.meanA0, 0) / electrons) * A0_PM;
  shufflePoints(points, rand);
  return { key, points, electrons, meanR, sigma: splatSigma(meanR, n), extent };
}
