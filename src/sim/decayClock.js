/**
 * The Decay_Clock on the page (subatomic-expansion task 3.16; Req 9.4, 23.1,
 * 23.3; design Component 4): the factor s the loaded scene runs its decays
 * at, read from the Sim_Worker's `decayInfo` (task 3.11, not logged), and
 * the text that shows it next to a half-life and a count, marked
 * illustrative. At speed 1× the worker steps 60 frames of 1.5 fs a second,
 * so a half-life t½ shows as t½ / (s · 90 fs) seconds: ³H's 12.32 y at
 * s = 4.32×10²⁰ shows as 10 s. With s = 1 the half-lives are real and
 * nothing is added. `decayScale` asks the worker while the Subatomic_Layer
 * is on, when the scene changed or a second passed; the rest is pure, so
 * node tests drive it.
 * @module sim/decayClock
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { scaleText } from '#sim/inspectorCompCapture.js';
import { FRAMES_PER_S, FS_PER_FRAME } from '#pages/sandbox/sandboxFieldUnits.js';

/** Seconds of simulated time a second at 1× (60 frames of 1.5 fs). */
export const SIM_S_PER_S = FS_PER_FRAME * 1e-15 * FRAMES_PER_S;
/** Ask the worker again at most this often (ms). */
const REFRESH_MS = 1000;

/** The time a real half-life `t` (s) shows as at 1× under the factor `s`. */
export const shownSeconds = (/** @type {number} */ t, /** @type {number} */ s) =>
  t / (s * SIM_S_PER_S);

/** A shown duration, two significant digits: "0.36 s", "10 s", "69 s", "4.2 min", "3.1 h". */
export function durationText(/** @type {number} */ sec) {
  if (!(sec > 0) || !Number.isFinite(sec)) return '—';
  if (sec * FRAMES_PER_S < 1) return 'under a frame';
  const two = (/** @type {number} */ v) => String(Number(v.toPrecision(2)));
  if (sec < 120) return `${two(sec)} s`;
  if (sec < 7200) return `${two(sec / 60)} min`;
  if (sec < 172800) return `${two(sec / 3600)} h`;
  if (sec < 63e6) return `${two(sec / 86400)} d`;
  return `${scaleText(Number((sec / 31556926).toPrecision(2)))} y`;
}

/** " · shown ≈ 10 s (clock ×4.3×10²⁰)" for a half-life of `t` s, or '' at s = 1. */
export function clockSuffix(/** @type {number} */ t, /** @type {number} */ s) {
  if (!Number.isFinite(s) || s === 1 || !(t > 0)) return '';
  if (s === 0) return ' · decays stopped (clock 0)';
  return ` · shown ≈ ${durationText(shownSeconds(t, s))} (clock ×${scaleText(s)})`;
}

/** " · decay clock ×4.3×10²⁰" next to a count, or '' at s = 1 or an unknown s. */
export const clockNote = (/** @type {number | null} */ s) =>
  s === null || !Number.isFinite(s) || s === 1 ? '' : ` · decay clock ×${scaleText(s)}`;

/** Why the shown time is an Illustrative_Marker quantity, under the factor `s`. */
export function clockWhy(/** @type {number} */ s) {
  if (s === 0) return 'The decay clock is at 0, so no atom decays here; the half-life is NUBASE2020’s.'; // prettier-ignore
  const pace = s < 1 ? `${scaleText(1 / s)} times slower` : `${scaleText(s)} times faster`;
  return (
    `The decay clock runs every decay ${pace} than in nature, so a half-life of years ` +
    'shows in seconds at 1× speed: the shown times and the decay counts are illustrative; the ' +
    'half-life is NUBASE2020’s.'
  );
}

/**
 * @typedef {{ stability: string, tone: string, stabilityTitle: string,
 *   stabilityIllustrative: boolean, stabilityWhy: string, halfLifeS?: number }} Stability
 */
/**
 * The Inspector's stability fields `v` (`compositionView`) with the clock
 * next to the half-life (`v.halfLifeS`, s) under the factor `s`, marked
 * illustrative; `v` itself at s = 1, an unknown s, or a stable nuclide.
 * @template {Stability} V
 * @param {V} v @param {number | null} s
 * @returns {V}
 */
export function clockFields(v, s) {
  const add = s === null ? '' : clockSuffix(Number(v.halfLifeS), s);
  if (v.tone !== 'radioactive' || !add) return v;
  const shown = s ? ` At 1× speed it shows as about ${durationText(shownSeconds(Number(v.halfLifeS), s))}.` : ''; // prettier-ignore
  const why = clockWhy(Number(s));
  return {
    ...v,
    stability: `${v.stability}${add}`,
    stabilityTitle: `${v.stabilityTitle} Decay clock ×${scaleText(Number(s))}.${shown}`,
    stabilityIllustrative: true,
    stabilityWhy: v.stabilityWhy ? `${v.stabilityWhy} ${why}` : why,
  };
}

const NOOP = () => {};
/**
 * The last read, and the newest caller's `again` and scene (`want`), which
 * a reply re-renders even when an older render asked (task 13.5).
 * @type {{ scene: string, at: number, scale: number | null, busy: boolean, again: () => void,
 *   want: string, stale: boolean }}
 */
const cache = { scene: '', at: -Infinity, scale: null, busy: false, again: NOOP, want: '', stale: false }; // prettier-ignore

/** Ask the worker again at the next `decayScale` call: the Decay_Speed_Control changed the factor (task 13.5). */
export const staleDecayScale = () => void Object.assign(cache, { at: -Infinity, stale: true });

/**
 * The loaded scene's Decay_Clock factor from the last `decayInfo` read, or
 * null (no worker, the layer off, or no reply yet). Asks again when the
 * scene changed or a second passed; `again` runs when a reply changes it.
 * @param {() => void} [again]
 */
export function decayScale(again = NOOP) {
  const client = SimState.subatomic === true ? bridge.client : null;
  if (typeof client?.request !== 'function') return null;
  const scene = String(SimState.activeExperiment ?? '');
  cache.want = scene;
  if (again !== NOOP) cache.again = again;
  if (!cache.busy && (cache.scene !== scene || Date.now() - cache.at > REFRESH_MS)) {
    Object.assign(cache, { busy: true, stale: false });
    const was = cache.scene === scene ? cache.scale : null;
    const keep = (/** @type {number | null} */ scale) =>
      Object.assign(cache, { scene, at: Date.now(), scale });
    Promise.resolve(client.request('decayInfo'))
      .then((i) => keep(Number.isFinite(Number(i?.scale)) ? Number(i.scale) : null))
      .catch(() => keep(null))
      .finally(() => {
        cache.busy = false;
        // A render that asked while this read was in flight (another scene,
        // or a factor change) runs again, and that render asks afresh.
        const redo = cache.stale || cache.want !== scene;
        if (cache.stale) cache.at = -Infinity;
        if (cache.scale !== was || redo) cache.again();
      });
  }
  return cache.scene === scene ? cache.scale : null;
}
