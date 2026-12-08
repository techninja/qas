/**
 * The Audio_Arm's first-gesture listener (task 32.1, audioArm.js): it starts
 * on the first activation-triggering event only (a mouse pointerdown, a touch
 * or pen pointerup, a keydown other than Escape, and only while a reported
 * user activation is active), runs once and removes itself, leaves a skipped
 * event to its own handler, and never cancels or stops the gesture, so the
 * page's own handlers still get it.
 *
 * **Validates: Requirements 42.3, 42.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARM_EVENTS, activates, onFirstGesture } from './audioArm.js';

/** A real Event of `type` with the pointer or key fields set. @param {string} type @param {object} [fields] */
const ev = (type, fields = {}) =>
  Object.assign(new Event(type, { cancelable: true, bubbles: true }), fields);
const mouseDown = () => ev('pointerdown', { pointerType: 'mouse' });

test('only the activation-triggering input events start audio', () => {
  const none = { userActivation: undefined };
  const cases = [
    [ev('pointerdown', { pointerType: 'mouse' }), true],
    [ev('pointerdown', { pointerType: 'touch' }), false], // a touch activates on its pointerup
    [ev('pointerdown', { pointerType: 'pen' }), false],
    [ev('pointerup', { pointerType: 'touch' }), true],
    [ev('pointerup', { pointerType: 'pen' }), true],
    [ev('pointerup', { pointerType: 'mouse' }), false], // the mouse already activated on its down
    [ev('keydown', { key: 'a' }), true],
    [ev('keydown', { key: 'Enter' }), true],
    [ev('keydown', { key: 'Escape' }), false],
    [ev('pointermove', { pointerType: 'mouse' }), false],
  ];
  for (const [e, want] of cases)
    assert.equal(activates(e, none), want, `${e.type} ${e.pointerType ?? e.key}`);
  const nav = (/** @type {boolean} */ isActive) => ({ userActivation: { isActive } });
  assert.equal(activates(mouseDown(), nav(false)), false, 'no activation reported: wait');
  assert.equal(activates(mouseDown(), nav(true)), true);
  assert.deepEqual([...ARM_EVENTS], ['pointerdown', 'pointerup', 'keydown']);
});

test('the listener starts once on the first activating gesture and then removes itself', () => {
  const page = new EventTarget();
  const starts = /** @type {Event[]} */ ([]);
  const seen = /** @type {string[]} */ ([]);
  onFirstGesture(page, (e) => starts.push(e));
  // The page's own handler, added after the arm: it still gets every event.
  for (const t of ARM_EVENTS)
    page.addEventListener(t, (e) => seen.push(`${e.type}:${e.defaultPrevented}`));
  page.dispatchEvent(ev('keydown', { key: 'Escape' }));
  page.dispatchEvent(ev('pointerdown', { pointerType: 'touch' }));
  assert.equal(starts.length, 0, 'Escape and a touch down do not start');
  const up = ev('pointerup', { pointerType: 'touch' });
  page.dispatchEvent(up);
  assert.deepEqual(starts, [up], 'the touch pointerup starts');
  page.dispatchEvent(mouseDown());
  page.dispatchEvent(ev('keydown', { key: 'a' }));
  assert.equal(starts.length, 1, 'once: the listener removed itself');
  assert.deepEqual(
    seen,
    ['keydown:false', 'pointerdown:false', 'pointerup:false', 'pointerdown:false', 'keydown:false'],
    'every gesture reaches the page, none cancelled',
  );
});

test('a skipped event is left to its own handler; cancel removes the listener without starting', () => {
  const page = new EventTarget();
  let starts = 0;
  let skipping = true;
  onFirstGesture(
    page,
    () => starts++,
    () => skipping,
  );
  page.dispatchEvent(mouseDown());
  page.dispatchEvent(ev('keydown', { key: 'Enter' }));
  assert.equal(starts, 0, 'skipped: no start, still armed');
  skipping = false;
  page.dispatchEvent(mouseDown());
  assert.equal(starts, 1);
  const other = new EventTarget();
  let later = 0;
  const cancel = onFirstGesture(other, () => later++);
  cancel();
  other.dispatchEvent(mouseDown());
  assert.equal(later, 0, 'cancelled');
});
