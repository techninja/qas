/**
 * Renderer_Readout (canvas-first-ui task 31.1, Req 41.1; design §34): the Developer_Drawer
 * block `#rendererReadout` (src/index.html) that says whether WebGPU is available, lost, or
 * absent and why, the renderer kind drawn, and the atom count against the Canvas cloud limit,
 * worded by `readoutFace` (#sim/splat/splatStatus.js) from the orbital layer's `state()`.
 *
 * It refreshes at most once per render frame (one requestAnimationFrame tick reads the state
 * and writes only the text that changed), and only while its section is open: the `<details>`
 * around it and the Developer_Drawer around that (`sectionOpen`, the Audio_Mixer meters'
 * rule). A MutationObserver on their `open` attributes starts and stops the loop, so a closed
 * readout schedules no frame and reads no state.
 * @module pages/sandbox/sandboxRendererReadout
 */
import { readoutFace } from '#sim/splat/splatStatus.js';
import { pageOrbitals } from '#pages/sandbox/sandboxOrbitals.js';
import { sectionOpen } from '#molecules/audio-mixer/audioMixerMeters.js';

/** Id of the readout block in the Developer_Drawer. */
export const READOUT_ID = 'rendererReadout';

/** @typedef {ReturnType<typeof readoutFace>} ReadoutFace */
/** @typedef {import('#sim/splat/splatStatus.js').OrbitalState} OrbitalState */

/** The page's orbital layer state, or null before it is mounted. */
const pageState = () => pageOrbitals()?.state() ?? null;

/**
 * Write a face into the readout: each `[data-rr]` field's text, the hint's `hidden`, and the
 * tones (`data-tone` on the block, `data-status` on the WebGPU field). Writes only what changed.
 * @param {HTMLElement} el @param {ReadoutFace} face
 */
export function paintReadout(el, face) {
  const f = /** @type {Record<string, string>} */ (/** @type {unknown} */ (face));
  for (const node of el.querySelectorAll('[data-rr]')) {
    const field = /** @type {HTMLElement} */ (node);
    const text = f[field.dataset.rr ?? ''] ?? '';
    if (field.textContent !== text) field.textContent = text;
    if (field.dataset.rr === 'hint') field.hidden = !text;
    if (field.dataset.rr === 'gpu' && field.dataset.status !== face.status)
      field.dataset.status = face.status;
  }
  if (el.dataset.tone !== face.tone) el.dataset.tone = face.tone;
}

/**
 * Run the readout while its section is open; returns the disconnect.
 * @param {HTMLElement} el  the `#rendererReadout` block
 * @param {() => OrbitalState | null} [read]  the state (default the page's orbital layer)
 */
export function watchReadout(el, read = pageState) {
  let raf = 0;
  let live = true;
  const tick = () => {
    raf = live ? requestAnimationFrame(tick) : 0;
    if (live) paintReadout(el, readoutFace(read()));
  };
  const sync = () => {
    const open = live && sectionOpen(el);
    if (open && !raf) raf = requestAnimationFrame(tick);
    if (!open && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const watch = new MutationObserver(sync);
  for (const box of [el.closest('details'), el.closest('developer-drawer')])
    if (box) watch.observe(box, { attributes: true, attributeFilter: ['open'] });
  sync();
  return () => {
    live = false;
    watch.disconnect();
    sync();
  };
}

/** Bind the page's readout (sandboxEvents.js); returns the disconnect, or null without it. */
export function bindRendererReadout() {
  const el = document.getElementById(READOUT_ID);
  return el ? watchReadout(el) : null;
}
