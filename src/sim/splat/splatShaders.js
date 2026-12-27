/**
 * WGSL of the Splat_Renderer's WebGPU path (splatGpu.js), and the kernel and
 * tone-map constants the Canvas fallback shares (splatGradient.js).
 *
 * SPLAT_WGSL: one instanced draw, 6 vertices (a quad) per projected 3D
 * Gaussian (the record of splatProject.js). The quad spans ±KERNEL_R σ along
 * the ellipse's principal axes (σ-scaled, px), so the interpolated corner
 * coordinate q is the Mahalanobis offset and the fragment evaluates
 * exp(−½ dᵀ Σ'⁻¹ d) as exp(−½ |q|²), windowed to reach 0 at the quad's rim
 * and renormalised (KERNEL_NORM) so each Gaussian still integrates to its
 * column density × the ellipse area: amp is the column density peak
 * (exposure × electrons per pm², signed). Blending is additive into an
 * rgba16float target: rgb accumulates colour × density and a the density,
 * both signed, so the hollow-shell and Density_Mode fits (differences of
 * Gaussians) sum to their true, non-negative column density in any order;
 * the colour is per Gaussian, so the phase colours (task 21.3) need no other
 * target.
 *
 * TONE_WGSL: a full-screen triangle that maps the summed column to opacity
 * by the per-atom display mapping of splatDisplay.js (task 23.2): the
 * records' amplitudes are each atom's column over its own peak and their
 * colours carry its value (splatInstances.js `display`), so the sum is the
 * normalised column n and the opacity is `silhouette(n)`, with the
 * density-weighted mean colour, premultiplied, onto the canvas. It replaced
 * the absolute tone map 1 − e^(−D^0.7), under which a diffuse cloud faded out.
 * @module sim/splat/splatShaders
 */
import { DISPLAY, T_NORM } from '#sim/splat/splatDisplay.js';

/** Byte size of the splat pass uniform block `U`. */
export const UNIFORM_BYTES = 16;
/** Kernel radius in σ; the kernel is e^(−r²/2) − e^(−R²/2), 0 at the rim. */
export const KERNEL_R = 3;
export const KERNEL_EDGE = Math.exp(-0.5 * KERNEL_R * KERNEL_R);
/** Integral of the windowed kernel over that of the full Gaussian. */
export const KERNEL_NORM = (1 - KERNEL_EDGE * (1 + 0.5 * KERNEL_R * KERNEL_R)) / (1 - KERNEL_EDGE);
/** Summed density below which a pixel is left transparent (the Orbitals_Mode lobe tone). */
export const TONE_FLOOR = 1e-4;
/**
 * Windowed, renormalised kernel at squared Mahalanobis radius r²: 0 at the
 * rim, and its 2D integral equals the full Gaussian's (2π).
 * @param {number} r2
 */
export const kernel = (r2) =>
  r2 >= KERNEL_R * KERNEL_R
    ? 0
    : (Math.exp(-0.5 * r2) - KERNEL_EDGE) / ((1 - KERNEL_EDGE) * KERNEL_NORM);

const f = (/** @type {number} */ x) => x.toFixed(8);

export const SPLAT_WGSL = /* wgsl */ `
struct U { size: vec2f, p0: f32, p1: f32 };
struct Inst { a: vec4f, b: vec4f, col: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> inst: array<Inst>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) col: vec4f };
const R = ${f(KERNEL_R)};
const EDGE = ${f(KERNEL_EDGE)};
const INV = ${f(1 / ((1 - KERNEL_EDGE) * KERNEL_NORM))};
const QUAD = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
                             vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = inst[ii];
  var quad = QUAD;
  let q = quad[vi] * R;
  let px = I.a.xy + I.a.zw * q.x + I.b.xy * q.y;
  var o: V;
  o.pos = vec4f(px.x / u.size.x * 2.0 - 1.0, 1.0 - px.y / u.size.y * 2.0, 0.0, 1.0);
  o.q = q;
  o.col = vec4f(I.col.rgb, I.b.z);
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let r2 = dot(v.q, v.q);
  if (r2 >= R * R) { discard; }
  let a = v.col.a * (exp(-0.5 * r2) - EDGE) * INV;
  return vec4f(v.col.rgb * a, a);
}
`;

/**
 * The tone pass at `scale` of its opacity: 1 for Density_Mode (TONE_WGSL), the backdrop's
 * opacity for Combined_Mode (splatBackdrop.js, task 23.5). @param {number} [scale]
 */
export const toneWgsl = (scale = 1) => /* wgsl */ `
@group(0) @binding(0) var acc: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let a = textureLoad(acc, vec2i(p.xy), 0);
  if (a.a <= ${f(DISPLAY.fade)}) { return vec4f(0.0); }
  let t = (1.0 - exp(-pow(${f(DISPLAY.gain)} * a.a, ${f(DISPLAY.gamma)}))) * ${f(T_NORM)};
  let w = smoothstep(${f(DISPLAY.fade)}, ${f(DISPLAY.edge)}, a.a);
  let alpha = min(1.0, ${f(DISPLAY.top)} * t * w) * ${f(scale)};
  let rgb = clamp(a.rgb / a.a, vec3f(0.0), vec3f(1.0));
  return vec4f(rgb * alpha, alpha);
}
`;

export const TONE_WGSL = toneWgsl();
