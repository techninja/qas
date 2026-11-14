/**
 * Sandbox modal and JSON export/download events.
 * @module pages/sandbox/sandboxEventsModal
 */

import SimState from '#store/SimState.js';

export function bindModalEvents() {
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
