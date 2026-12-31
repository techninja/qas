/**
 * Ghost pointer for the Demo_Runner: a translucent fingertip element in the
 * canvas container, moved via CSS transform to each action's target.
 * Design Component 14 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLabGhost
 */

let _el = null;

/** Create (once) and return the ghost element. */
function ghost() {
  if (_el) return _el;
  _el = document.createElement('div');
  _el.id = 'labGhost';
  _el.setAttribute('aria-hidden', 'true');
  _el.style.cssText =
    'position:absolute;width:40px;height:40px;border-radius:50%;' +
    'background:rgba(255,255,255,0.35);pointer-events:none;display:none;' +
    'transform:translate(-50%,-50%);transition:transform 0.15s ease;z-index:200;';
  const container = document.getElementById('canvasContainer');
  if (container) container.appendChild(_el);
  return _el;
}

/**
 * Move the ghost to canvas-space coordinates (pm → screen via camera).
 * @param {number} x  screen x in px
 * @param {number} y  screen y in px
 */
export function showGhost(x, y) {
  const el = ghost();
  el.style.display = 'block';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

/** Hide the ghost pointer. */
export function hideGhost() {
  if (_el) _el.style.display = 'none';
}
