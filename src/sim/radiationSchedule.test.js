/**
 * A placed source's emission times (subatomic-expansion task 3.16, the task
 * 3.14 finding; Req 17.4, 17.8): emission 0 goes at the frame the source is
 * placed, the later gaps are exponential with the kind's mean (a Poisson
 * process, so a lone source no longer ticks like a metronome), the same seed
 * gives the same schedule and another scene or source number another one,
 * and a Snapshot sends what is due, at most BURST_MAX, skipping a larger
 * backlog.
 * **Validates: Requirements 17.4, 17.8**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BURST_MAX, RATE_FRAMES, SOURCE_KINDS, sourceKind } from './radiationSources.js';
import {
  dueEmissions,
  emissionFrame,
  gapFrames,
  sceneKey,
  sourceSeed,
} from './radiationSchedule.js';

/** Source number `n` of kind `kind` in scene `scene`, placed at frame 100. */
const src = (kind = 'alpha', n = 1, scene = 'tritium_decay') => ({
  ...{ id: n, seed: sourceSeed(n, sceneKey(scene)), kind, x: 0, y: 0, z: 0, dir: null },
  ...{ f0: 100, n: 0 },
});
/** The first `k` emission frames of `s`. */
const times = (s, k) => Array.from({ length: k }, (_, n) => emissionFrame(s, n));

test('emission 0 at the placing frame, then rising times; the same seed, the same schedule', () => {
  const a = times(src(), 50);
  assert.equal(a[0], 100, 'at once');
  assert.ok(
    a.every((t, i) => i === 0 || t > a[i - 1]),
    'later and later',
  );
  assert.deepEqual(times(src(), 50), a, 'a new source of the same seed repeats it');
  assert.notDeepEqual(times(src('alpha', 1, 'decay_chain'), 50), a, 'another scene, another one');
  assert.notDeepEqual(times(src('alpha', 2), 50), a, 'the next source, another one');
  // Asked out of order, a schedule is the same.
  const s = src();
  assert.deepEqual([emissionFrame(s, 40), emissionFrame(s, 3), emissionFrame(s, 49)], [a[40], a[3], a[49]]); // prettier-ignore
  assert.equal(
    emissionFrame({ ...src(), kind: 'muon' }, 1),
    Infinity,
    'an unknown kind never emits',
  );
});

test('the gaps are exponential with the kind’s mean rate', (t) => {
  const N = 5000;
  for (const [i, k] of [sourceKind('alpha'), sourceKind('beta-')].entries()) {
    const s = src(/** @type {any} */ (k).key, i + 1);
    const gaps = Array.from({ length: N }, (_, i) => gapFrames(s, i + 1, Number(k?.rate)));
    const mean = gaps.reduce((a, g) => a + g, 0) / N;
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / (N - 1));
    const want = RATE_FRAMES / Number(k?.rate);
    // Kolmogorov–Smirnov distance to 1 − exp(−g/mean), against its 1 % critical value.
    const sorted = gaps.slice().sort((x, y) => x - y);
    let ks = 0;
    sorted.forEach((g, i) => {
      const F = 1 - Math.exp(-g / want);
      ks = Math.max(ks, Math.abs(F - i / N), Math.abs(F - (i + 1) / N));
    });
    const line = `${k?.key}: mean ${mean.toFixed(2)} frames (want ${want}), CV ${(sd / mean).toFixed(3)}, KS ${ks.toFixed(4)}`;
    t.diagnostic(line);
    assert.ok(Math.abs(mean - want) < (4 * want) / Math.sqrt(N), line);
    assert.ok(Math.abs(sd / mean - 1) < 0.05, `${line}: a metronome has CV 0, a Poisson stream 1`);
    assert.ok(ks < 1.63 / Math.sqrt(N), line);
  }
});

test('a Snapshot sends the due emissions, at most BURST_MAX, and skips a larger backlog', () => {
  for (const k of SOURCE_KINDS) {
    const s = src(k.key);
    assert.deepEqual(dueEmissions(s, 99), { emit: 0, skip: 0 }, 'before its frame');
    assert.deepEqual(dueEmissions(s, 100), { emit: 1, skip: 0 }, 'at once');
    // One Snapshot a frame for 60 s at 1×: every emission due by then, and the mean rate.
    for (let f = 100; f <= 3700; f++) s.n += dueEmissions(s, f).emit;
    let due = 0;
    while (emissionFrame(s, due) <= 3700) due++;
    assert.equal(s.n, due, k.key);
    const mean = 60 * k.rate + 1;
    assert.ok(Math.abs(s.n - mean) < 4 * Math.sqrt(mean), `${k.key}: ${s.n} in 60 s, mean ${mean}`);
  }
  // A hidden tab: 10 s of frames in one Snapshot sends BURST_MAX and skips the rest.
  const b = src('beta-');
  b.n = 1;
  let owed = 0;
  while (emissionFrame(b, 1 + owed) <= 700) owed++;
  assert.ok(owed > BURST_MAX);
  assert.deepEqual(dueEmissions(b, 700), { emit: BURST_MAX, skip: owed - BURST_MAX });
  assert.deepEqual(dueEmissions({ ...b, kind: 'bogus' }, 200), { emit: 0, skip: 0 });
});
