/**
 * `fullscreenApi` over fake documents (task 19.9): the standard Fullscreen
 * API, only the WebKit-prefixed form (iPadOS Safari), and neither (iPhone
 * Safari), plus refused and throwing requests.
 *
 * **Validates: Requirements 25.1, 25.2, 25.3, 25.4, 25.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullscreenApi } from './fullscreenApi.js';

/** An element that records fullscreen requests under `name`. @param {string} name */
function fakeElement(name, result = () => undefined) {
  const calls = /** @type {string[]} */ ([]);
  return { calls, [name]: () => (calls.push(name), result()) };
}

/** A document with the standard API: request and exit set `fullscreenElement`. */
function standardDoc() {
  const doc = /** @type {any} */ ({ fullscreenEnabled: true, fullscreenElement: null });
  const el = fakeElement('requestFullscreen', () => {
    doc.fullscreenElement = el;
    return Promise.resolve();
  });
  doc.exitFullscreen = () => ((doc.fullscreenElement = null), Promise.resolve());
  return { doc, el };
}

/** A document with only the WebKit-prefixed API; its calls return nothing. */
function webkitDoc() {
  const doc = /** @type {any} */ ({ webkitFullscreenEnabled: true, webkitFullscreenElement: null });
  const el = fakeElement('webkitRequestFullscreen', () => void (doc.webkitFullscreenElement = el));
  doc.webkitExitFullscreen = () => void (doc.webkitFullscreenElement = null);
  return { doc, el };
}

test('the standard API: supported, its events, and request and exit move fullscreenElement', async () => {
  const { doc, el } = standardDoc();
  const api = fullscreenApi(doc);
  assert.deepEqual([api.supported, api.prefixed, api.isActive()], [true, false, false]);
  assert.deepEqual([[...api.changeEvents], [...api.errorEvents]], [['fullscreenchange'], []]);
  assert.equal(await api.request(/** @type {any} */ (el)), undefined);
  assert.deepEqual([el.calls, api.isActive()], [['requestFullscreen'], true]);
  await api.exit();
  assert.equal(api.isActive(), false);
});

test('only the WebKit-prefixed API (iPadOS Safari): the prefixed names, as promises', async () => {
  const { doc, el } = webkitDoc();
  const api = fullscreenApi(doc);
  assert.deepEqual([api.supported, api.prefixed, api.isActive()], [true, true, false]);
  assert.deepEqual(
    [[...api.changeEvents], [...api.errorEvents]],
    [['webkitfullscreenchange'], ['webkitfullscreenerror']],
  );
  const req = api.request(/** @type {any} */ (el));
  assert.ok(req instanceof Promise, 'a prefixed call that returns nothing still gives a promise');
  await req;
  assert.deepEqual([el.calls, api.isActive()], [['webkitRequestFullscreen'], true]);
  await api.exit();
  assert.equal(api.isActive(), false);
});

test('the standard API wins when both are present (Safari 16.4+)', () => {
  const { doc } = standardDoc();
  Object.assign(doc, { webkitFullscreenEnabled: true, webkitFullscreenElement: {} });
  const api = fullscreenApi(doc);
  assert.deepEqual(
    [api.prefixed, api.isActive(), [...api.changeEvents]],
    [false, false, ['fullscreenchange']],
  );
});

test('neither API (iPhone Safari, a frame without allow=fullscreen): unsupported, requests reject', async () => {
  for (const doc of [{}, { fullscreenEnabled: false, webkitFullscreenEnabled: false }, null]) {
    const api = fullscreenApi(doc);
    assert.deepEqual([api.supported, api.prefixed, api.isActive()], [false, false, false]);
    assert.deepEqual([[...api.changeEvents], [...api.errorEvents]], [[], []]);
    await assert.rejects(
      api.request(/** @type {any} */ ({ requestFullscreen: () => {} })),
      /not supported/,
    );
    await assert.rejects(api.exit(), /not supported/);
  }
});

test('a refused, throwing, or missing request rejects and leaves fullscreen inactive', async () => {
  const { doc } = standardDoc();
  const api = fullscreenApi(doc);
  const refused = fakeElement('requestFullscreen', () =>
    Promise.reject(new TypeError('Permissions check failed')),
  );
  await assert.rejects(api.request(/** @type {any} */ (refused)), /Permissions check failed/);
  await assert.rejects(api.request(/** @type {any} */ ({})), /requestFullscreen is not available/);
  assert.equal(api.isActive(), false);
  const wk = fullscreenApi(webkitDoc().doc);
  const throws = fakeElement('webkitRequestFullscreen', () => {
    throw new Error('not allowed');
  });
  await assert.rejects(wk.request(/** @type {any} */ (throws)), /not allowed/);
  assert.equal(wk.isActive(), false);
});
