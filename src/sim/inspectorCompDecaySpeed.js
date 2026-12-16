/**
 * The Decay_Speed_Control in the Inspector's composition section
 * (subatomic-expansion task 13.5, Req 42.1; design Component 24). The first
 * render of the section mounts it in `#inspComp`, before `#inspCompWhy`;
 * each render redraws it. When a choice or the Auto_Clock changes the
 * factor, the section renders again, with `decayClock.js` asked afresh, so
 * the stability line's "shown ≈ …" follows the new factor.
 * @module sim/inspectorCompDecaySpeed
 */
import { mountDecaySpeed } from '#sim/decaySpeedControl.js';
import { subscribe } from '#sim/decaySpeedState.js';
import { staleDecayScale } from '#sim/decayClock.js';

/** @type {import('#sim/decaySpeedControl.js').DecaySpeedMount | null} */
let mount = null;
/** @type {(() => void) | null} */
let off = null;
let factor = /** @type {number | null} */ (null);
let again = () => {};

/**
 * Mount the control once and redraw it; `rerender` renders the section
 * again after a factor change. Returns the mount, or null with no section.
 * @param {() => void} rerender
 */
export function inspectorDecaySpeed(rerender) {
  again = rerender;
  const host = document.getElementById('inspComp');
  if (!host) return null;
  if (!mount || !host.contains(mount.el)) {
    off?.();
    mount?.destroy();
    mount = mountDecaySpeed(host, { before: document.getElementById('inspCompWhy') });
    off = subscribe((v) => {
      if (v.factor === factor) return;
      factor = v.factor;
      staleDecayScale();
      again();
    });
  }
  mount.render();
  return mount;
}
