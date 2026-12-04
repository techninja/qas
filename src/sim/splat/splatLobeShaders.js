/**
 * WGSL of the Orbitals_Mode lobe pass on WebGPU (canvas-first-ui task 21.5,
 * design §23; full mixtures since task 23.1, design §24; splatGpuLobes.js),
 * generated from the tunables of splatLobeStyle.js and splatLobeShade.js and
 * the phase colours of splatCharge.js.
 *
 * LOBE_WGSL: one instanced draw, a screen-space quad per lobe part record
 * (splatLobes.js) covering its projected bound. The fragment loops over the
 * part's packed Gaussians (`gs`, splatLobePack.js: the record's offset and
 * count) and sums its normalised column n and the analytic gradient ∇n, so
 * the silhouette is the true lobe's iso line. From them: the fill (inside
 * the iso level, anti-aliased over |∇n| per px), the rim (`rimPx` px either
 * side of the iso line, the distance (n − iso)/|∇n|), and the surface shade
 * of the pseudo-normal (splatLobeShade.js). Three targets:
 * - `tint` (rgba16float, additive): Σ w·τ (the signed charge tint, + toward
 *   RICH), Σ w·shade·value (the atom's display value, record 32, task 23.2),
 *   Σ w·glint, Σ w, with w = keep·2^(sharp·(n − 1)), so where lobes overlap
 *   the one of larger n gives the shade;
 * - `lobe` (rgba16float, blend `max`): r the + fill, g the − fill, b the +
 *   rim, a the − rim (a double line, `rimGap` inside the iso line, task
 *   23.3), so the union of the lobes is the per-pixel max of their own
 *   opacities (order-independent) and keeps each lobe's outline;
 * - `minus` (rgba16float, blend `max`), written by the − parts that own
 *   their body (splatLobeStyle.js `ownsBody`, the phase-tie rule of task
 *   23.3): r how far inside the iso line (the edge's smoothstep, 0.5 on the
 *   line), g its shade × value, b its glint, a τ + 1.
 * LOBE_TONE_WGSL (splatLobeTone.js) composes them onto the canvas.
 * @module sim/splat/splatLobeShaders
 */
import { LOBE_STYLE as S } from '#sim/splat/splatLobeStyle.js';
import { LOBE_LIGHT as L } from '#sim/splat/splatLobeShade.js';

export { LOBE_TONE_WGSL } from '#sim/splat/splatLobeTone.js';
const f = (/** @type {number} */ x) => x.toFixed(8);

export const LOBE_WGSL = /* wgsl */ `
struct U { size: vec2f, p0: f32, p1: f32 };
struct L { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f,
           i: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> lobes: array<L>;
@group(0) @binding(2) var<storage, read> gs: array<vec4f>;
struct V {
  @builtin(position) pos: vec4f,
  @location(0) px: vec2f,
  @location(1) @interpolate(flat) s: vec4f,
  @location(2) @interpolate(flat) t: vec4f,
  @location(3) @interpolate(flat) val: f32,
};
struct F { @location(0) tint: vec4f, @location(1) lobe: vec4f, @location(2) minus: vec4f };
const ISO = ${f(S.iso)};
const RIM_GAP = ${f(S.rimGap)};
const RIM_GAP_FRAC = ${f(S.rimGapFrac)};
const OWN_KEEP = ${f(S.ownKeep)};
const SOFT = ${f(S.soft)};
const FILL = ${f(S.fill)};
const CORE = ${f(S.core)};
const GLOW_ISO = ${f(S.glowIso)};
const GLOW = ${f(S.glow)};
const RIM = ${f(S.rim)};
const RIM_PX = ${f(S.rimPx)};
const BLUR_SOFT = ${f(S.blurSoft)};
const KEY = vec3f(${L.key.map(f).join(', ')});
const RELIEF = ${f(L.relief)};
const AMBIENT = ${f(L.ambient)};
const DIFFUSE = ${f(L.diffuse)};
const WRAP = ${f(L.wrap)};
const FRESNEL = ${f(L.fresnel)};
const FRESNEL_POW = ${f(L.fresnelPow)};
const HALO_SHADE = ${f(L.haloShade)};
const SHARP = ${f(L.sharp)};
const QUAD = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
                             vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = lobes[ii];
  var quad = QUAD;
  let q = quad[vi];
  let px = I.f.xy + I.f.zw * q.x + I.g.xy * q.y;
  var o: V;
  o.pos = vec4f(px.x / u.size.x * 2.0 - 1.0, 1.0 - px.y / u.size.y * 2.0, 0.0, 1.0);
  o.px = px;
  o.s = vec4f(I.b.z, I.b.w, I.c.w, I.d.x);
  o.t = vec4f(I.d.y - I.d.z, I.e.z, I.e.x, I.e.y);
  o.val = I.i.x;
  return o;
}
@fragment fn fs(v: V) -> F {
  let off = u32(v.t.z);
  let cnt = u32(v.t.w);
  var n = 0.0;
  var g = vec2f(0.0);
  for (var i = 0u; i < cnt; i++) {
    let A = gs[2u * (off + i)];
    let B = gs[2u * (off + i) + 1u];
    let d = v.px - A.xy;
    let sd = vec2f(B.x * d.x + B.y * d.y, B.y * d.x + B.z * d.y);
    let e = A.z * exp(-0.5 * dot(d, sd));
    n += e;
    g -= e * sd;
  }
  n = max(n, 0.0);
  let gl = length(g);
  let keep = v.s.y;
  let blur = v.s.w;
  let ew = max(SOFT + BLUR_SOFT * blur, gl);
  let inside = smoothstep(ISO - ew, ISO + ew, n);
  let body = FILL + (CORE - FILL) * smoothstep(ISO, 1.0, n);
  let eg = max(SOFT, gl);
  let halo = GLOW * smoothstep(GLOW_ISO - eg, GLOW_ISO + eg, n) * min(1.0, n / ISO);
  let fill = keep * max(inside * body, halo);
  let minus = v.s.z < 0.0;
  let sd = (n - ISO) / max(gl, 1e-6);
  let gap = select(1e9, min(RIM_GAP, RIM_GAP_FRAC * v.t.y), minus);
  let line = max(1.0 - smoothstep(RIM_PX - 0.5, RIM_PX + 0.5, abs(sd)),
                 1.0 - smoothstep(RIM_PX - 0.5, RIM_PX + 0.5, abs(sd - gap)));
  let rim = select(0.0, keep * (1.0 - blur) * RIM * line, v.s.x > ISO);
  if (fill <= 0.0 && rim <= 0.0) { discard; }
  let t = clamp((n - ISO) / (1.0 - ISO), 0.0, 1.0);
  let nv = vec3f(-g * (RELIEF * v.t.y / (2.0 * (1.0 - ISO))), sqrt(t));
  let N = select(vec3f(0.0, 0.0, 1.0), normalize(nv), dot(nv, nv) > 1e-12);
  let diff = clamp((dot(N, KEY) + WRAP) / (1.0 + WRAP), 0.0, 1.0);
  let shade = mix(HALO_SHADE, AMBIENT + DIFFUSE * diff, inside);
  let glint = inside * FRESNEL * pow(max(1.0 - N.z, 0.0), FRESNEL_POW);
  let w = keep * exp2(SHARP * (min(n, 1.5) - 1.0));
  var o: F;
  o.tint = vec4f(w * v.t.x, w * shade * v.val, w * glint, w);
  o.lobe = select(vec4f(fill, 0.0, rim, 0.0), vec4f(0.0, fill, 0.0, rim), minus);
  let own = minus && keep >= OWN_KEEP && v.s.x > ISO;
  o.minus = select(vec4f(0.0), vec4f(inside, shade * v.val, glint, v.t.x + 1.0), own);
  return o;
}
`;
