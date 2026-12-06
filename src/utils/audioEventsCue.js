/**
 * The reaction cue trigger (design §12, Req 23.18): a net exothermic burst is
 * a frame whose bond events release at least BURST_HEAT net (the formed bond
 * energies minus the broken ones), or whose Snapshot potential energy spikes
 * down (by BURST_PE_DROP and well past its usual step). The cue gate
 * rate-limits the swell: at most one cue per CUE_INTERVAL, and a burst that
 * arrives while the gate is closed keeps it closed for CUE_COOLDOWN more, so
 * a sustained reaction plays one swell and re-arms only after a quiet gap
 * instead of stacking. `hold` keeps the gate closed through the Soft_Start
 * window after an enable, a scene load or a reset (design §26, Req 33.25),
 * so a fresh start plays no swell.
 * @module utils/audioEventsCue
 */

/** Net bond heat (kJ/mol) released in one frame that makes a burst (two or three strong bonds net). */
export const BURST_HEAT = 900;
/** Smallest potential-energy drop (kJ/mol) between two Snapshots that makes a burst. */
export const BURST_PE_DROP = 1500;
/**
 * A drop must also be PE_SPIKE_K times the scene's typical step (`noise`, the
 * running mean |ΔPE| the reader keeps), so a hot scene's thermal swings of
 * potential energy are not mistaken for a reaction.
 */
export const PE_SPIKE_K = 4;
/** Shortest time between two cues, s. */
export const CUE_INTERVAL = 2;
/** Quiet time after a suppressed burst before the gate re-opens, s. */
export const CUE_COOLDOWN = 0.75;

/**
 * Net heat released by a frame's bond events (kJ/mol): formed bond energies
 * minus broken ones; collisions do not count.
 * @param {readonly { kind: string, energy: number }[]} events
 */
export function netBondHeat(events) {
  let heat = 0;
  for (const e of events) {
    const de = Number.isFinite(e.energy) ? e.energy : 0;
    if (e.kind === 'formed') heat += de;
    else if (e.kind === 'broken') heat -= de;
  }
  return heat;
}

/**
 * Whether a frame is a net exothermic burst: enough net bond heat, or a
 * potential-energy spike down (at least BURST_PE_DROP and PE_SPIKE_K·noise).
 * @param {{ heat?: number, dPE?: number, noise?: number }} frame  kJ/mol: net bond heat,
 *   the potential-energy step, and the typical |step| before it
 */
export const isBurst = ({ heat = 0, dPE = 0, noise = 0 }) =>
  heat >= BURST_HEAT || -dPE >= Math.max(BURST_PE_DROP, PE_SPIKE_K * noise);

/**
 * The cue's rate limiter. Times are the audio clock, in seconds, and only
 * move forward.
 * @param {{ interval?: number, cooldown?: number }} [opts]
 */
export function createCueGate({ interval = CUE_INTERVAL, cooldown = CUE_COOLDOWN } = {}) {
  let readyAt = -Infinity;
  return {
    /**
     * A burst at `now`.
     * @param {number} now
     * @returns {boolean} true when the cue should play
     */
    burst(now) {
      if (now >= readyAt) {
        readyAt = now + interval;
        return true;
      }
      readyAt = Math.max(readyAt, now + cooldown);
      return false;
    },
    /** Re-open the gate (audio re-enabled or a new scene). */
    reset() {
      readyAt = -Infinity;
    },
    /** Keep the gate closed until at least `until` (never opening it sooner). @param {number} until */
    hold(until) {
      readyAt = Math.max(readyAt, until);
    },
  };
}
