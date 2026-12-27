/**
 * Sim_Worker snapshot layout and the triple buffer that carries it.
 *
 * A snapshot is one Float64Array: a fixed header, the Observables, then
 * per-atom, reported-bond, Transition_Pair and bond-event records, and from
 * layout version 2 one composition record per atom, the Radiation_Particle
 * records, the track vertices and the Photon_Rays. Layout version 3
 * (subatomic-expansion task 15.23) lengthens the header from 24 to 25
 * floats for the kernel's Bath_Target (`H.BATH_T`), so the decoder takes
 * the header length from the version. Atom ids (not kernel slots) are used
 * everywhere, so the main thread never needs the slot map.
 *
 * The triple buffer lives in one SharedArrayBuffer: an Int32 control block
 * `[seq, latest, held, cap]` and three slots of `cap` float64 each. The
 * worker writes a slot that is neither `latest` nor `held`, then publishes it
 * by storing `latest` and incrementing `seq`. The reader marks the slot it
 * reads as `held` and re-checks `latest`, so the writer never overwrites a
 * slot while it is being read. The same code runs over a plain ArrayBuffer
 * in tests and in the postMessage fallback.
 *
 * Relative imports only: this module is loaded inside the worker, where the
 * page import map does not apply.
 * Split into `simProtocolLayout.js` (offsets, strides), `simProtocolDecode.js`
 * and `simTripleBuffer.js`; this module re-exports all three.
 * @module sim/simProtocol
 */
export * from './simProtocolLayout.js';
export * from './simProtocolTracks.js';
export * from './simProtocolDecode.js';
export * from './simTripleBuffer.js';
