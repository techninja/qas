/**
 * WGSL of the Splat_Renderer's WebGPU path (splatGpu.js), and the kernel and
 * tone-map constants the Canvas fallback shares (splatSprite.js).
 *
 * SPLAT_WGSL: one instanced draw, 6 vertices (a quad) per template point and
 * one instance per cloud or bond (the record of splatFrame.js). A point is
 * placed at the instance centre + M·p (pm) · k (px/pm) and drawn as a round
 * 2D Gaussian, windowed to reach 0 at KERNEL_R σ, whose integral is its
 * electrons, so the target accumulates the column density (electrons per
 * pm², × the exposure) and the colour weighted by it. Blending is additive:
 * overlapping clouds, bonded or not, add up to shared density without any
 * sorting. Points past the instance's level of detail collapse to a
 * degenerate quad, and the drawn ones carry their share.
 *
 * TONE_WGSL: a full-screen triangle that maps the column density D to the
 * opacity 1 − e^(−D^γ), γ = TONE_GAMMA (a display tone map, so a dense ion
 * core does not blow out and a lone H 1s cloud stays visible), with the
 * density-weighted mean colour, premultiplied, onto the canvas.
 * @module sim/splat/splatShaders
 */

/** Byte size of the splat pass uniform block `U`. */
export const UNIFORM_BYTES = 32;
/** Kernel radius in σ; the kernel is e^(−r²/2) − e^(−R²/2), 0 at the rim. */
export const KERNEL_R = 3;
export const KERNEL_EDGE = Math.exp(-0.5 * KERNEL_R * KERNEL_R);
/** Integral of the windowed kernel over that of the full Gaussian. */
export const KERNEL_NORM = (1 - KERNEL_EDGE * (1 + 0.5 * KERNEL_R * KERNEL_R)) / (1 - KERNEL_EDGE);
/** Tone-map exponent γ. */
export const TONE_GAMMA = 0.7;
/** Tone-mapped opacity of a column density. @param {number} d */
export const toneAlpha = (d) => 1 - Math.exp(-(d > 0 ? d ** TONE_GAMMA : 0));
/** Windowed kernel at squared radius r² (σ units), peak 1. @param {number} r2 */
export const kernel = (r2) =>
  r2 >= KERNEL_R * KERNEL_R ? 0 : (Math.exp(-0.5 * r2) - KERNEL_EDGE) / (1 - KERNEL_EDGE);

const f = (/** @type {number} */ x) => x.toFixed(8);

export const SPLAT_WGSL = /* wgsl */ `
struct U { size: vec2f, nPts: u32, minSigma: f32, exposure: f32, p0: f32, p1: f32, p2: f32 };
struct Inst { c: vec4f, m0: vec4f, m1: vec4f, m2: vec4f, col: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> pts: array<vec4f>;
@group(0) @binding(2) var<storage, read> inst: array<Inst>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) col: vec4f };
const R = ${f(KERNEL_R)};
const EDGE = ${f(KERNEL_EDGE)};
const NORM = ${f(2 * Math.PI * KERNEL_NORM)};
const QUAD = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
                             vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = inst[ii];
  let j = vi / 6u;
  let nUse = max(1u, u32(ceil(I.col.w * f32(u.nPts))));
  var o: V;
  if (j >= nUse) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let p = pts[u32(I.c.w) * u.nPts + j];
  let off = I.m0.xyz * p.x + I.m1.xyz * p.y + I.m2.xyz * p.z;
  let sPx = max(I.m0.w * I.c.z, u.minSigma);
  let sPm = sPx / I.c.z;
  var quad = QUAD;
  let corner = quad[vi % 6u] * R;
  let px = I.c.xy + off.xy * I.c.z + corner * sPx;
  o.pos = vec4f(px.x / u.size.x * 2.0 - 1.0, 1.0 - px.y / u.size.y * 2.0, 0.0, 1.0);
  o.q = corner;
  let share = f32(u.nPts) / f32(nUse);
  o.col = vec4f(I.col.rgb, u.exposure * p.w * I.m1.w * share / (NORM * sPm * sPm));
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let r2 = dot(v.q, v.q);
  if (r2 >= R * R) { discard; }
  let a = v.col.a * (exp(-0.5 * r2) - EDGE) / (1.0 - EDGE);
  return vec4f(v.col.rgb * a, a);
}
`;

export const TONE_WGSL = /* wgsl */ `
@group(0) @binding(0) var acc: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let a = textureLoad(acc, vec2i(p.xy), 0);
  if (a.a <= 1e-5) { return vec4f(0.0); }
  let alpha = 1.0 - exp(-pow(a.a, ${f(TONE_GAMMA)}));
  return vec4f(a.rgb / a.a * alpha, alpha);
}
`;
