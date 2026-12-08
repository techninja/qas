/**
 * Renderer_Readout model (canvas-first-ui task 31.1, Req 41.1; design §34), pure: the orbital
 * layer's `state()` (sandboxOrbitals.js) worded for the Developer_Drawer readout. The console
 * note of a fall to the plain glow (Req 41.6) is splatGlowNote.js.
 *
 * WebGPU is `available` (a WebGPU renderer is built and not lost), `lost` (its device was lost
 * and the Canvas path took over), `absent` (never usable on this page), or `checking` (the
 * adapter request has not settled). The absent reasons, the most basic first: not a secure
 * context (WebGPU exists only on https or localhost, so `navigator.gpu` is missing too), then
 * `navigator.gpu` missing, then the adapter request failed (no adapter), then any other set-up
 * failure (a device, shader, or presentation error), with its message.
 * @module sim/splat/splatStatus
 */

/**
 * The orbital layer's `state()`.
 * @typedef {object} OrbitalState
 * @property {import('#sim/splat/splatChoice.js').RendererKind} kind  the renderer kind drawn
 * @property {{ adapter: any } | null} gpu  the WebGPU renderer while it is usable
 * @property {{ reason: string } | null} fallback  the splat Canvas fallback and why it exists
 * @property {string} lost  the device-loss reason ('' when none)
 * @property {number} drawn  splat records drawn in the last frame
 * @property {number} atoms  atoms in the last frame
 * @property {number} max  `CANVAS_SPLAT_MAX_ATOMS`
 * @property {boolean} splats  the "Gaussian Splats" render toggle
 * @property {boolean} api  whether `navigator.gpu` exists
 * @property {boolean} secure  `window.isSecureContext`
 * @property {boolean} isolated  `crossOriginIsolated` (the SharedArrayBuffer Snapshot transport)
 * @property {boolean} [lod]  the Canvas_LOD draws this frame (task 31.3, sandboxOrbitalsLod.js)
 * @property {number} [clouds]  its cloud set's size (the rest draw the plain glow)
 * @property {number} [lodFps]  its last checked render frame rate, fps (NaN before the first)
 * @property {string} [lodOver]  why its budget does not hold ('' while it holds)
 */
/** @typedef {'available' | 'lost' | 'absent' | 'checking'} GpuStatus */

/** `createSplatRenderer`'s reason when `requestAdapter` gives no adapter (splatGpuInit.js). */
export const NO_ADAPTER = 'no WebGPU adapter';

/** The readout's second line on a page that is not a secure context. */
export const SECURE_HINT =
  'WebGPU needs a secure context: open the page over https or on localhost';

/** The renderer kinds, as the readout names them. */
export const KIND_TEXT = Object.freeze({
  webgpu: 'webgpu (clouds on WebGPU)',
  'splat-canvas': 'splat-canvas (clouds on the Canvas)',
  canvas: 'canvas (plain glow, no clouds)',
});

/** An adapter's vendor and architecture, else its description. @param {any} a */
const adapterText = (a) => {
  const name = [a?.vendor, a?.architecture].filter(Boolean).join(' ') || a?.description;
  return `${name || 'adapter'}${a?.fallback ? ' (software fallback adapter)' : ''}`;
};

/**
 * Whether WebGPU is available, lost, absent, or still being checked, and why.
 * @param {OrbitalState | null | undefined} s
 * @returns {{ status: GpuStatus, why: string }}
 */
export function gpuStatus(s) {
  if (!s) return { status: 'checking', why: 'the orbital layer is not mounted yet' };
  if (s.gpu) return { status: 'available', why: adapterText(s.gpu.adapter) };
  if (s.lost) return { status: 'lost', why: `device lost: ${s.lost}` };
  if (!s.fallback) return { status: 'checking', why: 'requesting an adapter' };
  if (!s.secure) return { status: 'absent', why: 'not a secure context (http)' };
  if (!s.api) return { status: 'absent', why: 'navigator.gpu missing' };
  if (s.fallback.reason === NO_ADAPTER) return { status: 'absent', why: 'adapter request failed' };
  return { status: 'absent', why: `set-up failed: ${s.fallback.reason}` };
}

/**
 * Whether the renderer is on the plain glow because the atoms are over the Canvas cloud limit
 * and WebGPU is settled as lost or absent.
 * @param {OrbitalState | null | undefined} s
 */
export function glowForCount(s) {
  if (!s || s.kind !== 'canvas' || !s.splats || s.atoms <= s.max) return false;
  const { status } = gpuStatus(s);
  return status === 'lost' || status === 'absent';
}

/**
 * The one-line answer to "why does it look like this?"; the WebGPU row below it says why.
 * @param {OrbitalState | null | undefined} s
 */
export function verdict(s) {
  const g = gpuStatus(s);
  if (!s) return 'Starting the orbital layer';
  if (s.kind === 'webgpu') return 'Clouds on WebGPU';
  const n = s.clouds ?? 0;
  if (s.kind === 'splat-canvas' && s.lod)
    return `Clouds on the Canvas for the ${n} nearest atoms; glow for ${s.atoms - n}`;
  if (s.kind === 'splat-canvas') return `Clouds on the Canvas: WebGPU ${g.status}`;
  if (!s.splats) return 'Plain glow: the Gaussian Splats toggle is off';
  const budget = s.lodOver ? '; Canvas_LOD over budget' : '';
  if (glowForCount(s))
    return `Plain glow: ${s.atoms} atoms > ${s.max} and WebGPU ${g.status}${budget}`;
  if (g.status === 'checking') return 'Plain glow until the WebGPU check settles';
  return 'Plain glow while the Canvas clouds start';
}

/**
 * The atom count against the Canvas cloud limit and the WebGPU path.
 * @param {OrbitalState} s
 */
export const atomsText = (s) =>
  `${s.atoms}, ${s.atoms > s.max ? 'over' : 'within'} the Canvas cloud limit of ${s.max}; ` +
  'WebGPU: no limit';

/**
 * The Canvas_LOD's part of the Renderer row (task 31.3): the split and its measured frame rate
 * while it draws, why it is off over the limit once its budget does not hold, else nothing.
 * @param {OrbitalState} s
 */
export function lodText(s) {
  const n = s.clouds ?? 0;
  const rate = Number.isFinite(s.lodFps) ? `${s.lodFps?.toFixed(1)} fps` : 'measuring';
  if (s.lod) return `; Canvas_LOD: ${n} clouds + ${s.atoms - n} glow, ${rate}`;
  return s.lodOver && s.atoms > s.max ? `; Canvas_LOD off: ${s.lodOver}` : '';
}

/**
 * `crossOriginIsolated`, which the SharedArrayBuffer Snapshot transport needs (simClient.js).
 * @param {boolean} on
 */
export const isolationText = (on) =>
  `crossOriginIsolated: ${on ? 'yes, SharedArrayBuffer' : 'no, postMessage'} snapshots`;

/**
 * The Renderer_Readout: a tone, the verdict, an optional hint, and the WebGPU, Renderer,
 * Atoms, and Isolated rows.
 * @param {OrbitalState | null | undefined} s
 */
export function readoutFace(s) {
  const g = gpuStatus(s);
  const drawn = s && s.kind !== 'canvas' ? `, ${s.drawn} splats` : '';
  return {
    tone: !s ? 'checking' : s.kind === 'canvas' ? 'glow' : 'clouds',
    verdict: verdict(s),
    hint: s && !s.secure && !s.gpu ? SECURE_HINT : '',
    status: g.status,
    gpu: `${g.status}: ${g.why}`,
    kind: s ? `${KIND_TEXT[s.kind]}${drawn}${lodText(s)}` : '–',
    atoms: s ? atomsText(s) : '–',
    isolated: s ? isolationText(s.isolated) : '–',
  };
}
