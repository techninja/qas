/**
 * uiPersist: round-trip, `ui.` namespace isolation, and the never-throw
 * fallback to defaults on absent, corrupt, or failing storage.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UI_NS, defaultStorage, uiGet, uiKey, uiSet } from '#utils/uiPersist.js';

/**
 * In-memory Web Storage (Node has no `localStorage` without a flag). A write
 * that would push the total past `quota` characters throws QuotaExceededError,
 * as browsers do (Safari private mode is the `quota: 0` case).
 * @param {{ quota?: number }} [opts]
 */
function memoryStorage({ quota = Infinity } = {}) {
  const map = new Map();
  const used = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem(k, v) {
      const prev = map.has(k) ? k.length + map.get(k).length : 0;
      if (used() - prev + k.length + String(v).length > quota)
        throw new DOMException('quota exceeded', 'QuotaExceededError');
      map.set(k, String(v));
    },
  };
}

/** A storage whose every access throws (storage disabled by the browser). */
const deniedStorage = {
  getItem() {
    throw new DOMException('denied', 'SecurityError');
  },
  setItem() {
    throw new DOMException('denied', 'SecurityError');
  },
};

/** Run `fn` collecting console.warn calls; returns [result, warnings]. */
function withWarnings(fn) {
  const orig = console.warn;
  const seen = [];
  console.warn = (...a) => seen.push(a.join(' '));
  try {
    return [fn(), seen];
  } finally {
    console.warn = orig;
  }
}

const TOOLBAR = { x: 0, y: 0, autohide: false };

test('records round-trip under the ui. namespace', () => {
  const s = memoryStorage();
  assert.equal(uiSet('toolbar', { x: 120, y: 8, autohide: true }, s), true);
  assert.equal(s.map.get('ui.toolbar'), '{"x":120,"y":8,"autohide":true}');
  assert.deepEqual(uiGet('toolbar', TOOLBAR, s), { x: 120, y: 8, autohide: true });
  uiSet('panel.inspector', { x: 4, y: 60, state: 'tall' }, s);
  assert.deepEqual(uiGet('panel.inspector', { x: 0, y: 0, state: 'bar' }, s), {
    x: 4,
    y: 60,
    state: 'tall',
  });
  uiSet('tool', 'afm', s);
  assert.equal(uiGet('tool', 'tweezer', s), 'afm');
  assert.equal(uiKey('panel.log'), `${UI_NS}panel.log`);
});

test('namespaces are isolated from each other and from non-UI keys', () => {
  const s = memoryStorage();
  s.setItem('appState', '{"count":3}');
  s.setItem('toolbar', '{"x":999,"y":999,"autohide":true}');
  uiSet('panel.inspector', { x: 1, y: 2, state: 'tall' }, s);
  const panel = { x: 0, y: 0, state: 'bar' };
  assert.deepEqual(uiGet('panel.log', panel, s), panel, 'sibling panel is untouched');
  assert.deepEqual(uiGet('toolbar', TOOLBAR, s), TOOLBAR, 'un-prefixed key is not read');
  assert.equal(s.getItem('appState'), '{"count":3}', 'non-UI record is untouched');
  assert.deepEqual([...s.map.keys()].sort(), ['appState', 'toolbar', 'ui.panel.inspector']);
});

test('absent storage falls back to defaults and never throws', () => {
  assert.equal(defaultStorage(), null, 'Node has no localStorage');
  const [got, warnedRead] = withWarnings(() => uiGet('toolbar', TOOLBAR));
  assert.deepEqual(got, TOOLBAR);
  assert.notEqual(got, TOOLBAR, 'defaults are copied, not shared');
  assert.match(warnedRead[0], /local storage unavailable/);
  const [ok, warned] = withWarnings(() => uiSet('toolbar', TOOLBAR, null));
  assert.equal(ok, false);
  assert.equal(warned.length, 1);
});

test('corrupt or wrong-shaped records fall back to defaults with a warning', () => {
  const s = memoryStorage();
  s.setItem('ui.toolbar', '{"x":12,');
  let [got, warned] = withWarnings(() => uiGet('toolbar', TOOLBAR, s));
  assert.deepEqual(got, TOOLBAR);
  assert.match(warned[0], /corrupt ui\.toolbar/);
  s.setItem('ui.toolbar', '[1,2]');
  [got, warned] = withWarnings(() => uiGet('toolbar', TOOLBAR, s));
  assert.deepEqual(got, TOOLBAR);
  assert.match(warned[0], /wrong shape/);
  // Field-level: a bad or missing field takes its default, extra keys drop.
  s.setItem('ui.toolbar', '{"x":"left","y":40,"junk":1}');
  assert.deepEqual(uiGet('toolbar', TOOLBAR, s), { x: 0, y: 40, autohide: false });
  s.setItem('ui.tool', '42');
  assert.equal(withWarnings(() => uiGet('tool', 'tweezer', s))[0], 'tweezer');
});

test('throwing reads and quota or private-mode writes never throw', () => {
  const [got, warnedRead] = withWarnings(() => uiGet('toolbar', TOOLBAR, deniedStorage));
  assert.deepEqual(got, TOOLBAR);
  assert.match(warnedRead[0], /read ui\.toolbar failed/);
  const [ok, warnedWrite] = withWarnings(() => uiSet('toolbar', TOOLBAR, deniedStorage));
  assert.equal(ok, false);
  assert.equal(warnedWrite.length, 1);
  const privateMode = memoryStorage({ quota: 0 });
  assert.equal(withWarnings(() => uiSet('toolbar', TOOLBAR, privateMode))[0], false);
  assert.equal(privateMode.map.size, 0);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(withWarnings(() => uiSet('view', cyclic, memoryStorage()))[0], false);
  assert.equal(withWarnings(() => uiSet('view', undefined, memoryStorage()))[0], false);
});
