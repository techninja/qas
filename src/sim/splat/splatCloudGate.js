/**
 * Whether the orbital clouds can draw, and why not (canvas-first-ui task 31.2, Req 41.2, 41.3;
 * design §34), pure: the gate of the Toolbar's Cloud_Mode button and of the Developer_Drawer's
 * "Gaussian Splats" toggle, read from the orbital layer's `state()` (sandboxOrbitals.js) and
 * worded with the Renderer_Readout's WebGPU status (splatStatus.js, task 31.1).
 *
 * `canDrawClouds` asks whether the active renderer could draw the clouds with the Gaussian
 * Splats toggle on: WebGPU available (at any atom count), the splat Canvas fallback within
 * `CANVAS_SPLAT_MAX_ATOMS`, or, above it, the Canvas_LOD while the state's `lod` is true (task
 * 31.3 sets it while the LOD path draws; once its budget fails, `lodOver` joins the reason).
 * The toggle is the user's choice, not the renderer's, so it does not enter. While the WebGPU
 * check is still pending the answer is yes, so the controls do not flash a disabled face.
 * @module sim/splat/splatCloudGate
 */
import { drawsClouds } from '#sim/splat/splatChoice.js';
import { gpuStatus } from '#sim/splat/splatStatus.js';

/**
 * The orbital layer's `state()`, with the Canvas_LOD flag task 31.3 adds.
 * @typedef {import('#sim/splat/splatStatus.js').OrbitalState & { lod?: boolean }} GateState
 */

/** The Cloud_Mode button's reason while the Gaussian Splats toggle is off. */
export const SPLATS_OFF = 'Clouds are off: the Gaussian Splats toggle is off (Developer drawer)';

/** The start of the Gaussian Splats toggle's note: what the toggle still does. */
export const GLOW_ONLY = 'Plain glow only.';

/**
 * Whether the active renderer can draw the orbital clouds (Req 41.3), the Gaussian Splats
 * toggle aside. No state yet (the layer is not mounted) counts as yes.
 * @param {GateState | null | undefined} s
 */
export function canDrawClouds(s) {
  if (!s || drawsClouds(s.kind) || s.gpu || s.atoms <= s.max || s.lod === true) return true;
  return gpuStatus(s).status === 'checking';
}

/**
 * Why the active renderer cannot draw the clouds, '' while it can (Req 41.2): the atom count
 * against the Canvas cloud limit and the WebGPU status with its reason, in the readout's words.
 * @param {GateState | null | undefined} s
 */
export function cloudsReason(s) {
  if (!s || canDrawClouds(s)) return '';
  const g = gpuStatus(s);
  const why = `Clouds need WebGPU here: ${s.atoms} atoms > ${s.max}; WebGPU ${g.status}: ${g.why}`;
  return s.lodOver ? `${why}; the Canvas_LOD is over its frame budget (${s.lodOver})` : why;
}

/**
 * The two controls' reasons, '' where a control is active. `clouds` is the Cloud_Mode
 * button's: `cloudsReason`, else `SPLATS_OFF` while the toggle is off (a new Cloud_Mode would
 * change nothing drawn). `splats` is the Gaussian Splats toggle's note, `cloudsReason` after
 * `GLOW_ONLY`: the toggle stays operable, since it still shows or hides the plain glow.
 * @param {GateState | null | undefined} s
 * @returns {{ clouds: string, splats: string }}
 */
export function cloudGate(s) {
  const why = cloudsReason(s);
  const off = s && !s.splats ? SPLATS_OFF : '';
  return { clouds: why || off, splats: why ? `${GLOW_ONLY} ${why}` : '' };
}
