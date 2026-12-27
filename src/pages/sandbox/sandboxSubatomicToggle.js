/**
 * The Developer_Drawer's "Subatomic layer (this scene)" switch
 * (subatomic-expansion task 1.13): a change sends one `subatomic` Command
 * (`wasmSetSubatomic`), which the Sim_Worker applies at its next frame
 * boundary through `wasm_set_subatomic`, as the CLI Commands_File
 * `subatomic` entry does, so a run with the switch replays the same in the
 * CLI. It lasts until the next scene load, which sets the layer from the
 * scene and the preset again. The box shows the layer state of the newest
 * Snapshot (`subatomicOn`), checked on every Snapshot, so a load or a reset
 * unticks it. Nothing here calls the kernel.
 * @module pages/sandbox/sandboxSubatomicToggle
 */
import { onSnapshot } from '#sim/snapshotTick.js';
import { subatomicOn, wasmSetSubatomic } from '#sim/wasmBridgeComp.js';

/**
 * Bind the switch `box` (default `#chkSubatomic`). Returns the unbind, or
 * null when the page has no switch.
 * @param {HTMLInputElement | null} [box]
 * @returns {(() => void) | null}
 */
export function bindSubatomicToggle(
  box = /** @type {HTMLInputElement | null} */ (document.getElementById('chkSubatomic')),
) {
  if (!box) return null;
  const sync = () => {
    const on = subatomicOn();
    if (box.checked !== on) box.checked = on;
  };
  const change = () => {
    if (wasmSetSubatomic(box.checked) === null) box.checked = false; // no worker: nothing to switch
  };
  box.addEventListener('change', change);
  const off = onSnapshot(sync);
  sync();
  return () => {
    box.removeEventListener('change', change);
    off();
  };
}
