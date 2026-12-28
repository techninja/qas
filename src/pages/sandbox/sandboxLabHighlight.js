/**
 * Highlight ring: draws a 3 px ring with a 2 px dark halo around a target
 * element, pulses at 1 Hz, and tracks the target via MutationObserver.
 * Design Component 15 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLabHighlight
 */
import { revealTarget } from '#sim/labHighlight.js';

let _ring = null;
let _observer = null;
let _key = null;
let _layout = null;

function ring() {
  if (_ring) return _ring;
  _ring = document.createElement('div');
  _ring.id = 'labHighlightRing';
  _ring.setAttribute('aria-hidden', 'true');
  _ring.style.cssText =
    'position:fixed;pointer-events:none;z-index:300;display:none;' +
    'border:3px solid var(--accent,#818cf8);border-radius:8px;' +
    'box-shadow:0 0 0 2px rgba(0,0,0,0.6);animation:lab-ring-pulse 1s ease-in-out infinite;';
  document.body.appendChild(_ring);
  return _ring;
}

/** Position the ring over `el`. */
function positionRing(el) {
  if (!el) {
    ring().style.display = 'none';
    return;
  }
  const r = el.getBoundingClientRect();
  const s = ring().style;
  s.display = 'block';
  s.left = `${r.left - 4}px`;
  s.top = `${r.top - 4}px`;
  s.width = `${r.width + 8}px`;
  s.height = `${r.height + 8}px`;
}

/** Show the highlight ring for `key`. */
export function showHighlight(key, layout) {
  _key = key;
  _layout = layout;
  const target = revealTarget(key, layout);
  positionRing(target);
  _observe(layout?.toolbar);
}

/** Remove the highlight ring. */
export function hideHighlight() {
  _key = null;
  ring().style.display = 'none';
  if (_observer) {
    _observer.disconnect();
    _observer = null;
  }
}

function _observe(toolbar) {
  if (_observer) _observer.disconnect();
  if (!toolbar) return;
  _observer = new MutationObserver(() => {
    if (_key) positionRing(revealTarget(_key, _layout));
  });
  _observer.observe(toolbar, { childList: true, subtree: true, attributes: true });
}
