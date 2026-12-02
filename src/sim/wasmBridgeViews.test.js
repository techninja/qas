/**
 * Cached wasm memory views: reused while buffer and pointer are unchanged,
 * rebuilt after memory growth or a new State, transition count honored.
 * **Validates: Requirements 9.5, 11.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  createViews,
  OBS,
  OBS_LEN,
  MAX_TRANSITIONS,
  TRANSITION_STRIDE,
} from './wasmBridgeViews.js';

/** Fake memory + exports whose buffer and pointers the test can change. */
function fake() {
  const mem = { buffer: new ArrayBuffer(65536) };
  const ex = { obsP: 64, trP: 1024, trLen: 0 };
  const exports = {
    obs_ptr: () => ex.obsP,
    transitions_ptr: () => ex.trP,
    transitions_len: () => ex.trLen,
  };
  return { mem, ex, views: createViews(() => mem, exports) };
}

test('OBS indices and OBS_LEN match the kernel Observables (types.rs)', () => {
  const rs = readFileSync(
    new URL('../../wasm-kernel/src/physics/types.rs', import.meta.url),
    'utf8',
  );
  const num = (name) =>
    Number(new RegExp(`pub const ${name}:\\s*usize\\s*=\\s*(\\d+);`).exec(rs)?.[1]);
  assert.equal(OBS_LEN, num('OBS_LEN'));
  for (const [key, idx] of Object.entries(OBS)) assert.equal(idx, num(`OBS_${key}`), key);
  assert.equal(OBS.EXT_WORK, OBS_LEN - 1, 'External_Work is the last entry read');
});

test('same views returned while buffer and pointer are unchanged', () => {
  const { views } = fake();
  const o = views.obs();
  assert.equal(o.length, OBS_LEN);
  assert.equal(views.obs(), o);
  const t = views.transitions().view;
  assert.equal(t.length, MAX_TRANSITIONS * TRANSITION_STRIDE);
  assert.equal(views.transitions().view, t);
});

test('views rebuilt after memory growth (new ArrayBuffer)', () => {
  const { mem, views } = fake();
  const o = views.obs();
  const t = views.transitions().view;
  const grown = new ArrayBuffer(131072);
  new Float64Array(grown, 64, OBS_LEN)[OBS.T] = 300;
  mem.buffer = grown;
  const o2 = views.obs();
  assert.notEqual(o2, o);
  assert.equal(o2.buffer, grown);
  assert.equal(o2[OBS.T], 300);
  assert.notEqual(views.transitions().view, t);
});

test('views rebuilt after a pointer change (new State)', () => {
  const { ex, views } = fake();
  const o = views.obs();
  const t = views.transitions().view;
  ex.obsP = 128;
  ex.trP = 8192;
  assert.equal(views.obs().byteOffset, 128);
  assert.notEqual(views.obs(), o);
  assert.equal(views.transitions().view.byteOffset, 8192);
  assert.notEqual(views.transitions().view, t);
});

test('transitions count follows transitions_len, capped at MAX_TRANSITIONS', () => {
  const { mem, ex, views } = fake();
  const raw = new Float64Array(mem.buffer, ex.trP, 6);
  raw.set([3, 7, 0.3, 4, 9, 0.2]);
  ex.trLen = 2;
  const { view, count } = views.transitions();
  assert.equal(count, 2);
  assert.deepEqual([...view.subarray(0, count * TRANSITION_STRIDE)], [3, 7, 0.3, 4, 9, 0.2]);
  ex.trLen = MAX_TRANSITIONS + 5;
  assert.equal(views.transitions().count, MAX_TRANSITIONS);
});

const PKG = new URL('../vendor/wasm-kernel/', import.meta.url);
const hasPkg = existsSync(new URL('wasm_kernel.js', PKG));

test(
  'smoke: real wasm kernel obs and transitions',
  { skip: !hasPkg && 'no wasm package' },
  async () => {
    const mod = await import(new URL('wasm_kernel.js', PKG).href);
    const out = mod.initSync({ module: readFileSync(new URL('wasm_kernel_bg.wasm', PKG)) });
    const views = createViews(() => out.memory, mod);
    mod.wasm_init();
    assert.ok(mod.wasm_load_scene('knallgas'), 'knallgas scene loads');
    let prev = -1;
    for (let f = 0; f < 5; f++) {
      mod.step_frame();
      const o = views.obs();
      assert.ok(o[OBS.FRAME] > prev, `frame increments (${o[OBS.FRAME]})`);
      prev = o[OBS.FRAME];
      assert.ok(o[OBS.T] > 0, `T > 0 (${o[OBS.T]})`);
      assert.equal(o[OBS.EXT_WORK], 0, 'no External_Work without traps or impulses');
      const { view, count } = views.transitions();
      assert.equal(count, mod.transitions_len());
      assert.equal(count, o[OBS.NTRANS]);
      for (let k = 0; k < count; k++) {
        const bo = view[k * TRANSITION_STRIDE + 2];
        assert.ok(Number.isFinite(bo) && bo >= 0, `BO finite (${bo})`);
      }
    }
    // A new State moves the pointers; the views follow.
    const o = views.obs();
    mod.wasm_load_scene('knallgas');
    const o2 = views.obs();
    assert.equal(o2.byteOffset, mod.obs_ptr());
    if (o2.byteOffset !== o.byteOffset) assert.notEqual(o2, o);
  },
);
