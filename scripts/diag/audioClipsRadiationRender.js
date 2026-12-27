/**
 * Render one radiation review clip (subatomic-expansion task 13.16; Req 40;
 * design Component 21) in the clip page (`audioClipsPage.js`): the page side
 * is `audioClipsRadiationPage.js`, served at `/__diag/`. A synthetic record
 * (`radiationRecord`) hands over its steps; a scene record (`recordClip` of
 * superheavy-chain) hands over its Snapshot offsets (the bytes are at
 * `/__clip/<name>.bin`), its fitted view and its Radiation_Deliveries as
 * plain arrays. Returns the output channels and the counts in the shape of a
 * `renderClip` result, plus the two readers' counters (`radiation`), for
 * `summarize`.
 * @module scripts/diag/audioClipsRadiationRender
 */
import { float32FromBase64 } from './audioClipsWav.js';

/** The kernel frames per second a scene clip was recorded at (`audioClipsScenes.js` FPS). */
const FPS = 60;

/** A recorded delivery as plain arrays, to cross into the page. @param {{ i: number, d: any }} x */
const plain = ({ i, d }) => ({
  i,
  ...{ epoch: d.epoch, frame: d.frame, n: d.n },
  ...{ births: Array.from(d.births), nBirths: d.nBirths },
  ...{ decayEvents: Array.from(d.decayEvents), nDecay: d.nDecay },
  ...{ photonRays: Array.from(d.photonRays), nPhotonRays: d.nPhotonRays },
});

/**
 * Render radiation record `rec` in `page`.
 * @param {import('playwright').Page} page
 * @param {any} rec  `radiationRecord` or, for a scene, `recordClip`
 * @param {{ rate?: number, tail?: number, calm?: boolean }} [o]  `tail`: seconds
 *   rendered after the clip, so the last voices release
 */
export async function renderRadiation(page, rec, { rate = 48000, tail = 0.5, calm } = {}) {
  const scene = rec.offsets ? { offsets: rec.offsets, deliveries: rec.deliveries.map(plain) } : null; // prettier-ignore
  const seconds = (scene ? rec.frames / FPS : rec.seconds) + tail;
  const o = { name: rec.clip.name, steps: rec.steps ?? [], scene, view: rec.view ?? null };
  const args = { ...o, rate, fps: FPS, seconds, calm: !!calm };
  const r = await page.evaluate(
    async (a) => (await import('/__diag/audioClipsRadiationPage.js')).renderInPage(a),
    args,
  );
  return { ...r, softStart: false, channels: r.channels.map(float32FromBase64) };
}
