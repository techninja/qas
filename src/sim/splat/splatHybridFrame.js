/**
 * VSEPR lobe directions of a hybridized atom (canvas-first-ui Req 30.16,
 * 30.18; design §23), pure. The σ lobes point along the atom's own bond
 * vectors, so each meets its partner's lobe or 1s (the σ overlap); the lone
 * pair and radical lobes and the π p axes are placed about them:
 *
 * - sp³ with 3 bonds (NH₃): the lone pair opposite their sum. With 2 (H₂O):
 *   two lone pairs in the plane through the bisector perpendicular to the
 *   bond plane, symmetric about it, opposite the bonds, at the angle that
 *   Coulson's orthogonality condition 1 + λᵢλⱼ·cos θᵢⱼ = 0 gives from the
 *   bond angle θ (`lonePairAngle`; C. A. Coulson, Valence, 1952): the bond
 *   hybrids' s share is −cos θ/(1 − cos θ) and the lone pairs share the
 *   rest, so 104.5° gives 115.3° and 109.47° gives 109.47°. With 1 (HF):
 *   three lobes at 109.47° to the bond, 120° apart.
 * - sp²: 3 bonds set the π axis (the normal of their plane); with 2 the
 *   lone pair is opposite their bisector; with 1 (O of O₂, O of C=O) two
 *   lobes at 120° to the bond, and the π axis normal to their plane.
 * - sp: two π axes perpendicular to the bond axis and to each other.
 *
 * A terminal atom's lobes about its one bond are set by `ref`, its
 * partner's other bond, so the O of C=O keeps the molecular plane; without
 * one, by the bond's perpendicular in the screen plane. Each π axis is
 * signed by the fixed world vector SIGN_REF, so the p orbitals of a π bond
 * put their + lobes on the same side (an in-phase, bonding π).
 * @module sim/splat/splatHybridFrame
 */
import { cross } from '#sim/splat/splatFrame.js';

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {import('#sim/splat/splatHybrid.js').Hybrid} Hybrid */

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {number[]} v @param {number} s @returns {Vec3} */
const scale = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
/** @param {number[]} a @param {number[]} b @returns {Vec3} */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Unit vector, or null for a (near) zero one. @param {number[]} v @returns {Vec3 | null} */
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-6 ? scale(v, 1 / l) : null;
};
/** Unit part of `v` ⟂ the unit `a`, or null. @param {number[]} v @param {Vec3} a */
const ortho = (v, a) => unit(add(v, scale(a, -dot(v, a))));
/** A unit vector ⟂ the unit `a`, in the screen plane unless `a` is the view axis. @param {Vec3} a */
const perp = (a) => unit([-a[1], a[0], 0]) ?? /** @type {Vec3} */ ([1, 0, 0]);

/** Fixed world vector that signs every π axis. */
export const SIGN_REF = Object.freeze(/** @type {Vec3} */ (scale([1, 2, 3], 1 / Math.sqrt(14))));
/** `v` or −v, whichever points along SIGN_REF. @param {Vec3} v */
export const signed = (v) => (dot(v, SIGN_REF) < 0 ? scale(v, -1) : v);

/**
 * Angle (rad) between the two lone pairs of an sp³ atom whose two bonds are
 * θ apart, by Coulson's orthogonality condition.
 * @param {number} theta
 */
export function lonePairAngle(theta) {
  const c = Math.cos(theta);
  const sBond = Math.min(0.5, Math.max(0, -c / (1 - c)));
  const sLone = (1 - 2 * sBond) / 2;
  return Math.acos(Math.max(-1, -sLone / (1 - sLone)));
}

/** `cos α`·a + `sin α`·(cos φ·e1 + sin φ·e2). @param {Vec3} a @param {Vec3} e1 @param {Vec3} e2 @param {number} ca @param {number} phi */
const cone = (a, e1, e2, ca, phi) => {
  const sa = Math.sqrt(1 - ca * ca);
  return add(scale(a, ca), add(scale(e1, sa * Math.cos(phi)), scale(e2, sa * Math.sin(phi))));
};

/**
 * Lobe directions (unit, world) of hybrid `h` on bonds `bonds` (vectors to
 * the partners): `sigma` the bond directions, `lone` the lone-pair lobes
 * then the radical lobe, `pi` the π p axes.
 * @param {Hybrid} h @param {number[][]} bonds @param {number[] | null} [ref]
 * @returns {{ sigma: Vec3[], lone: Vec3[], pi: Vec3[] }}
 */
export function lobeDirections(h, bonds, ref = null) {
  const u = bonds.map((b) => unit(b) ?? /** @type {Vec3} */ ([0, 0, 1]));
  /** @type {Vec3[]} */ let lone = [];
  /** @type {Vec3[]} */ let pi = [];
  if (u.length === 1) {
    const a = scale(u[0], -1);
    const e1 = (ref && ortho(ref, a)) ?? perp(a);
    const e2 = cross(a, e1);
    if (h.kind === 'sp3')
      lone = [0, 1, 2].map((k) => cone(a, e1, e2, 1 / 3, (2 * Math.PI * k) / 3));
    else if (h.kind === 'sp2')
      [lone, pi] = [[0, Math.PI].map((f) => cone(a, e1, e2, 0.5, f)), [e2]];
    else [lone, pi] = [[a], [e1, e2]];
  } else if (u.length === 2) {
    const opp = unit(scale(add(u[0], u[1]), -1));
    const a = opp ?? perp(u[0]);
    const m = unit(cross(u[0], u[1])) ?? cross(u[0], a);
    if (h.kind === 'sp3') {
      const half = lonePairAngle(Math.acos(Math.min(1, Math.max(-1, dot(u[0], u[1]))))) / 2;
      lone = [1, -1].map((s) => add(scale(a, Math.cos(half)), scale(m, s * Math.sin(half))));
    } else if (h.kind === 'sp2') [lone, pi] = [[a], [m]];
    else {
      const axis = unit(add(u[0], scale(u[1], -1))) ?? u[0];
      const e1 = perp(axis);
      pi = [e1, cross(axis, e1)];
    }
  } else if (u.length === 3) {
    const n = unit(add(cross(u[0], u[1]), add(cross(u[1], u[2]), cross(u[2], u[0]))));
    const normal = n ?? perp(u[0]);
    if (h.kind === 'sp3') lone = [unit(scale(add(u[0], add(u[1], u[2])), -1)) ?? normal];
    else pi = [normal];
  }
  return {
    sigma: u,
    lone: lone.slice(0, h.lone + h.radical),
    pi: pi.slice(0, h.pi).map(signed),
  };
}
