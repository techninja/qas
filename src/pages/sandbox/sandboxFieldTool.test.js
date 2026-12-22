/**
 * Device-default Tool (canvas-first-ui task 19.5): `deviceDefaultTool` over a
 * fake `matchMedia` (fine → Slingshot, coarse → Force_Hand, unavailable →
 * Slingshot with a warning), the long-press rule of `pointerProfile`, and a
 * persisted `ui.tool` overriding the device default on boot.
 * **Validates: Requirements 4.4, 28.1, 28.2, 28.5, 28.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOL_IDS, createTrapTool } from '#sim/trapTool.js';
import {
  FINE_POINTER_QUERY,
  deviceDefaultTool,
  pageMatchMedia,
  pointerProfile,
} from '#pages/sandbox/sandboxFieldTool.js';

/** A fake matchMedia whose `(pointer: fine)` answer is `fine`; it records each query. */
function fakeMatchMedia(fine) {
  const queries = [];
  const fn = (q) => (
    queries.push(q),
    { matches: q === FINE_POINTER_QUERY ? fine : !fine, media: q }
  );
  return Object.assign(fn, { queries });
}

/** Run `fn` collecting console.warn calls; returns [result, warnings]. */
function withWarnings(fn) {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...a) => warnings.push(a);
  try {
    return [fn(), warnings];
  } finally {
    console.warn = warn;
  }
}

/** In-memory Web Storage holding `ui.tool` = `tool` (or nothing). */
const storageWith = (tool) => {
  const map = new Map(tool === undefined ? [] : [['ui.tool', JSON.stringify(tool)]]);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};

test('a fine Primary_Pointer defaults to the Slingshot, a coarse one to the Force_Hand (28.1, 28.2)', () => {
  const fine = fakeMatchMedia(true);
  assert.equal(deviceDefaultTool(fine), 'slingshot');
  assert.deepEqual(fine.queries, ['(pointer: fine)']);
  assert.equal(deviceDefaultTool(fakeMatchMedia(false)), 'hand');
  assert.deepEqual(pointerProfile(fakeMatchMedia(true)), {
    fine: true,
    tool: 'slingshot',
    longPressAim: false,
  });
  assert.deepEqual(pointerProfile(fakeMatchMedia(false)), {
    fine: false,
    tool: 'hand',
    longPressAim: true,
  });
});

test('without a usable matchMedia the pointer counts as fine, with a warning', () => {
  const broken = [
    undefined,
    null,
    () => {
      throw new Error('no media');
    },
    () => ({}),
    () => null,
  ];
  for (const mm of broken) {
    const [tool, warnings] = withWarnings(() => deviceDefaultTool(/** @type {any} */ (mm)));
    assert.deepEqual([tool, warnings.length], ['slingshot', 1], String(mm));
  }
  const had = Object.hasOwn(globalThis, 'matchMedia');
  assert.equal(had ? typeof pageMatchMedia() : pageMatchMedia(), had ? 'function' : undefined);
});

test('a persisted ui.tool overrides the device default; with none the default is used (4.4, 28.6)', () => {
  for (const fine of [true, false]) {
    const fallback = deviceDefaultTool(fakeMatchMedia(fine));
    assert.equal(createTrapTool({ storage: storageWith(undefined), fallback }).tool().id, fallback);
    for (const id of TOOL_IDS) {
      const tool = createTrapTool({ storage: storageWith(id), fallback }).tool().id;
      assert.equal(tool, id, `${id} persisted on a ${fine ? 'fine' : 'coarse'} pointer`);
    }
    const [tool] = withWarnings(
      () => createTrapTool({ storage: storageWith('bogus'), fallback }).tool().id,
    );
    assert.equal(tool, fallback, 'an unknown stored Tool falls back to the device default');
  }
});
