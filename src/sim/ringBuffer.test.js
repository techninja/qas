/**
 * Plot ring buffer: reading in order yields the last min(capacity, n) values
 * pushed since the last clear().
 * **Validates: Requirements 14.7**
 */
// Feature: physics-platform-buildout, Property 24: Plot ring buffer keeps the last 300 frames
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createRingBuffer } from './ringBuffer.js';

/** Any float64, including NaN, ±Infinity and −0 (Float64Array keeps all of them). */
const value = fc.double();
/** A push, or (rarely, so runs since the last clear often exceed 300) a clear. */
const op = fc.oneof(
  { weight: 400, arbitrary: value.map((x) => ({ push: x })) },
  { weight: 1, arbitrary: fc.constant({ clear: true }) },
);
/** 0–1000 ops, length drawn uniformly (fast-check's default size would keep arrays short). */
const ops = fc
  .integer({ min: 0, max: 1000 })
  .chain((n) => fc.array(op, { minLength: n, maxLength: n }));

/**
 * Replay ops on a buffer and on an array model, then check every read path.
 * @param {ReturnType<typeof createRingBuffer>} rb
 * @param {Array<{push?: number, clear?: boolean}>} seq
 */
function checkAgainstModel(rb, seq) {
  const cap = rb.capacity;
  let model = [];
  for (const o of seq) {
    if (o.clear) {
      rb.clear();
      model = [];
    } else {
      rb.push(o.push);
      model.push(o.push);
    }
  }
  const expected = model.slice(Math.max(0, model.length - cap));

  assert.equal(rb.length, expected.length);
  // deepStrictEqual uses Object.is: NaN === NaN, −0 !== +0.
  assert.deepStrictEqual(Array.from(rb.toArray()), expected);
  for (let i = 0; i < expected.length; i++) assert.ok(Object.is(rb.at(i), expected[i]), `at(${i})`);
  for (const i of [-1, expected.length, expected.length + 1, 0.5])
    assert.ok(Number.isNaN(rb.at(i)));

  // Reuse: a full-size out is filled in place and returned.
  const out = new Float64Array(expected.length);
  assert.equal(rb.toArray(out), out);
  assert.deepStrictEqual(Array.from(out), expected);

  // A short out gets the oldest values; untouched tail of a long out stays as-is.
  const shortLen = Math.floor(expected.length / 2);
  const short = new Float64Array(shortLen);
  assert.equal(rb.toArray(short), short);
  assert.deepStrictEqual(Array.from(short), expected.slice(0, shortLen));
  const long = new Float64Array(expected.length + 3).fill(7);
  assert.equal(rb.toArray(long), long);
  assert.deepStrictEqual(Array.from(long), [...expected, 7, 7, 7]);
}

test('Property 24: default capacity (300) keeps the last 300 pushes since clear', () => {
  fc.assert(
    fc.property(ops, (seq) => {
      const rb = createRingBuffer();
      assert.equal(rb.capacity, 300);
      checkAgainstModel(rb, seq);
    }),
    { numRuns: 200 },
  );
});

test('Property 24: any positive capacity keeps the last min(capacity, n) pushes', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 400 }), ops, (cap, seq) => {
      const rb = createRingBuffer(cap);
      assert.equal(rb.capacity, cap);
      checkAgainstModel(rb, seq);
    }),
    { numRuns: 200 },
  );
});

test('push after wrap-around and clear restarts from empty', () => {
  const rb = createRingBuffer(3);
  [1, 2, 3, 4, 5].forEach((x) => rb.push(x));
  assert.deepStrictEqual(Array.from(rb.toArray()), [3, 4, 5]);
  rb.clear();
  assert.equal(rb.length, 0);
  assert.deepStrictEqual(Array.from(rb.toArray()), []);
  rb.push(9);
  assert.deepStrictEqual(Array.from(rb.toArray()), [9]);
});

test('non-positive-integer capacity throws RangeError', () => {
  for (const c of [0, -1, 1.5, NaN, Infinity, '3', null]) {
    assert.throws(() => createRingBuffer(/** @type {any} */ (c)), RangeError);
  }
});
