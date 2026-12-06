/**
 * Sandbox control events — bath, inspector, log; the hot, cold,
 * pause, and audio toolbar handlers.
 * @module pages/sandbox/sandboxEventsControls
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById } from '#sim/atomManager.js';
import { addReactionLog } from '#sim/bondManager.js';
import { triggerProtonTunneling } from '#sim/reactions.js';
import { updateInspectorUI, renderReactionLog } from '#sim/ui.js';
import { updateThermalBathUI, updateMacroscopicReadouts } from '#sim/uiReadouts.js';
import { initAudioIfNeeded, stopAudio } from '#utils/audioSynth.js';
import '#molecules/audio-mixer/index.js';
import { formatTempUnits, sliderToK, kToSlider } from '#utils/thermalDomain.js';
import { wasmSetBath, wasmSetPaused } from '#sim/wasmBridge.js';
import { bindCloudMode } from '#pages/sandbox/sandboxCloudMode.js';

// Toolbar handlers (the former #legacyToolbar and header buttons), run by
// the app-toolbar's `toolbar-action` events (sandboxEventsToolbar.js).

/** Hot: raise the bath 1400 K, capped at 8000 K (was ⚡ Thermal Pulse). */
export function heatShock() {
  SimState.targetBathTemp = Math.min(8000, SimState.targetBathTemp + 1400);
  SimState.bathTemp = SimState.targetBathTemp;
  document.getElementById('sliderTemp').value = kToSlider(SimState.targetBathTemp);
  updateThermalBathUI();
  wasmSetBath(SimState.bathTemp, SimState.morseScale ?? 1.0);
  addReactionLog(`Thermal Shock: ${formatTempUnits(SimState.targetBathTemp)}`, +180, 'Thermal');
}

/** Cold: return the bath to 298 K (was ❄️ Cool Bath). */
export function coolBath() {
  SimState.targetBathTemp = 298;
  SimState.bathTemp = 298;
  document.getElementById('sliderTemp').value = kToSlider(298);
  updateThermalBathUI();
  wasmSetBath(298, SimState.morseScale ?? 1.0);
  addReactionLog('Bath reset to 298K.', -80, 'Cooling');
}

/** Pause or resume the Sim_Worker (the toolbar's pause button; the drawer's #btnPauseSim is gone). */
export function togglePause() {
  wasmSetPaused(!SimState.paused);
}

/**
 * The Toolbar Audio toggle, the master enable (Req 17.4, 23.1): off by
 * default and on every load. On runs inside the click (the user gesture) and
 * creates or resumes the AudioContext; without Web Audio audio stays off. Off
 * fades the engine to silence, then suspends the context (`stopAudio`). The
 * Developer_Drawer's Audio_Mixer (`<audio-mixer>`) sets the levels only.
 *
 * Soft_Start (Req 33.22–33.26): `SimState.audioEnabled` starts false and is
 * never stored, nor is the master mute, so every load starts off and
 * unmuted and the toggle shows its off face (`syncToolbar` mirrors the
 * flag). On fades the output in from silence over about 1.5 s, and the first
 * Snapshot after it sounds no event (`initAudioIfNeeded`).
 */
export function toggleAudio() {
  if (SimState.audioEnabled) {
    SimState.audioEnabled = false;
    void stopAudio();
  } else {
    SimState.audioEnabled = initAudioIfNeeded();
  }
}

export function bindControlEvents() {
  document.getElementById('sliderTemp').addEventListener('input', (e) => {
    SimState.targetBathTemp = sliderToK(parseInt(e.target.value, 10));
    SimState.bathTemp = SimState.targetBathTemp;
    updateThermalBathUI();
    wasmSetBath(SimState.bathTemp, SimState.morseScale ?? 1.0);
  });
  document.querySelectorAll('.temp-jump-btn').forEach((b) =>
    b.addEventListener('click', () => {
      const t = parseInt(b.dataset.tempJump, 10);
      SimState.targetBathTemp = t;
      SimState.bathTemp = t;
      document.getElementById('sliderTemp').value = kToSlider(t);
      updateThermalBathUI();
      wasmSetBath(t, SimState.morseScale ?? 1.0);
      addReactionLog(`Bath→${formatTempUnits(t)}`, 0, 'Phase');
    }),
  );
  document.getElementById('chkGaussian').addEventListener('change', (e) => {
    SimState.showGaussian = e.target.checked;
  });
  bindCloudMode(); // the Density / Orbitals switch beside it (task 21.5)
  document.getElementById('chkMonteCarlo').addEventListener('change', (e) => {
    SimState.showMonteCarlo = e.target.checked;
  });
  document.getElementById('chkDipoles').addEventListener('change', (e) => {
    SimState.showDipoles = e.target.checked;
  });
  document.getElementById('chkMolLabels').addEventListener('change', (e) => {
    SimState.showMolLabels = e.target.checked;
  });
  document.getElementById('chkSizeRings')?.addEventListener('change', (e) => {
    SimState.showSizeRings = e.target.checked; // the Size_Reference rings (task 23.2)
  });
  document.getElementById('chkLobeLabels')?.addEventListener('change', (e) => {
    SimState.showLobeLabels = e.target.checked; // the selected atom's per-lobe labels (task 23.4)
  });
  document
    .getElementById('btnProtonTransfer')
    .addEventListener('click', () => triggerProtonTunneling());

  document.getElementById('btnAddNeutron').addEventListener('click', () => {
    const a = getAtomById(SimState.selectedAtomId);
    if (!a) return;
    a.neutrons++;
    a.mass = ELEMENTS[a.symbol].Z + a.neutrons;
    updateInspectorUI();
  });
  document.getElementById('btnRemoveNeutron').addEventListener('click', () => {
    const a = getAtomById(SimState.selectedAtomId);
    if (!a || a.neutrons <= 0) return;
    a.neutrons--;
    a.mass = ELEMENTS[a.symbol].Z + a.neutrons;
    updateInspectorUI();
  });
  document.getElementById('btnIonizeMinus').addEventListener('click', () => {
    const a = getAtomById(SimState.selectedAtomId);
    if (!a || a.electrons <= 0) return;
    a.electrons--;
    a.charge = ELEMENTS[a.symbol].Z - a.electrons;
    updateInspectorUI();
    updateMacroscopicReadouts();
  });
  document.getElementById('btnIonizePlus').addEventListener('click', () => {
    const a = getAtomById(SimState.selectedAtomId);
    if (!a) return;
    a.electrons++;
    a.charge = ELEMENTS[a.symbol].Z - a.electrons;
    updateInspectorUI();
    updateMacroscopicReadouts();
  });

  // The species list refreshes when its Floating_Panel opens (sandboxPanels.js).
  document.getElementById('btnClearLog').addEventListener('click', () => {
    SimState.reactionLog = [];
    renderReactionLog();
  });
}
