/**
 * The live reload's decisions (liveReload.js): the origin and `?live=` give
 * the mode, an error never asks for a reload, a hello asks only when its boot
 * time differs from the first one, a reload event always asks, a CLOSED
 * stream is recreated after 1 s doubling to 15 s, and a stub EventSource that
 * never emits leaves the page alone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffMs, decide, parseBoot, reloadMode, startLiveReload } from './liveReload.js';

/** A location from a URL string. @param {string} href */
const at = (href) => new URL(href);

test('localhost reloads by itself, every other origin asks', () => {
  for (const href of [
    'http://localhost:6342/sandbox',
    'http://127.0.0.1:6342/',
    'http://[::1]:6342/',
  ])
    assert.equal(reloadMode(at(href)), 'auto', href);
  for (const href of [
    'https://qas.tn42.com/sandbox',
    'http://192.168.86.40:6342/sandbox',
    'http://my-mac.local:6342/',
  ])
    assert.equal(reloadMode(at(href)), 'ask', href);
});

test('?live=auto and ?live=off override the origin; other values do not', () => {
  assert.equal(reloadMode(at('https://qas.tn42.com/sandbox?live=auto')), 'auto');
  assert.equal(reloadMode(at('https://qas.tn42.com/sandbox?scene=x&live=off')), 'off');
  assert.equal(reloadMode(at('http://localhost:6342/sandbox?live=off')), 'off');
  assert.equal(reloadMode(at('http://localhost:6342/?live=ask')), 'auto');
  assert.equal(reloadMode(at('https://qas.tn42.com/?live=on')), 'ask');
});

test('the first hello is remembered; a different boot later is a reload request', () => {
  let s = { boot: null };
  let r = decide(s, { type: 'hello', boot: 100 });
  assert.deepEqual(r, { state: { boot: 100 }, reload: false }, 'first connect');
  s = r.state;
  r = decide(s, { type: 'hello', boot: 100 });
  assert.equal(r.reload, false, 'a reconnect to the same server');
  r = decide(s, { type: 'hello', boot: 200 });
  assert.deepEqual(r, { state: { boot: 100 }, reload: true }, 'the server restarted');
  assert.equal(decide(s, { type: 'hello', boot: null }).reload, false, 'unreadable hello');
});

test('an error never asks for a reload; a reload event always does', () => {
  for (const boot of [null, 7]) {
    assert.deepEqual(decide({ boot }, { type: 'error' }), { state: { boot }, reload: false });
    assert.equal(decide({ boot }, { type: 'reload' }).reload, true);
  }
});

test('a CLOSED stream is recreated after 1 s, doubling up to 15 s', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 20].map(backoffMs),
    [1000, 2000, 4000, 8000, 15000, 15000, 15000],
  );
  assert.equal(parseBoot('{"boot":1796876936046}'), 1796876936046);
  for (const bad of ['', 'nope', '{}', '{"boot":"x"}', undefined])
    assert.equal(parseBoot(bad), null);
});

/** A window whose EventSource records itself and its listeners. @param {string} href */
function fakeWindow(href) {
  const made = /** @type {any[]} */ ([]);
  const win = {
    location: Object.assign(at(href), { reloads: 0, reload: () => win.location.reloads++ }),
    document: null,
    EventSource: class {
      /** @param {string} url */
      constructor(url) {
        Object.assign(this, { url, readyState: 0, on: /** @type {any} */ ({}) });
        made.push(this);
      }
      /** @param {string} t @param {Function} f */
      addEventListener(t, f) {
        /** @type {any} */ (this).on[t] = f;
      }
      close() {}
    },
  };
  return { win, made };
}

test('on localhost, a drop never reloads, and a restart or a save does', () => {
  const { win, made } = fakeWindow('http://localhost:6342/sandbox');
  assert.equal(startLiveReload(win), 'auto');
  const [es] = made;
  assert.equal(es.url, '/_reload');
  es.on.hello({ data: '{"boot":1}' });
  es.on.error();
  es.on.hello({ data: '{"boot":1}' });
  assert.equal(win.location.reloads, 0, 'a dropped and resumed stream');
  es.on.hello({ data: '{"boot":2}' });
  es.on.reload({ data: '{}' });
  assert.equal(win.location.reloads, 2);
});

test('a stream that gives up (CLOSED) is recreated with backoff, and never reloads', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { win, made } = fakeWindow('http://localhost:6342/sandbox');
  startLiveReload(win);
  const giveUp = () => Object.assign(made.at(-1), { readyState: 2 }).on.error();
  giveUp();
  t.mock.timers.tick(999);
  assert.equal(made.length, 1, 'not before 1 s');
  t.mock.timers.tick(1);
  giveUp();
  t.mock.timers.tick(2000);
  assert.equal(made.length, 3, 'then after 2 s');
  made.at(-1).on.hello({ data: '{"boot":5}' });
  giveUp();
  t.mock.timers.tick(1000);
  assert.equal(made.length, 4, 'a hello resets the backoff to 1 s');
  assert.equal(win.location.reloads, 0);
});

test('?live=off opens no stream, and a stub that never emits changes nothing', () => {
  const off = fakeWindow('https://qas.tn42.com/sandbox?live=off');
  assert.equal(startLiveReload(off.win), 'off');
  assert.equal(off.made.length, 0);
  const stub = {
    location: at('https://qas.tn42.com/'),
    EventSource: class {
      addEventListener() {}
      close() {}
    },
  };
  assert.equal(startLiveReload(stub), 'ask', 'the noReload hook');
  assert.equal(startLiveReload({ location: at('http://localhost/') }), null, 'no EventSource');
});
