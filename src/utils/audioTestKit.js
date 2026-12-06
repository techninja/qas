/**
 * Shared harness for the Audio_Engine node tests (`audio*.test.js`): a fake
 * AudioContext that records every node it creates, every connection, and
 * every AudioParam automation call, plus `paramAt` to read a recorded
 * set/linear-ramp schedule back as a value at a time.
 * @module utils/audioTestKit
 */

/**
 * A recording AudioParam: `calls` holds `[op, value, time, …]` in call order,
 * with op one of set, linear, exp, target, cancel, hold.
 * @param {number} value
 */
export function fakeParam(value) {
  const calls = /** @type {any[][]} */ ([]);
  const param = { value, calls };
  /** @param {string} op */
  const rec =
    (op) =>
    (/** @type {any[]} */ ...args) => (calls.push([op, ...args]), param);
  return Object.assign(param, {
    setValueAtTime: rec('set'),
    linearRampToValueAtTime: rec('linear'),
    exponentialRampToValueAtTime: rec('exp'),
    setTargetAtTime: rec('target'),
    cancelScheduledValues: (/** @type {number} */ t) => (
      calls.push(['cancel', undefined, t]),
      param
    ),
    cancelAndHoldAtTime: (/** @type {number} */ t) => (calls.push(['hold', undefined, t]), param),
  });
}

/**
 * Value of a recorded param at time `t`, reading its set and linear-ramp
 * calls as a piecewise-linear curve (enough for the envelopes).
 * @param {{ value: number, calls: any[][] }} param
 * @param {number} t
 */
export function paramAt(param, t) {
  let v = param.value;
  let t0 = -Infinity;
  for (const [op, val, time] of param.calls) {
    if (op !== 'set' && op !== 'linear') continue;
    if (time > t)
      return op === 'set' || t0 === -Infinity ? v : v + ((val - v) * (t - t0)) / (time - t0);
    v = val;
    t0 = time;
  }
  return v;
}

/** The last `setTargetAtTime` target of a param, or undefined. @param {{ calls: any[][] }} p */
export const lastTarget = (p) => p.calls.filter((c) => c[0] === 'target').at(-1)?.[1];

/**
 * A fake BaseAudioContext. `nodes` lists every created node in order; each
 * node's `outputs` lists what it connects to. Set `currentTime` to advance.
 * @param {{ state?: string, currentTime?: number }} [opts]
 */
export function fakeAudioContext({ state = 'running', currentTime = 0 } = {}) {
  const nodes = /** @type {any[]} */ ([]);
  /** @param {string} kind @param {object} extra */
  const node = (kind, extra) => {
    const n = {
      kind,
      outputs: /** @type {any[]} */ ([]),
      /** @param {any} dest */
      connect(dest) {
        n.outputs.push(dest);
        return dest;
      },
      disconnect() {
        n.outputs = [];
      },
      ...extra,
    };
    nodes.push(n);
    return n;
  };
  /** A scheduled source: records its start and every stop time. @param {string} kind @param {object} extra */
  const source = (kind, extra) => {
    const src = node(kind, { started: /** @type {number | null} */ (null), stops: [], ...extra });
    return Object.assign(src, {
      start: (/** @type {number} */ t) => void (src.started = t),
      stop: (/** @type {number} */ t) => void src.stops.push(t),
    });
  };
  const ctx = {
    state,
    currentTime,
    sampleRate: 8000,
    nodes,
    resumes: 0,
    suspends: 0,
    destination: { kind: 'destination' },
    resume() {
      ctx.resumes++;
      ctx.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      ctx.suspends++;
      ctx.state = 'suspended';
      return Promise.resolve();
    },
    createGain: () => node('gain', { gain: fakeParam(1) }),
    createDynamicsCompressor: () =>
      node('compressor', {
        threshold: fakeParam(-24),
        knee: fakeParam(30),
        ratio: fakeParam(12),
        attack: fakeParam(0.003),
        release: fakeParam(0.25),
      }),
    createWaveShaper: () => node('waveshaper', { curve: null, oversample: 'none' }),
    createStereoPanner: () => node('panner', { pan: fakeParam(0) }),
    /** An analyser whose time-domain read fills the block with its `level` (set it to fake a signal). */
    createAnalyser: () => {
      const a = node('analyser', { fftSize: 2048, level: 0, reads: 0 });
      return Object.assign(a, {
        getFloatTimeDomainData: (/** @type {Float32Array} */ buf) =>
          void (a.reads++, buf.fill(a.level)),
      });
    },
    createOscillator: () => source('oscillator', { type: 'sine', frequency: fakeParam(440) }),
    createBufferSource: () => source('buffersource', { buffer: null, loop: false }),
    createBiquadFilter: () =>
      node('biquad', { type: 'lowpass', frequency: fakeParam(350), Q: fakeParam(1) }),
    /** @param {number} channels @param {number} length @param {number} sampleRate */
    createBuffer: (channels, length, sampleRate) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { length, sampleRate, numberOfChannels: channels, getChannelData: (c) => data[c] };
    },
  };
  return ctx;
}

/** Nodes of one kind. @param {{ nodes: any[] }} ctx @param {string} kind */
export const nodesOf = (ctx, kind) => ctx.nodes.filter((n) => n.kind === kind);
