/**
 * OfflineAudioContext renders of the Radiation_Channel against the birth
 * rate (subatomic-expansion task 13.12; Req 37.4; design Component 21).
 * Node has no OfflineAudioContext, so this runs in the browser suite. For
 * each particle kind, Poisson births at 20 and at 2000 per second from a
 * seeded schedule (a line, or for e± a log-uniform spread like a β
 * continuum) are delivered once per 1/60 s frame to the radiation reader on
 * an Audio_Engine at its default levels. The radiation channel gain's own
 * output is recorded, and its RMS from 1 s to 8 s (past the rate average's
 * rise, and long enough that a 20 per s source's count is within about 10 %
 * of 20 per s) goes up by at most 6 dB from 20 to 2000 per second, and by
 * more than 3 dB, so the loudness still tells how strong the source is. At
 * 2000 per second the kind is one Radiation_Texture and starts no voice.
 */
import { expect } from '@open-wc/testing';
import { createAudioEngine } from '#utils/audioEngine.js';
import { AUDIO_DEFAULTS } from '#utils/audioPrefs.js';
import { createRadiationAudio } from '#utils/audioRadiation.js';

const [RATE, FPS, SECONDS, FROM] = [24000, 60, 8, 1];
/** Kernel kind codes (`particles::Kind`). */
const KINDS = { photon: 0, electron: 1, positron: 2, alpha: 3, neutron: 4, proton: 5 };
/** Each kind's source energy (keV) for a uniform draw `u`. */
const ENERGY = {
  photon: () => 661.657,
  electron: (/** @type {number} */ u) => 20 * 100 ** u, // 20 keV to 2 MeV
  positron: (/** @type {number} */ u) => 20 * 100 ** u,
  alpha: () => 5485.56,
  neutron: () => 4000,
  proton: () => 2000,
};

/** A seeded uniform generator (mulberry32). @param {number} seed */
function uniform(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Each frame's births ([id, kind, keV, x, y, z]) of `kind`, Poisson at `rate` per s. */
function schedule(/** @type {keyof typeof KINDS} */ kind, /** @type {number} */ rate) {
  const next = uniform(17 + 31 * KINDS[kind] + rate);
  const gap = () => -Math.log(1 - next()) / rate;
  const frames = Array.from({ length: SECONDS * FPS }, () => /** @type {number[]} */ ([]));
  let id = 1;
  for (let t = gap(); t < SECONDS; t += gap())
    frames[Math.floor(t * FPS)].push(id++, KINDS[kind], ENERGY[kind](next()), 1000, 600, 0);
  return frames;
}

/** The radiation channel's RMS (dBFS) from FROM s, and the reader's counters. */
async function render(/** @type {keyof typeof KINDS} */ kind, /** @type {number} */ rate) {
  const ctx = new OfflineAudioContext(1, SECONDS * RATE, RATE);
  const prefs = { ...AUDIO_DEFAULTS, tempCoupling: false };
  const engine = createAudioEngine({ createContext: () => ctx, prefs, softStart: 0 });
  expect(engine.enable()).to.equal(true);
  engine.bus.fade.disconnect(); // record the channel's own output, not the bus's
  engine.bus.channel.radiation.connect(ctx.destination);
  const audio = createRadiationAudio(engine);
  schedule(kind, rate).forEach((b, f) =>
    audio.deliver({ births: Float64Array.from(b), nBirths: b.length / 6 }, f / FPS),
  );
  const d = (await ctx.startRendering()).getChannelData(0);
  let sum = 0;
  for (let i = FROM * RATE; i < d.length; i++) sum += d[i] * d[i];
  return { db: 10 * Math.log10(sum / (d.length - FROM * RATE)), stats: audio.stats() };
}

describe('Radiation_Channel RMS against the birth rate (OfflineAudioContext)', () => {
  for (const kind of /** @type {(keyof typeof KINDS)[]} */ (Object.keys(KINDS))) {
    it(`${kind}: from 20 to 2000 births per s the RMS rises by at most 6 dB`, async function () {
      this.timeout(30000);
      const [lo, hi] = [await render(kind, 20), await render(kind, 2000)];
      const rise = hi.db - lo.db;
      const say = `${kind}: ${lo.db.toFixed(2)} → ${hi.db.toFixed(2)} dBFS, +${rise.toFixed(2)} dB`;
      console.log(`${say}; at 2000 per s ${JSON.stringify(hi.stats)}`);
      expect(rise, say).to.be.at.most(6);
      expect(rise, say).to.be.above(3);
      expect([hi.stats.textures >= 1, hi.stats.voices, hi.stats.most <= 6]).to.deep.equal([true, 0, true]); // prettier-ignore
    });
  }
});
