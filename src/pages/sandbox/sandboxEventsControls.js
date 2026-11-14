/**
 * Sandbox control events — bath, inspector, tabs, modal, log, audio.
 * @module pages/sandbox/sandboxEventsControls
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById } from '#sim/atomManager.js';
import { addReactionLog } from '#sim/bondManager.js';
import { triggerProtonTunneling } from '#sim/reactions.js';
import { updateInspectorUI, renderActiveMoleculesPanel, renderReactionLog } from '#sim/ui.js';
import { updateThermalBathUI, updateMacroscopicReadouts } from '#sim/uiReadouts.js';
import { initAudioIfNeeded } from '#utils/audioSynth.js';
import { formatTempUnits } from '#utils/thermalDomain.js';

export function bindControlEvents() {
  document.getElementById('btnHeatShock').addEventListener('click', () => {
    SimState.bathTemp = Math.min(8000, SimState.bathTemp + 1400);
    document.getElementById('sliderTemp').value = SimState.bathTemp;
    updateThermalBathUI();
    SimState.atoms.forEach((a) => {
      const s = 5.2 / Math.sqrt(Math.max(1, a.mass));
      a.vx += (Math.random() - 0.5) * s * 2;
      a.vy += (Math.random() - 0.5) * s * 2;
    });
    addReactionLog(`Thermal Shock: ${formatTempUnits(SimState.bathTemp)}`, +180, 'Thermal');
  });
  document.getElementById('btnCoolBath').addEventListener('click', () => {
    SimState.bathTemp = 298;
    document.getElementById('sliderTemp').value = 298;
    updateThermalBathUI();
    SimState.atoms.forEach((a) => {
      a.vx *= 0.25;
      a.vy *= 0.25;
    });
    addReactionLog('Bath reset to 298K.', -80, 'Cooling');
  });
  document.getElementById('sliderTemp').addEventListener('input', (e) => {
    SimState.bathTemp = parseInt(e.target.value, 10);
    updateThermalBathUI();
  });
  document.querySelectorAll('.temp-jump-btn').forEach((b) =>
    b.addEventListener('click', () => {
      const t = parseInt(b.dataset.tempJump, 10);
      SimState.bathTemp = t;
      document.getElementById('sliderTemp').value = t;
      updateThermalBathUI();
      if (t <= 5)
        SimState.atoms.forEach((a) => {
          a.vx *= 0.08;
          a.vy *= 0.08;
        });
      else if (t >= 5000)
        SimState.atoms.forEach((a) => {
          const s = 6.5 / Math.sqrt(Math.max(1, a.mass));
          a.vx += (Math.random() - 0.5) * s * 2;
          a.vy += (Math.random() - 0.5) * s * 2;
        });
      addReactionLog(`Bath→${formatTempUnits(t)}`, 0, 'Phase');
    }),
  );
  document.getElementById('chkGaussian').addEventListener('change', (e) => {
    SimState.showGaussian = e.target.checked;
  });
  document.getElementById('chkMonteCarlo').addEventListener('change', (e) => {
    SimState.showMonteCarlo = e.target.checked;
  });
  document.getElementById('chkDipoles').addEventListener('change', (e) => {
    SimState.showDipoles = e.target.checked;
  });
  document.getElementById('chkMolLabels').addEventListener('change', (e) => {
    SimState.showMolLabels = e.target.checked;
  });
  document.getElementById('btnPauseSim').addEventListener('click', (e) => {
    SimState.paused = !SimState.paused;
    e.currentTarget.textContent = SimState.paused ? '▶ Resume' : '⏸ Pause';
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

  document.querySelectorAll('.tab-btn').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((x) => {
        x.className =
          'tab-btn py-2.5 px-1.5 border-b-2 border-transparent text-slate-400 hover:text-slate-200';
      });
      b.className =
        'tab-btn py-2.5 px-1.5 border-b-2 border-cyan-400 text-cyan-300 bg-slate-900/60';
      document.querySelectorAll('.tab-pane').forEach((p) => {
        p.classList.toggle('hidden', p.id !== b.dataset.tab);
      });
      renderActiveMoleculesPanel();
    }),
  );
  document.getElementById('btnClearLog').addEventListener('click', () => {
    SimState.reactionLog = [];
    renderReactionLog();
  });
  document.getElementById('btnAudioToggle').addEventListener('click', () => {
    SimState.audioEnabled = !SimState.audioEnabled;
    if (SimState.audioEnabled) initAudioIfNeeded();
    document.getElementById('audioIcon').textContent = SimState.audioEnabled ? '🔊' : '🔇';
    document.getElementById('audioLabel').textContent = SimState.audioEnabled
      ? 'Audio On'
      : 'Audio Off';
  });
  document
    .getElementById('btnToggleRawMolJson')
    .addEventListener('click', () =>
      document.getElementById('rawMolJsonView')?.classList.toggle('hidden'),
    );
  document.getElementById('btnDownloadMolJson').addEventListener('click', () => {
    const b = new Blob([document.getElementById('rawMolJsonView').textContent], {
      type: 'application/json',
    });
    const u = URL.createObjectURL(b),
      a = document.createElement('a');
    a.href = u;
    a.download = 'molecules.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(u);
  });
  const modal = document.getElementById('archModal');
  document
    .getElementById('btnArchModal')
    .addEventListener('click', () => modal.classList.remove('hidden'));
  document
    .getElementById('btnCloseArchModal')
    .addEventListener('click', () => modal.classList.add('hidden'));
  document
    .getElementById('btnDismissArch')
    .addEventListener('click', () => modal.classList.add('hidden'));
  document.getElementById('btnExportStateJson').addEventListener('click', () => {
    const b = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            bathTempK: SimState.bathTemp,
            atoms: SimState.atoms,
            bonds: SimState.bonds,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const u = URL.createObjectURL(b),
      a = document.createElement('a');
    a.href = u;
    a.download = 'qas_state.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(u);
  });
}
