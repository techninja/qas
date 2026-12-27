/**
 * A fixed summation order for the radiation review clips' renders
 * (`audioClipsRadiationRender.js`, subatomic-expansion task 13.16; Req
 * 40.6), page-side only (served at `/__diag/`).
 *
 * Chromium sums the connections into one node input (or AudioParam) in the
 * order of a pointer-keyed hash set. Where three or more sources meet, the
 * order is not the same from one render to the next, and floating-point
 * addition is not associative, so two renders of the same graph differ in
 * the last bits: by up to 2.4·10⁻⁷ (about −132 dBFS) from the transmutations
 * clip's burst of 12, enough to flip a 16-bit sample here and there.
 *
 * While `fixSummation` is on, the first connection into an input goes
 * straight in and each later one through its own unity GainNode, chained so
 * that no input sums more than two connections. Two terms add the same in
 * either order (x + y = y + x exactly), so the render no longer depends on
 * the set order. A gain of 1 is exact, and up-mixing a mono connection
 * copies it, so the sound is unchanged. A repeated connection is ignored,
 * as Web Audio ignores it, until the source's `disconnect()`.
 * @module scripts/diag/audioClipsSum
 */

/**
 * Route every `AudioNode.connect` through the two-input chains until the
 * returned function restores the prototype.
 * @returns {() => void}
 */
export function fixSummation() {
  const proto = AudioNode.prototype;
  const [connect, disconnect] = [proto.connect, proto.disconnect];
  /** @type {WeakMap<object, Map<number, { tail: AudioNode | null, from: Map<AudioNode, Set<number>> }>>} */
  const inputs = new WeakMap();
  /** @type {WeakMap<AudioNode, Set<Map<AudioNode, Set<number>>>>} the inputs each source feeds */
  const feeds = new WeakMap();
  /** @this {AudioNode} @param {AudioNode | AudioParam} dest @param {number} [output] @param {number} [input] */
  function chained(dest, output = 0, input = 0) {
    const node = dest instanceof AudioNode;
    const into = (/** @type {AudioNode} */ src, /** @type {number} */ out) =>
      node ? connect.call(src, dest, out, input) : connect.call(src, dest, out);
    if (!inputs.has(dest)) inputs.set(dest, new Map());
    const per = /** @type {Map<number, any>} */ (inputs.get(dest));
    const slot = per.get(node ? input : 0) ?? { tail: undefined, from: new Map() };
    per.set(node ? input : 0, slot);
    const outs = slot.from.get(this) ?? new Set();
    if (outs.has(output)) return node ? dest : undefined;
    slot.from.set(this, outs.add(output));
    if (!feeds.has(this)) feeds.set(this, new Set());
    feeds.get(this)?.add(slot.from);
    if (slot.tail === undefined) {
      slot.tail = null;
      into(this, output);
      return node ? dest : undefined;
    }
    const adder = this.context.createGain();
    connect.call(this, adder, output, 0);
    if (slot.tail) connect.call(adder, slot.tail, 0, 0);
    else into(adder, 0);
    slot.tail = adder;
    return node ? dest : undefined;
  }
  /** @this {AudioNode} @param {...any} args */
  function released(...args) {
    if (!args.length) for (const from of feeds.get(this) ?? []) from.delete(this);
    return disconnect.apply(this, /** @type {any} */ (args));
  }
  proto.connect = /** @type {any} */ (chained);
  proto.disconnect = /** @type {any} */ (released);
  return () => Object.assign(proto, { connect, disconnect });
}
