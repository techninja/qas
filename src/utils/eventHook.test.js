/**
 * The UI event hook (task 32.2): listeners run in the order added, a
 * failing one is logged and skipped, and an unsubscribed one hears nothing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHook } from './eventHook.js';

test('emit calls each listener in order, skips a failing one, and honours unsubscribe', () => {
  const hook = createHook('[test] a listener failed:');
  const heard = /** @type {string[]} */ ([]);
  const warned = /** @type {unknown[][]} */ ([]);
  const warn = console.warn;
  console.warn = (...a) => void warned.push(a);
  try {
    hook.on((v) => heard.push(`a${v}`));
    const off = hook.on(() => {
      throw new Error('boom');
    });
    const offC = hook.on((v) => heard.push(`c${v}`));
    hook.emit(1);
    off();
    offC();
    hook.emit(2);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(heard, ['a1', 'c1', 'a2']);
  assert.deepEqual([warned.length, warned[0][0]], [1, '[test] a listener failed:']);
});
