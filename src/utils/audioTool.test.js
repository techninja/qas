/**
 * The Tool_Channel voices (task 32.2; design §35) over the fake AudioContext:
 * each call plays exactly one sound, into the `tool` channel gain only, and
 * none while the engine is off; the hum is one held voice; the place and
 * erase blips sound the element's Element_Note (the erase gliding down); a
 * muted or zero Tool_Channel's gain is 0; and nothing posts a Command. The
 * tones and the tether hum: `audioToolTones.test.js`.
 *
 * **Validates: Requirements 42.9, 42.11, 42.12, 42.13**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { createAudioEngine } from './audioEngine.js';
import { CHANNEL_NAMES, MIX_DEFAULTS } from './audioChannels.js';
import { elementNote } from './audioElement.js';
import { isInScale } from './audioScale.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { createToolAudio } from './audioTool.js';
import { blipTone } from './audioToolTones.js';

/** An engine on the fake context and its tool voices (enabled unless `off`). */
function rig({ off = false, consonance = () => null } = {}) {
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx), softStart: 0 });
  if (!off) engine.enable();
  const tool = createToolAudio(engine, { consonance });
  return { ctx, engine, tool, oscs: () => nodesOf(ctx, 'oscillator') };
}
/** Whether `node` reaches `dest`. @param {any} node @param {any} dest @returns {boolean} */
const feeds = (node, dest) => node === dest || (node.outputs ?? []).some((o) => feeds(o, dest));
/** Each one-shot hook and its arguments. */
const HOOKS = /** @type {const} */ ([
  ['grabTick', []],
  ['releaseTick', []],
  ['launchSwoop', [300]],
  ['placeBlip', ['O']],
  ['eraseBlip', ['H', 2.014]],
]);

test('each hook plays exactly one sound, on the tool channel only; none while off', () => {
  const off = rig({ off: true });
  for (const [k, a] of HOOKS) assert.equal(off.tool[k](...a), null, `${k} while off`);
  assert.deepEqual([off.tool.tetherHum(0.5), off.oscs().length], [null, 0]);
  const { engine, tool, oscs } = rig();
  const { channel } = engine.bus;
  for (const [k, a] of HOOKS) {
    const n = oscs().length;
    assert.ok(tool[k](...a), k);
    const made = oscs().slice(n);
    assert.equal(made.length, 1, `${k}: one sound`);
    assert.ok(feeds(made[0], channel.tool), `${k} on the tool channel`);
    const others = CHANNEL_NAMES.filter((c) => c !== 'tool' && feeds(made[0], channel[c]));
    assert.deepEqual(others, [], `${k} on no other channel`);
    assert.ok(made[0].stops[0] - made[0].started < 0.31, `${k} is short`);
  }
  const n = oscs().length;
  for (const f of [0.1, 0.4, 0.9]) tool.tetherHum(f);
  assert.equal(oscs().length, n + 1, 'the hum is one held voice');
  assert.ok(feeds(oscs()[n], channel.tool));
  assert.equal(engine.pool.count('events'), 0, 'outside the Voice_Budget: no bond note displaced');
});

test('the place and erase blips sound the Element_Note; the erase glides down', () => {
  const { tool, oscs } = rig({ consonance: () => ({ scale: 'dorian', key: 'D' }) });
  const start = (/** @type {any} */ o) => o.frequency.calls.find((c) => c[0] === 'set')[1];
  tool.placeBlip('O');
  tool.eraseBlip('H', 2.014);
  const [place, erase] = oscs();
  assert.equal(start(place), elementNote('O', undefined, 'dorian', 'D'));
  assert.equal(start(erase), elementNote('H', 2.014, 'dorian', 'D'), 'the isotope’s note (D)');
  assert.ok(start(erase) < elementNote('H', undefined, 'dorian', 'D'), 'D sounds under H');
  const glideTo = (/** @type {any} */ o) => o.frequency.calls.find((c) => c[0] === 'exp')?.[1];
  assert.equal(glideTo(place), undefined, 'a place blip holds its note');
  assert.ok(glideTo(erase) < start(erase) && isInScale(glideTo(erase), 'dorian', 'D'), 'downward');
  assert.equal(blipTone('O', undefined, false).freq, elementNote('O'), 'E4 in pentatonic C');
  assert.equal(tool.placeBlip('Xx'), null, 'an unknown element: no sound');
  assert.equal(oscs().length, 2);
});

test('a muted or zero Tool_Channel is silent: its gain target is 0, and the voices feed only it', () => {
  const { engine, tool } = rig();
  const gain = () => lastTarget(engine.bus.channel.tool.gain);
  assert.equal(gain(), MIX_DEFAULTS.tool);
  engine.setMute(true, 'tool');
  assert.equal(gain(), 0, 'muted');
  assert.equal(
    lastTarget(engine.bus.channel.formed.gain),
    MIX_DEFAULTS.formed,
    'the bloops untouched',
  );
  engine.setMute(false, 'tool');
  engine.setLevel('tool', 0);
  assert.equal(gain(), 0, 'at zero');
  engine.setLevel('tool', 9);
  assert.equal(gain(), 1, 'up to its top');
  assert.ok(tool.grabTick(), 'the voice still plays, into the silent channel');
});

test('nothing sends a Command', () => {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  try {
    const { ctx, tool } = rig();
    for (const [k, a] of HOOKS) tool[k](...a);
    for (const f of [0.1, 0.6, null]) {
      ctx.currentTime += 0.02;
      tool.tetherHum(f);
    }
    tool.reset();
  } finally {
    bridge.client = null;
  }
  assert.deepEqual(posted, []);
});
