/**
 * The radiation review clips (subatomic-expansion task 13.16; Req 40;
 * design Component 21): the synthetic clips are seeded and laid out as
 * designed (each kind's energy ladder, the Bell_Pair, the Poisson rates from
 * each segment's start, every Decay_Motif onset), and one clip rendered twice
 * in headless Chromium (no dev server) gives byte-identical WAV files.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { radiationCandidates } from '#utils/audioRadiationCandidates.js';
import { HC_KEV_NM, radiationNote } from '#utils/audioRadiationMap.js';
import { delivery } from '#utils/audioTransmuteKit.js';
import { ONSET, onsetsOf } from '#utils/audioDecayMotif.js';
import { EMISSION_LINES, KIND_GAP, KIND_ORDER, LADDERS, LEAD, RAD_CLIPS, RAD_STEP, RATES, RATE_SECONDS, radiationRecord } from './audioClipsRadiation.js'; // prettier-ignore
import { openClipPage } from './audioClipsPage.js';
import { renderRadiation } from './audioClipsRadiationRender.js';
import { encodeWav, levels } from './audioClipsWav.js';

const clip = (/** @type {string} */ name) => radiationRecord({ name });
const near = (/** @type {number} */ a, /** @type {number} */ b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`); // prettier-ignore

test('the synthetic clips are seeded and laid out as designed', () => {
  const synthetic = RAD_CLIPS.filter((c) => !c.scene).map((c) => c.name);
  assert.deepEqual(synthetic, ['radiation-kinds', 'radiation-rates', 'decay-motifs', 'transmutations']); // prettier-ignore
  for (const name of synthetic) assert.deepEqual(clip(name), clip(name), `${name} builds the same twice`); // prettier-ignore
  const kinds = clip('radiation-kinds').steps;
  KIND_ORDER.forEach((kind, k) => {
    const ladder = kinds.slice(5 * k, 5 * k + 5);
    assert.deepEqual(
      ladder.map((s) => s.births[0][2]),
      LADDERS[kind],
      `${kind} ladder`,
    );
    ladder.forEach((s, j) => near(s.at, LEAD + k * (4 * RAD_STEP + KIND_GAP) + j * RAD_STEP));
  });
  const lines = kinds.slice(KIND_ORDER.length * 5, KIND_ORDER.length * 5 + EMISSION_LINES.length);
  assert.deepEqual(
    lines.map((s) => radiationNote('photon', s.births[0][2])),
    [38, 40, 52],
    'the rendered H-alpha, sodium D and Lyman-alpha line tones',
  );
  lines.forEach((s, i) => near(s.births[0][2], HC_KEV_NM / EMISSION_LINES[i].nm));
  const bell = kinds.at(-1);
  assert.deepEqual(radiationCandidates(delivery([], bell)).map((c) => c.kind), ['bell'], 'one Bell_Pair'); // prettier-ignore
  const marks = clip('radiation-rates').marks;
  assert.equal(marks.length, KIND_ORDER.length * RATES.length);
  for (const [i, m] of marks.entries()) {
    const rate = RATES[i % RATES.length];
    const count = Number(m.what.match(/\((\d+)\)/)[1]);
    const sd = Math.sqrt(rate * RATE_SECONDS);
    assert.ok(Math.abs(count - rate * RATE_SECONDS) <= Math.max(4, 5 * sd), `${m.what}`);
  }
  const rates = clip('radiation-rates').steps;
  assert.ok(
    rates.every((s, f) => s.frame === f + 1),
    'one delivery per frame',
  );
  assert.equal(rates[Math.floor(LEAD * 60)].births.length >= 1, true, 'emission 0 at the start');
  const onsets = new Set(clip('decay-motifs').steps.flatMap((s) => onsetsOf(s.decays ?? [])));
  assert.deepEqual([...onsets].sort(), Object.keys(ONSET).sort(), 'every Decay_Motif onset');
});

test(
  'one synthetic clip rendered twice gives byte-identical WAVs',
  { timeout: 120000 },
  async () => {
    const browser = await chromium.launch();
    try {
      const { page, problems } = await openClipPage(browser, new Map());
      const rec = clip('transmutations');
      const [a, b] = [await renderRadiation(page, rec), await renderRadiation(page, rec)];
      const [wa, wb] = [encodeWav(a.channels, a.rate), encodeWav(b.channels, b.rate)];
      assert.ok(wa.equals(wb), 'the same bytes');
      const L = levels(a.channels);
      assert.ok(L.peakDb > -30 && L.peakDb < 0, `peak ${L.peakDb} dBFS`);
      assert.deepEqual([a.radiation.trans.strums, a.errors, problems], [1, [], []]);
    } finally {
      await browser.close();
    }
  },
);
