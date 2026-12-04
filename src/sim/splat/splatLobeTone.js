/**
 * Tone pass of the Orbitals_Mode lobes on WebGPU (split from
 * splatLobeShaders.js; canvas-first-ui tasks 21.5, 23.1 and 23.3, design
 * §23, §24; splatGpuLobes.js), generated from the tunables of
 * splatLobeStyle.js and splatLobeShade.js and the phase colours of
 * splatCharge.js, with `lobeTone`, its CPU reference.
 *
 * LOBE_TONE_WGSL: a full-screen triangle onto the canvas from the lobe
 * pass's three targets (splatLobeShaders.js), premultiplied:
 * - the phase-tie rule (task 23.3): where an owning − part's body covers
 *   the pixel (`minus` r past 0.5, the iso line) the − phase draws, at the −
 *   fill, with that part's own shade, glint and tint; elsewhere the phase of
 *   the larger fill (− where g > r), × the mean shade and toward white by
 *   the mean glint (`tint`, the lobes' sharp-weighted sums), except in the
 *   faint glow outside every body, where the two halos blend by their
 *   fills (`HALO_BLEND`) as the Canvas `lighten` blends them. A phase colour
 *   is tinted by the charge toward its own luminance-matched targets
 *   (`PHASE_TARGETS`), so a body pixel draws one phase's colour, never a mix;
 * - over the body the + rim in the + colour, hidden inside an owning −
 *   body, then the − (double) rim in the − colour, each `rimLight` of the
 *   way to white.
 * The Canvas fallback draws the same rule with its compositing order
 * (splatCanvasLobes.js).
 * @module sim/splat/splatLobeTone
 */
import { PHASE_MINUS, PHASE_PLUS, PHASE_TARGETS } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE as S, smoothstep } from '#sim/splat/splatLobeStyle.js';
import { LOBE_LIGHT as L } from '#sim/splat/splatLobeShade.js';
import { TONE_FLOOR } from '#sim/splat/splatShaders.js';

/** The ownership ramp of `minus` r about the iso line (0.5), a pixel wide. */
export const OWN_RAMP = Object.freeze([0.35, 0.65]);
/**
 * Fills over which a pixel turns from glow to body: below the first (halos only, ≤ `glow`) the
 * two phases' halos blend by their fills, as the Canvas `lighten` blends them, so the faint glow
 * shows no hard phase edge; from the second (a body) one phase draws.
 */
export const HALO_BLEND = Object.freeze([S.glow, 2 * S.glow]);
const f = (/** @type {number} */ x) => x.toFixed(8);
/** A 0–255 colour as a WGSL vec3f in 0–1. @param {readonly number[]} c */
const v3 = (c) => `vec3f(${c.map((x) => f(x / 255)).join(', ')})`;
const [[RP, PP], [RM, PM]] = PHASE_TARGETS;

export const LOBE_TONE_WGSL = /* wgsl */ `
@group(0) @binding(0) var tint: texture_2d<f32>;
@group(0) @binding(1) var lobe: texture_2d<f32>;
@group(0) @binding(2) var minus: texture_2d<f32>;
const PLUS = ${v3(PHASE_PLUS)};
const MINUS = ${v3(PHASE_MINUS)};
const RICH_P = ${v3(RP)};
const POOR_P = ${v3(PP)};
const RICH_M = ${v3(RM)};
const POOR_M = ${v3(PM)};
const RIM_LIGHT = ${f(S.rimLight)};
const HALO_SHADE = ${f(L.haloShade)};
fn tinted(c: vec3f, rich: vec3f, poor: vec3f, tau: f32) -> vec3f {
  let tr = clamp(tau, 0.0, 1.0);
  let tp = clamp(-tau, 0.0, 1.0);
  return c * (1.0 - tr - tp) + rich * tr + poor * tp;
}
fn surface(c: vec3f, shade: f32, glint: f32) -> vec3f {
  let g = clamp(glint, 0.0, 1.0);
  return clamp(c * shade * (1.0 - g) + vec3f(g), vec3f(0.0), vec3f(1.0));
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let l = textureLoad(lobe, vec2i(p.xy), 0);
  let t = textureLoad(tint, vec2i(p.xy), 0);
  let q = textureLoad(minus, vec2i(p.xy), 0);
  let own = smoothstep(${f(OWN_RAMP[0])}, ${f(OWN_RAMP[1])}, q.r);
  var m = vec3f(0.0, HALO_SHADE, 0.0);
  if (t.a > 1e-7) { m = t.rgb / t.a; }
  let cp = tinted(PLUS, RICH_P, POOR_P, m.x);
  let cm = tinted(MINUS, RICH_M, POOR_M, mix(m.x, q.a - 1.0, own));
  let ch = tinted(MINUS, RICH_M, POOR_M, m.x);
  let glow = (cp * l.r + ch * l.g) / max(l.r + l.g, 1e-6);
  let hard = smoothstep(${f(HALO_BLEND[0])}, ${f(HALO_BLEND[1])}, max(l.r, l.g));
  let c0 = mix(glow, select(cp, ch, l.g > l.r), hard);
  let surf = mix(surface(c0, m.y, m.z), surface(cm, q.g, q.b), own);
  let fill = clamp(mix(max(l.r, l.g), l.g, own), 0.0, 1.0);
  let rp = clamp(l.b, 0.0, 1.0) * (1.0 - own);
  let rm = clamp(l.a, 0.0, 1.0);
  var rgb = surf * fill;
  var a = fill;
  rgb = (cp + (vec3f(1.0) - cp) * RIM_LIGHT) * rp + rgb * (1.0 - rp);
  a = rp + a * (1.0 - rp);
  rgb = (cm + (vec3f(1.0) - cm) * RIM_LIGHT) * rm + rgb * (1.0 - rm);
  a = rm + a * (1.0 - rm);
  if (a <= ${f(TONE_FLOOR)}) { return vec4f(0.0); }
  return vec4f(rgb, a);
}
`;

const c01 = (/** @type {readonly number[]} */ c) => c.map((x) => x / 255);
const K = { P: c01(PHASE_PLUS), M: c01(PHASE_MINUS), RP: c01(RP), PP: c01(PP), RM: c01(RM), PM: c01(PM) }; // prettier-ignore
const clamp01 = (/** @type {number} */ x) => Math.min(1, Math.max(0, x));
/** @param {number[]} c @param {number[]} r @param {number[]} p @param {number} tau */
const tinted = (c, r, p, tau) => {
  const [tr, tp] = [clamp01(tau), clamp01(-tau)];
  return c.map((v, i) => v * (1 - tr - tp) + r[i] * tr + p[i] * tp);
};
/** @param {number[]} c @param {number} shade @param {number} glint */
const surface = (c, shade, glint) => c.map((v) => clamp01(v * shade * (1 - clamp01(glint)) + clamp01(glint))); // prettier-ignore
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) =>
  a + (b - a) * t;

/**
 * CPU reference of LOBE_TONE_WGSL at one pixel: premultiplied [r, g, b, a] (0–1) of the three
 * targets' texels `lobe`, `tint` and `minus` (4 numbers each), and the phase drawn (+1, −1).
 * @param {ArrayLike<number>} l @param {ArrayLike<number>} t @param {ArrayLike<number>} q
 * @returns {{ rgba: number[], phase: number, own: number }}
 */
export function lobeTone(l, t, q) {
  const own = smoothstep(OWN_RAMP[0], OWN_RAMP[1], q[0]);
  const m = t[3] > 1e-7 ? [t[0] / t[3], t[1] / t[3], t[2] / t[3]] : [0, L.haloShade, 0];
  const cp = tinted(K.P, K.RP, K.PP, m[0]);
  const cm = tinted(K.M, K.RM, K.PM, mix(m[0], q[3] - 1, own));
  const ch = tinted(K.M, K.RM, K.PM, m[0]);
  const neg = l[1] > l[0];
  const hard = smoothstep(HALO_BLEND[0], HALO_BLEND[1], Math.max(l[0], l[1]));
  const sum = Math.max(l[0] + l[1], 1e-6);
  const c0 = cp.map((v, i) => mix((v * l[0] + ch[i] * l[1]) / sum, neg ? ch[i] : v, hard));
  const [s0, s1] = [surface(c0, m[1], m[2]), surface(cm, q[1], q[2])];
  const fill = clamp01(mix(Math.max(l[0], l[1]), l[1], own));
  const rp = clamp01(l[2]) * (1 - own),
    rm = clamp01(l[3]);
  let rgb = s0.map((v, i) => mix(v, s1[i], own) * fill);
  let a = fill;
  rgb = rgb.map((v, i) => (cp[i] + (1 - cp[i]) * S.rimLight) * rp + v * (1 - rp));
  a = rp + a * (1 - rp);
  rgb = rgb.map((v, i) => (cm[i] + (1 - cm[i]) * S.rimLight) * rm + v * (1 - rm));
  a = rm + a * (1 - rm);
  const rgba = a <= TONE_FLOOR ? [0, 0, 0, 0] : [...rgb, a];
  return { rgba, phase: own >= 0.5 || neg ? -1 : 1, own };
}
