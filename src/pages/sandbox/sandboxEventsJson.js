/**
 * Sandbox molecule-catalog JSON view and download events.
 * @module pages/sandbox/sandboxEventsJson
 */

export function bindJsonEvents() {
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
}
