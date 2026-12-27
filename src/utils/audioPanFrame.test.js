/**
 * Spatial attenuation in the Snapshot → sound frame (task 17.4) over the fake
 * AudioContext: with the renderer's last view, an in-region bond plays through
 * a StereoPannerNode at its screen-x pan with its peak scaled by its gain, an
 * out-of-region bond takes no voice, the panner is let go when the voice
 * ends, and nothing posts a Command or changes SimState or the view. A
 * context without a StereoPanner plays the voice unpanned.
 *
 * **Validates: Requirements 23.6, 23.17**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView, lastView } from '#sim/renderView.js';
import { createAudioEngine } from './audioEngine.js';
import { bondNote } from './audioNotes.js';
import { pannedStart, selectionIds } from './audioPan.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { startTone } from './audioTone.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

const CANVAS = { width: 900, height: 600 };
/** The first linear-ramp target of a gain param: the envelope peak. */
const peakOf = (/** @type {any} */ gain) => gain.calls.find((c) => c[0] === 'linear')[1];

test('a frame pans an in-region voice, drops an out-of-region one, and posts no Command', () => {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  Object.assign(SimState, { domainW: 2000, domainH: 2000, domainDepth: 2000, pxPerPm: 0.3 });
  Object.assign(SimState, { atoms: [], bonds: [], selectedAtomId: null });
  SimState.selectedMoleculeIds = new Set([1, 2]);
  SimState.view = { mode: 'ortho', locality: 0.25 }; // radius 433 pm about the box centre
  const view = buildView(CANVAS);
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx) });
  engine.enable();
  const selection = () => selectionIds(SimState);
  const audio = createSnapshotAudio(engine, { view: lastView, selection });
  const atoms = [
    { id: 1, x: 1300, y: 1000 },
    { id: 2, x: 1310, y: 1000 },
    { id: 3, x: 100, y: 100 },
    { id: 4, x: 110, y: 100 },
  ];
  audio.frame(fakeSnapshot({ frame: 1, atoms }));
  const sim = () => structuredClone({ ...SimState, view: null });
  const [simBefore, viewBefore] = [sim(), structuredClone(SimState.view)];
  ctx.currentTime = 0.02;
  const bonds = [
    [1, 2],
    [3, 4],
  ];
  const events = [
    [1, 2, 1],
    [3, 4, 1],
  ];
  let got;
  try {
    got = audio.frame(fakeSnapshot({ frame: 2, atoms, bonds, events }));
  } finally {
    bridge.client = null;
  }
  assert.deepEqual([got.read.bonds.length, got.played, got.muted], [2, 1, 1]);
  const [play] = got.plays;
  assert.deepEqual(play.event.ids, [1, 2], 'the in-region bond');
  const { spot } = play;
  assert.ok(spot.placed && spot.selected && spot.pan > 0, 'right of centre: panned right');
  assert.ok(spot.gain > 1 && spot.gain < 1.5, 'near the focus, and the Selection');
  const [panner, ...more] = nodesOf(ctx, 'panner');
  assert.equal(more.length, 0, 'one panned voice');
  assert.deepEqual(panner.pan.calls, [['set', spot.pan, 0.02]]);
  assert.equal(panner.outputs[0], engine.bus.channel.formed);
  const note = nodesOf(ctx, 'oscillator').find((o) => o.outputs[0]?.outputs[0] === panner);
  const peak = bondNote(play.event, audio.scale, audio.key).peak * spot.gain;
  assert.ok(Math.abs(peakOf(note.outputs[0].gain) - peak) < 1e-12, 'peak × gain');
  note.onended();
  assert.deepEqual([note.outputs, panner.outputs], [[], []], 'the ended voice lets the panner go');
  assert.deepEqual(posted, [], 'no Command');
  assert.deepEqual([sim(), SimState.view, lastView()], [simBefore, viewBefore, view]);
});

test('without a StereoPanner the voice plays unpanned; with one, through it', () => {
  const tone = { freq: 440, peak: 0.1, env: {} };
  const bare = /** @type {any} */ (fakeAudioContext());
  delete bare.createStereoPanner;
  const dest = bare.createGain();
  const voice = pannedStart(startTone, -0.5)(bare, dest, tone, 0);
  assert.equal(voice.amp.outputs[0], dest);
  const ctx = /** @type {any} */ (fakeAudioContext());
  const out = ctx.createGain();
  const panned = pannedStart(startTone, -7)(ctx, out, tone, 0.5);
  const [panner] = nodesOf(ctx, 'panner');
  assert.deepEqual([panned.amp.outputs[0], panner.outputs[0]], [panner, out]);
  assert.deepEqual(panner.pan.calls, [['set', -1, 0.5]], 'clamped to [−1, 1]');
});
