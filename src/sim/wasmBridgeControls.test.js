/**
 * Wasm bridge controls: each setter calls its kernel export immediately
 * with kernel units, rejections surface as errors, and single step
 * advances exactly one frame while paused.
 * **Validates: Requirements 14.1, 14.2, 14.3, 14.5, 15.5, 19.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createControls } from './wasmBridgeControls.js';

const CONFIGS = ['baseline', 'legacy-40a8639'];

/** Fake kernel exports that log every call in order. */
function fakeWasm() {
  const calls = [];
  const st = { config: 'baseline', align: false, frames: 0 };
  return {
    calls,
    st,
    wasm_set_bath: (t, m) => calls.push(['bath', t, m]),
    wasm_set_gamma: (g) => calls.push(['gamma', g]),
    wasm_set_volume_scale: (sx, sy, sz) => {
      calls.push(['volume', sx, sy, sz]);
      return [sx, sy, sz].every((f) => Number.isFinite(f) && f > 0) && sx * sy * sz <= 8;
    },
    wasm_set_config: (name) => {
      if (!CONFIGS.includes(name)) {
        // wasm-bindgen throws the JsValue string, not an Error.
        throw `unknown config '${name}'; valid configs: ${CONFIGS.join(', ')}`;
      }
      calls.push(['config', name]);
      st.config = name;
      st.align = name === 'legacy-40a8639';
    },
    wasm_get_config: () => st.config,
    wasm_set_align: (on) => {
      calls.push(['align', on]);
      st.align = on;
    },
    wasm_get_align: () => st.align,
    step_frame: () => {
      calls.push(['step']);
      st.frames++;
      return 0;
    },
  };
}

test('setBath sends K and the current Morse scale immediately', () => {
  const w = fakeWasm();
  const c = createControls(w, { morseScale: () => 0.8 });
  c.setBath('350');
  assert.deepEqual(w.calls, [['bath', 350, 0.8]]);
  assert.throws(() => c.setBath(-1), RangeError);
  assert.throws(() => c.setBath(NaN), RangeError);
  assert.equal(w.calls.length, 1);
});

test('setGamma sends fs⁻¹ unchanged (kernel unit)', () => {
  const w = fakeWasm();
  const c = createControls(w);
  assert.equal(c.setGamma(0.05), 0.05);
  assert.deepEqual(w.calls, [['gamma', 0.05]]);
  assert.throws(() => c.setGamma(Infinity), RangeError);
  assert.equal(w.calls.length, 1);
});

test('setVolumeScale passes per-axis factors and surfaces rejection', () => {
  const w = fakeWasm();
  const c = createControls(w);
  assert.equal(c.setVolumeScale(1.5, 1, 1), true);
  c.setVolumeScale(1.2);
  assert.deepEqual(w.calls, [
    ['volume', 1.5, 1, 1],
    ['volume', 1.2, 1.2, 1.2],
  ]);
  assert.throws(() => c.setVolumeScale(0), /rejected/);
  assert.throws(() => c.setVolumeScale(4, 4, 4), /cell-list capacity/);
});

test('setConfig returns the preset align; unknown names throw an Error with the valid list', () => {
  const w = fakeWasm();
  const c = createControls(w);
  assert.deepEqual(c.setConfig('legacy-40a8639'), { config: 'legacy-40a8639', align: true });
  assert.equal(c.getConfig(), 'legacy-40a8639');
  assert.throws(
    () => c.setConfig('nope'),
    (e) => e instanceof Error && /baseline, legacy-40a8639/.test(e.message),
  );
  assert.equal(c.getConfig(), 'legacy-40a8639');
});

test('setAlign toggles Plane_Alignment', () => {
  const w = fakeWasm();
  const c = createControls(w);
  assert.equal(c.setAlign(1), true);
  assert.equal(c.getAlign(), true);
  assert.equal(c.setAlign(false), false);
  assert.deepEqual(w.calls, [
    ['align', true],
    ['align', false],
  ]);
});

test('stepOnce advances exactly one frame only while paused, then refreshes', () => {
  const w = fakeWasm();
  let paused = false;
  let refreshes = 0;
  const c = createControls(w, { isPaused: () => paused, onFrame: () => refreshes++ });
  assert.equal(c.stepOnce(), false);
  assert.equal(w.st.frames, 0);
  paused = true;
  assert.equal(c.stepOnce(), true);
  assert.equal(w.st.frames, 1);
  assert.equal(refreshes, 1);
  let override = 0;
  c.stepOnce(() => override++);
  assert.deepEqual([w.st.frames, refreshes, override], [2, 1, 1]);
});

test('values set between frames reach the kernel before the next step', () => {
  const w = fakeWasm();
  const c = createControls(w, { isPaused: () => true });
  // A rAF-style loop: the next tick calls step_frame.
  const tick = () => w.step_frame();
  tick();
  c.setBath(500);
  c.setGamma(0.3);
  c.setAlign(true);
  tick();
  const order = w.calls.map((x) => x[0]);
  assert.deepEqual(order, ['step', 'bath', 'gamma', 'align', 'step']);
});

// ── Real Wasm_Build smoke test ─────────────────────────────────────────────
const PKG = new URL('../vendor/wasm-kernel/', import.meta.url);
const hasPkg = existsSync(new URL('wasm_kernel_bg.wasm', PKG));

test('real kernel: controls drive the Wasm exports', { skip: !hasPkg }, async () => {
  const w = await import(new URL('wasm_kernel.js', PKG).href);
  w.initSync({ module: readFileSync(new URL('wasm_kernel_bg.wasm', PKG)) });
  w.wasm_init();
  assert.ok(w.wasm_load_scene('knallgas'));
  const c = createControls(w, { isPaused: () => true });

  c.setBath(400);
  c.setGamma(0.1);

  assert.equal(c.setConfig('baseline').config, 'baseline');
  assert.throws(
    () => c.setConfig('nope'),
    (e) => e instanceof Error && /baseline/.test(e.message),
  );
  assert.equal(c.getConfig(), 'baseline');

  assert.equal(c.setAlign(true), true);
  assert.equal(c.setAlign(false), false);

  // get_atom_kinematics: [x, y, z, vx, vy, vz] per active atom.
  const before = Float64Array.from(w.get_atom_kinematics());
  c.setVolumeScale(1.25, 1, 1);
  const after = Float64Array.from(w.get_atom_kinematics());
  assert.ok(before.length > 0);
  for (let i = 0; i < before.length; i += 6) {
    assert.ok(Math.abs(after[i] - 1.25 * before[i]) < 1e-9 * Math.max(1, Math.abs(before[i])));
    assert.equal(after[i + 1], before[i + 1]);
  }
  assert.throws(() => c.setVolumeScale(0, 1, 1), RangeError);
  assert.throws(() => c.setVolumeScale(1e6, 1e6, 1), RangeError);
  assert.deepEqual(Array.from(w.get_atom_kinematics()), Array.from(after));

  assert.equal(c.stepOnce(), true);
  assert.notDeepEqual(Array.from(w.get_atom_kinematics()), Array.from(after));
});
