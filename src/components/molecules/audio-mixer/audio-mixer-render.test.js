/**
 * OfflineAudioContext renders of the Master_Bus with its Mixer_Channels
 * (canvas-first-ui task 26.6 and its retune; Req 33.31–33.35; design §26): a
 * bare limiter raises a quiet tone by its automatic makeup gain (makeupDb,
 * 2.28 dB), and the bus's makeup trim cancels it, so a −40 dBFS tone on a
 * channel at unity comes out OUTPUT_DB louder (the fixed output gain alone);
 * a muted channel's source does not reach the output; and each channel's
 * meter reads its own signal (post-fader, before the output gain).
 */
import { expect } from '@open-wc/testing';
import { LIMITER, OUTPUT_DB, makeupDb } from '#utils/audioBus.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { meterLevel } from '#utils/audioMeter.js';
import { AUDIO_DEFAULTS } from '#utils/audioPrefs.js';

const RATE = 48000;
/** A tone's RMS (dBFS): under the limiter threshold even after the output gain. */
const QUIET_DB = -40;
/** A QUIET_DB RMS sine's peak. */
const QUIET = 10 ** (QUIET_DB / 20) * Math.SQRT2;
const db = (/** @type {number} */ x) => 20 * Math.log10(x);
/** RMS of `d` from `t` s on. @param {Float32Array} d @param {number} t */
const rmsFrom = (d, t) => {
  let s = 0;
  for (let i = Math.round(t * RATE); i < d.length; i++) s += d[i] * d[i];
  return Math.sqrt(s / (d.length - Math.round(t * RATE)));
};
/** A 440 Hz sine of peak `amp` into `dest` from 0. @param {BaseAudioContext} ctx */
const tone = (ctx, /** @type {AudioNode} */ dest, amp = QUIET) => {
  const osc = new OscillatorNode(ctx, { frequency: 440 });
  osc.connect(new GainNode(ctx, { gain: amp })).connect(dest);
  osc.start(0);
};

/** Render 1 s through an engine at unity (the master, cue and formed at 1, uncoupled, no Soft_Start). */
async function viaBus(/** @type {(e: any, ctx: OfflineAudioContext) => void} */ plan) {
  const ctx = new OfflineAudioContext(1, RATE, RATE);
  const prefs = { ...AUDIO_DEFAULTS, master: 1, cue: 1, formed: 1, tempCoupling: false };
  const engine = createAudioEngine({ createContext: () => ctx, prefs, softStart: 0 });
  expect(engine.enable()).to.equal(true);
  plan(engine, ctx);
  return (await ctx.startRendering()).getChannelData(0);
}

describe('audio-mixer render (OfflineAudioContext)', () => {
  it('the makeup trim cancels the limiter makeup gain: a quiet tone gains the output gain alone', async () => {
    expect(QUIET_DB + OUTPUT_DB + 3).to.be.below(LIMITER.threshold, 'the tone peak, after it');
    const bare = new OfflineAudioContext(1, RATE, RATE);
    const comp = new DynamicsCompressorNode(bare, LIMITER);
    comp.connect(bare.destination);
    tone(bare, comp);
    const before = db(rmsFrom((await bare.startRendering()).getChannelData(0), 0.5)) - QUIET_DB;
    expect(before, `bare limiter gain ${before.toFixed(2)} dB`).to.be.closeTo(makeupDb(), 0.2);
    const out = await viaBus((e, ctx) => tone(ctx, e.bus.input('cue')));
    const after = db(rmsFrom(out, 0.5)) - QUIET_DB;
    expect(after, `bus gain ${after.toFixed(2)} dB`).to.be.closeTo(OUTPUT_DB, 0.2);
  });

  it('a muted channel does not reach the output, and each meter reads its own channel', async () => {
    /** @type {Record<string, number>} */
    let meters = {};
    const out = await viaBus((e, ctx) => {
      tone(ctx, e.bus.input('formed'), 0.02);
      tone(ctx, e.bus.input('cue'));
      e.setMute(true, 'formed');
      void ctx.suspend(0.5).then(() => {
        meters = Object.fromEntries(
          ['formed', 'cue', 'clicks'].map((n) => {
            const buf = new Float32Array(e.bus.meter[n].fftSize);
            e.bus.meter[n].getFloatTimeDomainData(buf);
            return [n, Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length)];
          }),
        );
        return ctx.resume();
      });
    });
    expect(db(rmsFrom(out, 0.5)), 'only the cue tone').to.be.closeTo(QUIET_DB + OUTPUT_DB, 0.2);
    expect(db(meters.cue)).to.be.closeTo(QUIET_DB, 0.5);
    expect([meters.formed, meters.clicks], 'muted, and silent').to.deep.equal([0, 0]);
    expect(meterLevel(meters.cue)).to.be.closeTo(1 + QUIET_DB / 60, 0.01);
  });
});
