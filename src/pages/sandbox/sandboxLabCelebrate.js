/**
 * Completion_Moment: three ring waves at the centroid of the last step's
 * molecules, and the Lab_Coach's check badge scaling in, within 1.2 s.
 * Reduced_Motion: no waves, static badge.
 * Design Component 16 / guided-labs task 3.23.
 * @module pages/sandbox/sandboxLabCelebrate
 */
import { labCue } from '#utils/audioLabCue.js';

const REDUCED = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Play the Completion_Moment.
 * @param {{ x?: number, y?: number }} [centroid]  canvas-space centre in px
 * @param {string} [element]  first product element symbol for the cue note
 */
export function celebrate(centroid, element) {
  labCue(element);
  if (REDUCED()) {
    _staticBadge();
    return;
  }
  _waves(centroid);
  _animateBadge();
}

function _waves(centroid) {
  const container = document.getElementById('canvasContainer');
  if (!container) return;
  const cx = centroid?.x ?? container.offsetWidth / 2;
  const cy = centroid?.y ?? container.offsetHeight / 2;
  for (let i = 0; i < 3; i++) {
    const ring = document.createElement('div');
    ring.style.cssText =
      `position:absolute;border-radius:50%;border:2px solid rgba(129,140,248,0.7);` +
      `pointer-events:none;left:${cx}px;top:${cy}px;width:0;height:0;` +
      `transform:translate(-50%,-50%);animation:lab-wave 0.9s ease-out ${i * 0.2}s forwards;`;
    container.appendChild(ring);
    setTimeout(() => ring.remove(), 1200 + i * 200);
  }
}

function _animateBadge() {
  const coach = document.getElementById('labCoach');
  if (!coach) return;
  const badge = document.createElement('div');
  badge.textContent = '✓';
  badge.style.cssText =
    'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(0);' +
    'font-size:3rem;color:var(--accent-green,#4ade80);pointer-events:none;' +
    'animation:lab-badge-in 0.4s ease-out forwards;';
  coach.appendChild(badge);
  setTimeout(() => badge.remove(), 1200);
}

function _staticBadge() {
  const coach = document.getElementById('labCoach');
  if (!coach) return;
  const badge = document.createElement('div');
  badge.textContent = '✓';
  badge.style.cssText =
    'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);' +
    'font-size:3rem;color:var(--accent-green,#4ade80);pointer-events:none;';
  coach.appendChild(badge);
  setTimeout(() => badge.remove(), 1200);
}
