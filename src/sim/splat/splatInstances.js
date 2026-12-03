/**
 * Per-frame splat instances of the Splat_Renderer (pure). Reads only Snapshot
 * fields (Req 21.6): per atom the id, element, partial charge and position,
 * and the bond list (splatScene.js); plus the view's shared Camera transform
 * (`view.xf`), its locality radius and its Focal_Slab (`view.slab`,
 * renderSlab.js `slabFactor`: the weight × (1 − dim), the sigma grown by the
 * blur).
 *
 * Each atom draws one instance per charge state (splatCharge.js), oriented on
 * its first bond when it has one; each bond draws its shared density
 * (splatBondTemplate.js), which the two atoms give up out of their own
 * clouds (Req 21.3, 21.4). PBC ghost copies are not drawn.
 * @module sim/splat/splatInstances
 */
import { slabFactor } from '#sim/renderSlab.js';
import { bondLength } from '#sim/splat/splatElements.js';
import { chargeStates, cloudColour, cloudElectrons, covalency } from '#sim/splat/splatCharge.js';
import { BLUR_GAIN, INST_FLOATS, atomFrame, bondFrame } from '#sim/splat/splatFrame.js';
import { lodFraction, writeInstance } from '#sim/splat/splatFrame.js';
import { sceneOf } from '#sim/splat/splatScene.js';

export { INST_FLOATS };
const SHARP = { inSlab: true, dim: 0, blur: 0 };

/** @typedef {import('#sim/simProtocolDecode.js').Snapshot} Snapshot */
/** @typedef {import('#sim/splat/splatRegistry.js').SplatRegistry} SplatRegistry */
/**
 * @typedef {object} SplatView  the `buildView` result, or at least its Camera transform
 * @property {import('#sim/renderTransform.js').ViewTransform} xf
 * @property {number[]} [center]  locality centre, pm (renderLocality.js); default `xf.focus`
 * @property {number} [radius]  locality radius about `center`, pm (Infinity: whole box)
 * @property {import('#sim/renderSlab.js').FocalSlab} [slab]
 */

/**
 * Instances of a Snapshot under a view.
 * @param {Pick<Snapshot, 'nAtoms' | 'atoms' | 'nBonds' | 'bonds'>} snap
 * @param {SplatView} view
 * @param {SplatRegistry} reg
 * @param {{ data?: Float32Array }} [scratch]  reused output buffer
 * @returns {{ data: Float32Array, count: number }}
 */
export function buildInstances(snap, view, reg, scratch = {}) {
  const sc = sceneOf(snap, view);
  const need = (2 * sc.n + snap.nBonds) * INST_FLOATS;
  if (!scratch.data || scratch.data.length < need) scratch.data = new Float32Array(need * 2);
  const out = scratch.data;
  /** The pair's bond template, from the lower Z. @param {number} a @param {number} b */
  const bondOf = (a, b) => {
    const [ea, eb] = [sc.el(a), sc.el(b)];
    if (!ea || !eb) return null;
    const [lo, hi] = ea.Z <= eb.Z ? [ea, eb] : [eb, ea];
    return reg.bond(lo.Z, hi.Z, bondLength(lo, hi));
  };
  const rgbOf = (/** @type {number} */ k) =>
    cloudColour(/** @type {any} */ (sc.el(k)).rgb, sc.q(k));
  let count = 0;
  /** @param {any} t @param {number[]} p @param {any} frame @param {number} weight @param {number[]} rgb */
  const emit = (t, p, frame, weight, rgb) => {
    const f = view.slab ? slabFactor(p[2], view.slab) : SHARP;
    const w = weight * (1 - f.dim);
    const at = w > 1e-4 ? sc.place(p, t.extent) : null;
    if (!at) return;
    const frac = lodFraction(t.meanR * at.k, w, f.blur);
    const sigma = t.sigma * (1 + BLUR_GAIN * f.blur) * frac ** (-1 / 6); // the bandwidth rule
    const blur = f.blur;
    writeInstance(out, count++, { ...at, slot: t.slot, frame, sigma, weight: w, blur, rgb, frac });
  };
  for (let k = 0; k < sc.n; k++) {
    const e = sc.el(k);
    if (!e) continue;
    const ns = sc.nb[k];
    const second = ns.length > 1 ? sc.delta(k, ns[1]) : null;
    const frame = atomFrame(ns.length ? sc.delta(k, ns[0]) : null, second);
    let give = 0;
    for (const j of ns) give += (bondOf(k, j)?.share ?? 0) * covalency(sc.q(k), sc.q(j));
    const drawn = cloudElectrons(e.Z, sc.q(k));
    const keep = drawn > 0 ? Math.max(0, drawn - give) / drawn : 0;
    const rgb = rgbOf(k);
    for (const st of chargeStates(sc.q(k), e.Z)) {
      const t = reg.atom(e.Z, st.q, ns.length > 0);
      if (t?.electrons) emit(t, sc.pos(k), frame, st.w * keep, rgb);
    }
  }
  for (let a = 0; a < sc.n; a++) {
    for (const b of sc.nb[a]) {
      const t = b > a ? bondOf(a, b) : null; // each bond once
      if (!t?.electrons || !t.length) continue;
      const [lo, hi] =
        /** @type {any} */ (sc.el(a)).Z <= /** @type {any} */ (sc.el(b)).Z ? [a, b] : [b, a];
      const d = sc.delta(lo, hi);
      const frame = bondFrame(d, t.length);
      if (!frame) continue;
      const mid = sc.pos(lo).map((c, i) => c + d[i] / 2);
      const [ra, rb] = [rgbOf(lo), rgbOf(hi)];
      emit(
        t,
        mid,
        frame,
        covalency(sc.q(lo), sc.q(hi)),
        [0, 1, 2].map((c) => (ra[c] + rb[c]) / 2),
      );
    }
  }
  return { data: out, count };
}
