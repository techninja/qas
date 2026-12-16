/**
 * Sandbox control events — bath, inspector, log; the hot, cold, and pause
 * toolbar handlers; the Inspector's composition buttons and the drawer's
 * Subatomic_Layer switch (subatomic task 1.13), and the Decay_Speed_Control's
 * Snapshot hook (task 13.5, decaySpeedState.js). The Audio toggle and the
 * Audio_Arm, which this binding arms on load (task 32.1), are
 * sandboxAudio.js; the Tool_Channel's hooks, which it binds (task 32.2),
 * are sandboxAudioTool.js, the Geiger_Channel's (subatomic task 3.14)
 * sandboxAudioGeiger.js, and the Radiation_Channel's (task 13.10)
 * sandboxAudioRadiation.js.
 * @module pages/sandbox/sandboxEventsControls
 */

import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { triggerProtonTunneling } from '#sim/reactions.js';
import { renderReactionLog } from '#sim/ui.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { bindCompButtons } from '#sim/inspectorCompButtons.js';
import { bindSubatomicToggle } from '#pages/sandbox/sandboxSubatomicToggle.js';
import { bindDecaySpeed } from '#sim/decaySpeedState.js';
import { bindAudioArm } from '#pages/sandbox/sandboxAudio.js';
import { bindToolAudio } from '#pages/sandbox/sandboxAudioTool.js';
import { bindGeigerAudio } from '#pages/sandbox/sandboxAudioGeiger.js';
import { bindRadiationAudio } from '#pages/sandbox/sandboxAudioRadiation.js';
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

export function bindControlEvents() {
  bindAudioArm(); // an armed load: the first gesture on the page starts audio (Req 42.3)
  bindToolAudio(); // the Tool_Channel: grab, hum, release, launch, place, erase (Req 42.9)
  bindGeigerAudio(); // the Geiger_Channel: one tick per counted particle (subatomic Req 19.2)
  bindRadiationAudio(); // the Radiation_Channel: a voice per particle birth (subatomic Req 36.2)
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

  // The Inspector's p / n / e buttons send one `tickle` Command each and change
  // nothing on the page (subatomic task 1.13, Req 5.4); the drawer's switch turns
  // the Subatomic_Layer on for the loaded scene. The former neutron and ionise
  // buttons edited the page atom only, which the next Snapshot overwrote.
  bindCompButtons();
  bindSubatomicToggle();
  bindDecaySpeed(); // the Decay_Speed_Control's load defaults and Auto_Clock (subatomic task 13.5)

  // The species list refreshes when its Floating_Panel opens (sandboxPanels.js).
  document.getElementById('btnClearLog').addEventListener('click', () => {
    SimState.reactionLog = [];
    renderReactionLog();
  });
}
