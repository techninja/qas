/**
 * The Element_Palette order (canvas-first-ui task 30.1; Req 37.2; design
 * §30): `pushRecent` puts the placed element first, once, capped, and leaves
 * the list unchanged when the element already leads; `paletteOrder` lists
 * the recent elements first, deduped, then the rest of the Element_Table in
 * table order, every element exactly once; `ui.palette` round-trips the
 * recent list and falls back to none when missing, corrupt, or foreign, and
 * the palette starts on the first `paletteOrder` element. (The full
 * Property 45 run is task 30.3.)
 * **Validates: Requirements 37.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import {
  PALETTE_KEY,
  RECENT_MAX,
  loadRecent,
  paletteOrder,
  pushRecent,
  saveRecent,
} from '#sim/sceneEditMru.js';

/** In-memory Web Storage. */
function memory(init = {}) {
  const map = new Map(Object.entries(init));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}
const quiet = (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
};

test('pushRecent: the placed element first, each once, at most RECENT_MAX', () => {
  assert.deepEqual(pushRecent([], 'O'), ['O']);
  assert.deepEqual(pushRecent(['O'], 'H'), ['H', 'O']);
  assert.deepEqual(pushRecent(['H', 'O'], 'O'), ['O', 'H'], 'moved to the front, not repeated');
  const front = ['O', 'H', 'C'];
  assert.deepEqual(pushRecent(front, 'O'), front, 'already first: unchanged');
  assert.deepEqual(front, ['O', 'H', 'C'], 'the input is not changed');
  let list = [];
  for (const s of ['H', 'C', 'N', 'O', 'F', 'Na']) list = pushRecent(list, s);
  assert.equal(RECENT_MAX, 4);
  assert.deepEqual(list, ['Na', 'F', 'O', 'N'], 'the four most recent');
  assert.deepEqual(pushRecent(['C', 'C', 'H'], 'H'), ['H', 'C'], 'duplicates collapse');
});

test('paletteOrder: recent first, deduped, then the Element_Table in order', () => {
  assert.deepEqual(paletteOrder([], EL_SYMBOLS), EL_SYMBOLS, 'no recent: the table order');
  const order = paletteOrder(['O', 'C', 'O', 'Xx'], EL_SYMBOLS);
  assert.deepEqual(order.slice(0, 3), ['O', 'C', 'H'], 'recent first, then H, the first left');
  assert.deepEqual(
    order.slice(2),
    EL_SYMBOLS.filter((s) => s !== 'O' && s !== 'C'),
    'the rest in table order',
  );
  assert.deepEqual([...order].sort(), [...EL_SYMBOLS].sort(), 'every element exactly once');
  assert.equal(order.includes('Xx'), false, 'an unknown symbol is not listed');
  // Placing a sequence keeps each placed element once, the latest first.
  let recent = [];
  for (const s of ['Na', 'Cl', 'Na', 'H']) recent = pushRecent(recent, s);
  assert.deepEqual(paletteOrder(recent, EL_SYMBOLS).slice(0, 4), ['H', 'Na', 'Cl', 'C']);
});

test('ui.palette round-trips the recent list; the palette starts on the first element', () => {
  const s = memory();
  assert.deepEqual(loadRecent(EL_SYMBOLS, s), [], 'none stored');
  assert.equal(paletteOrder(loadRecent(EL_SYMBOLS, s), EL_SYMBOLS)[0], 'H', 'starts on H');
  assert.equal(saveRecent(['O', 'Na'], s), true);
  assert.deepEqual(JSON.parse(s.map.get(`ui.${PALETTE_KEY}`)), { recent: ['O', 'Na'] });
  assert.deepEqual(loadRecent(EL_SYMBOLS, s), ['O', 'Na']);
  assert.equal(paletteOrder(loadRecent(EL_SYMBOLS, s), EL_SYMBOLS)[0], 'O', 'starts on O');
});

test('a corrupt, wrong-shaped, or foreign ui.palette loads as no recent element, sanitised', () => {
  const load = (raw) => quiet(() => loadRecent(EL_SYMBOLS, memory({ 'ui.palette': raw })));
  assert.deepEqual(load('{not json'), []);
  assert.deepEqual(load('["O"]'), []);
  assert.deepEqual(load('{"recent":"O"}'), []);
  assert.deepEqual(load('{"recent":["Xx","O",3,"O","C","N","F","H"]}'), ['O', 'C', 'N', 'F']);
  assert.deepEqual(
    quiet(() => loadRecent(EL_SYMBOLS, null)),
    [],
    'no storage',
  );
});
