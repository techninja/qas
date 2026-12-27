/**
 * Self-diffusion from the Einstein relation D = lim MSD(t) / (6t) (Req 19.2,
 * 20.4). Positions in a Matrix_Row are wrapped into the periodic box, so a
 * trajectory is unwrapped by summing minimum-image steps between consecutive
 * snapshots. That is exact only while every atom moves less than half a box
 * length per axis between two snapshots.
 *
 * Limitation: a Matrix_Row's `atoms` detail holds only frame 0 and the final
 * frame. `diffusionInitFinal` uses those two snapshots, which is the one-step
 * case of the rule above: it under-reports D once any atom's net displacement
 * reaches L/2 on an axis, and the single interval includes the short ballistic
 * regime, so it suits runs where the RMS displacement is well below L/2 (water
 * at 2.3 pm²/fs over 3000 fs gives ≈ 200 pm RMS in the 1564 pm `water_liquid`
 * box). `msd` + `diffusionFromMsd` take a list of snapshots, for a caller that
 * runs several Matrix_Cells at increasing `frames` or a future per-frame detail.
 * @module scripts/validate/metricsDiffusion
 */
import { micVec, PM2_PER_FS_TO_M2_PER_S } from './metrics.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Box} Box */

/**
 * Unwrapped copies of `frames` (each `Atom[]`, matched across frames by `i`).
 * Atoms missing from a frame are dropped from it and later frames continue
 * from their last known position.
 * @param {Atom[][]} frames @param {Box} box @returns {Atom[][]}
 */
export function unwrap(frames, box) {
  if (!frames.length) return [];
  /** @type {Map<number, Atom>} */ const prevWrapped = new Map(frames[0].map((a) => [a.i, a]));
  /** @type {Map<number, Atom>} */ const prevUn = new Map(frames[0].map((a) => [a.i, { ...a }]));
  const out = [frames[0].map((a) => ({ ...a }))];
  for (const f of frames.slice(1)) {
    const cur = [];
    for (const a of f) {
      const pw = prevWrapped.get(a.i),
        pu = prevUn.get(a.i);
      const u =
        pw && pu
          ? (([dx, dy, dz]) => ({ ...a, x: pu.x + dx, y: pu.y + dy, z: pu.z + dz }))(
              micVec(pw, a, box),
            )
          : { ...a };
      prevWrapped.set(a.i, a);
      prevUn.set(a.i, u);
      cur.push(u);
    }
    out.push(cur);
  }
  return out;
}
/**
 * Mean-squared displacement (pm²) at each lag 0..T−1 over the unwrapped
 * snapshots, averaged over every time origin and every atom of element `el`
 * (all atoms when `el` is omitted). Snapshots must be equally spaced.
 * @param {Atom[][]} frames @param {Box} box @param {string} [el] @returns {number[]}
 */
export function msd(frames, box, el) {
  const un = unwrap(frames, box).map(
    (f) => new Map(f.filter((a) => !el || a.el === el).map((a) => [a.i, a])),
  );
  return un.map((_, lag) => {
    let sum = 0,
      n = 0;
    for (let t0 = 0; t0 + lag < un.length; t0++)
      for (const [i, a] of un[t0]) {
        const b = un[t0 + lag].get(i);
        if (!b) continue;
        sum += (b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2;
        n++;
      }
    return n ? sum / n : 0;
  });
}
/**
 * D (m²/s) from an MSD curve sampled every `dtFs` fs: ordinary least-squares
 * slope of MSD against t over lags from ⌈fitFrom·(T−1)⌉ to T−1 (skips the
 * ballistic start), D = slope / 6, pm²/fs → m²/s by 1e-9. Null with fewer
 * than two lags in the fit window.
 * @param {number[]} curve @param {number} dtFs @param {{ fitFrom?: number }} [opt]
 */
export function diffusionFromMsd(curve, dtFs, { fitFrom = 0.2 } = {}) {
  const last = curve.length - 1,
    k0 = Math.ceil(fitFrom * last);
  if (last - k0 < 1) return null;
  const ts = [],
    ys = [];
  for (let k = k0; k <= last; k++) (ts.push(k * dtFs), ys.push(curve[k]));
  const mt = ts.reduce((s, t) => s + t, 0) / ts.length,
    my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0,
    den = 0;
  for (let k = 0; k < ts.length; k++)
    ((num += (ts[k] - mt) * (ys[k] - my)), (den += (ts[k] - mt) ** 2));
  return (num / den / 6) * PM2_PER_FS_TO_M2_PER_S;
}
/**
 * D (m²/s) from two wrapped snapshots `tFs` fs apart: mean minimum-image
 * |r_final − r_init|² over atoms of `el`, divided by 6t. See the module note
 * for when this is valid. Null when no atom of `el` is in both snapshots.
 * @param {Atom[]} init @param {Atom[]} final @param {Box} box @param {number} tFs @param {string} [el]
 */
export function diffusionInitFinal(init, final, box, tFs, el) {
  const curve = msd([init, final], box, el);
  const shared = init.filter((a) => (!el || a.el === el) && final.some((b) => b.i === a.i)).length;
  if (!shared || !(tFs > 0)) return null;
  return (curve[1] / (6 * tFs)) * PM2_PER_FS_TO_M2_PER_S;
}
