/**
 * The reaction cue trigger (task 17.2): the net bond heat, the burst test on
 * heat or a potential-energy drop, and the cue gate's rate limit — never two
 * cues closer than CUE_INTERVAL, a sustained run of bursts plays once, the
 * gate re-arms after a quiet gap, and its Soft_Start hold (task 26.5).
 *
 * **Validates: Requirements 23.18, 33.25**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  BURST_HEAT,
  BURST_PE_DROP,
  CUE_COOLDOWN,
  CUE_INTERVAL,
  PE_SPIKE_K,
  createCueGate,
  isBurst,
  netBondHeat,
} from './audioEventsCue.js';

test('net bond heat is formed minus broken energy; a burst is enough heat or a PE drop', () => {
  const ev = (/** @type {string} */ kind, /** @type {number} */ energy) => ({ kind, energy });
  assert.equal(
    netBondHeat([ev('formed', 463), ev('formed', 463), ev('broken', 436), ev('collision', 50)]),
    490,
  );
  assert.equal(netBondHeat([ev('formed', NaN)]), 0);
  assert.equal(isBurst({ heat: BURST_HEAT }), true);
  assert.equal(isBurst({ heat: BURST_HEAT - 1 }), false);
  assert.equal(isBurst({ dPE: -BURST_PE_DROP }), true, 'a downward PE spike');
  assert.equal(isBurst({ dPE: BURST_PE_DROP }), false, 'an upward step is not exothermic');
  assert.equal(isBurst({}), false);
  const noise = 600; // a hot scene's usual |ΔPE|: the spike must clear PE_SPIKE_K·noise
  assert.equal(isBurst({ dPE: -(PE_SPIKE_K * noise - 1), noise }), false);
  assert.equal(isBurst({ dPE: -PE_SPIKE_K * noise, noise }), true);
});

test('a sustained run of bursts plays one cue, and the gate re-arms after a quiet gap', () => {
  const gate = createCueGate();
  const plays = [];
  for (let t = 0; t < 10; t += 1 / 60) if (gate.burst(t)) plays.push(t);
  assert.deepEqual(plays, [0], 'one swell for a ten-second fire');
  const quiet = 10 + CUE_COOLDOWN;
  assert.equal(gate.burst(quiet), true, 're-armed after the cooldown');
  assert.equal(gate.burst(quiet + CUE_INTERVAL / 2), false);
  gate.reset();
  assert.equal(gate.burst(quiet + CUE_INTERVAL / 2), true, 'reset re-opens the gate');
});

test('hold keeps the gate closed through the Soft_Start window and never opens it sooner', () => {
  const held = createCueGate();
  held.reset();
  held.hold(1.5);
  assert.equal(held.burst(1.49), false, 'closed inside the window');
  const quiet = createCueGate();
  quiet.hold(1.5);
  assert.equal(quiet.burst(1.5), true, 'open once the window ends');
  quiet.hold(1);
  assert.equal(quiet.burst(1.5 + CUE_INTERVAL / 2), false, 'a shorter hold keeps the interval');
});

test('the cue is rate-limited: any burst times give cues at least CUE_INTERVAL apart', () => {
  fc.assert(
    fc.property(fc.array(fc.double({ min: 0, max: 3, noNaN: true }), { maxLength: 60 }), (gaps) => {
      const gate = createCueGate();
      let t = 0;
      let last = -Infinity;
      let first = true;
      for (const g of gaps) {
        t += g;
        const played = gate.burst(t);
        if (first) assert.equal(played, true, 'the first burst always plays');
        first = false;
        if (played) {
          assert.ok(t - last >= CUE_INTERVAL);
          last = t;
        }
      }
    }),
  );
});
