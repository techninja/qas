/**
 * WGSL of the Orbitals_Mode lobe pass on WebGPU (canvas-first-ui task 21.5,
 * design §23; splatGpuLobes.js), generated from the tunables of
 * splatLobeStyle.js and the phase colours of splatCharge.js.
 *
 * LOBE_WGSL: one instanced draw, a ±KERNEL_R σ quad per lobe record
 * (splatLobes.js). The fragment evaluates the part's normalised density
 * n = n₀·profile(q) and its own fill and rim (the rim from fwidth(n), so it
 * is `rimPx` px wide at any zoom) and writes two targets:
 * - `tint` (rgba16float, additive): Σ w·(tint toward RICH), Σ w·(tint toward
 *   POOR), Σ w, w = n·keep, the charge tint weighted over the lobes there;
 * - `lobe` (rgba16float, blend `max`): r the + fill, g the − fill, b the
 *   rim, so the union of the lobes is the per-pixel max of their own
 *   opacities (order-independent) and keeps each lobe's outline.
 *
 * LOBE_TONE_WGSL: a full-screen triangle onto the canvas. Opacity: the rim
 * over the larger fill; colour: the phase of the larger fill (− where g > r),
 * the Okabe–Ito orange or sky blue tinted by the mean tint, the rim lightened
 * toward white; premultiplied.
 * @module sim/splat/splatLobeShaders
 */
import { PHASE_MINUS, PHASE_PLUS, POOR, RICH } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE as S } from '#sim/splat/splatLobeStyle.js';
import { KERNEL_EDGE, KERNEL_R, TONE_FLOOR } from '#sim/splat/splatShaders.js';

const f = (/** @type {number} */ x) => x.toFixed(8);
/** A 0–255 colour as a WGSL vec3f in 0–1. @param {readonly number[]} c */
const v3 = (c) => `vec3f(${c.map((x) => f(x / 255)).join(', ')})`;

export const LOBE_WGSL = /* wgsl */ `
struct U { size: vec2f, p0: f32, p1: f32 };
struct L { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> lobes: array<L>;
struct V {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) s: vec4f,
  @location(2) @interpolate(flat) t: vec2f,
};
struct F { @location(0) tint: vec4f, @location(1) lobe: vec4f };
const R = ${f(KERNEL_R)};
const EDGE = ${f(KERNEL_EDGE)};
const ISO = ${f(S.iso)};
const SOFT = ${f(S.soft)};
const FILL = ${f(S.fill)};
const CORE = ${f(S.core)};
const GLOW_ISO = ${f(S.glowIso)};
const GLOW = ${f(S.glow)};
const RIM = ${f(S.rim)};
const RIM_PX = ${f(S.rimPx)};
const BLUR_SOFT = ${f(S.blurSoft)};
const QUAD = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
                             vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = lobes[ii];
  var quad = QUAD;
  let q = quad[vi] * R;
  let px = I.a.xy + I.a.zw * q.x + I.b.xy * q.y;
  var o: V;
  o.pos = vec4f(px.x / u.size.x * 2.0 - 1.0, 1.0 - px.y / u.size.y * 2.0, 0.0, 1.0);
  o.q = q;
  o.s = vec4f(I.b.z, I.b.w, I.c.w, I.d.x);
  o.t = I.d.yz;
  return o;
}
@fragment fn fs(v: V) -> F {
  let r2 = dot(v.q, v.q);
  let n = v.s.x * max(exp(-0.5 * r2) - EDGE, 0.0) / (1.0 - EDGE);
  let fw = fwidth(n);
  if (r2 >= R * R) { discard; }
  let keep = v.s.y;
  let blur = v.s.w;
  let e = max(SOFT + BLUR_SOFT * blur, fw);
  let inside = smoothstep(ISO - e, ISO + e, n);
  let body = FILL + (CORE - FILL) * smoothstep(ISO, 1.0, n);
  let eg = max(SOFT, fw);
  let halo = GLOW * smoothstep(GLOW_ISO - eg, GLOW_ISO + eg, n);
  let fill = keep * max(inside * body, halo);
  let d = abs(n - ISO) / max(fw, 1e-6);
  let rim = select(0.0, keep * (1.0 - blur) * RIM * (1.0 - smoothstep(RIM_PX - 0.5, RIM_PX + 0.5, d)),
                   v.s.x > ISO);
  let w = n * keep;
  var o: F;
  o.tint = vec4f(w * v.t.x, w * v.t.y, w, 0.0);
  o.lobe = select(vec4f(0.0, fill, rim, 0.0), vec4f(fill, 0.0, rim, 0.0), v.s.z > 0.0);
  return o;
}
`;

export const LOBE_TONE_WGSL = /* wgsl */ `
@group(0) @binding(0) var tint: texture_2d<f32>;
@group(0) @binding(1) var lobe: texture_2d<f32>;
const PLUS = ${v3(PHASE_PLUS)};
const MINUS = ${v3(PHASE_MINUS)};
const RICH = ${v3(RICH)};
const POOR = ${v3(POOR)};
const RIM_LIGHT = ${f(S.rimLight)};
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let l = textureLoad(lobe, vec2i(p.xy), 0);
  let fill = clamp(max(l.r, l.g), 0.0, 1.0);
  let rim = clamp(l.b, 0.0, 1.0);
  let a = rim + fill * (1.0 - rim);
  if (a <= ${f(TONE_FLOOR)}) { return vec4f(0.0); }
  let t = textureLoad(tint, vec2i(p.xy), 0);
  let ws = max(t.b, 1e-6);
  let tr = clamp(t.r / ws, 0.0, 1.0);
  let tp = clamp(t.g / ws, 0.0, 1.0 - tr);
  let base = select(PLUS, MINUS, l.g > l.r);
  let c = base * (1.0 - tr - tp) + RICH * tr + POOR * tp;
  let lit = c + (vec3f(1.0) - c) * RIM_LIGHT;
  return vec4f(lit * rim + c * fill * (1.0 - rim), a);
}
`;
