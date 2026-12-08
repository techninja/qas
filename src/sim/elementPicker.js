/**
 * Element picker — periodic table overlay with search.
 * The table / search grid is built in `elementPickerGrid.js`.
 * @module sim/elementPicker
 */

import { ELEMENTS } from '#data/elements.js';
import { createAtomPm } from '#sim/atomManager.js';
import SimState from '#store/SimState.js';
import { pxToPm } from '#utils/coords.js';
import { buildGrid, el } from '#sim/elementPickerGrid.js';

/** Rebuild the picker grid; clicking an element spawns it. */
const showGrid = (filter = '') => buildGrid(filter, spawnElement);

/** Spawn at explicit canvas coords (px / pxPerPm, the midplane) — used by the + Spawn button. */
export function spawnAt(symbol, x, y, charge = 0) {
  return spawnAtWorld(symbol, { x: pxToPm(x), y: pxToPm(y), z: 0 }, charge);
}

/**
 * Spawn `symbol` (its default isotope) at the world point `at` (pm) with the
 * spawn velocity, a small random in-plane jitter of up to ±0.2 pm/fs per axis,
 * and select it — the Place_Tool and Shift+click (task 30.1) and `spawnAt`.
 * @param {string} symbol @param {{ x: number, y: number, z?: number }} at @param {number} [charge]
 * @returns {import('#sim/atomManager.js').Atom | null} null for an unknown element
 */
export function spawnAtWorld(symbol, at, charge = 0) {
  const elem = ELEMENTS[symbol];
  if (!elem) return null;
  const v = () => (Math.random() - 0.5) * 0.4;
  const atom = createAtomPm(symbol, at, v(), v(), elem.defaultMass, charge);
  SimState.selectedAtomId = atom.id;
  return atom;
}

function spawnElement(symbol) {
  const canvas = document.getElementById('simCanvas');
  const cx = (canvas?.width ?? 600) * 0.5 + (Math.random() - 0.5) * 80;
  const cy = (canvas?.height ?? 400) * 0.5 + (Math.random() - 0.5) * 60;
  spawnAt(symbol, cx, cy);
  closePicker();
}

function closePicker() {
  document.getElementById('elementPickerOverlay')?.remove();
}

export function openElementPicker() {
  if (document.getElementById('elementPickerOverlay')) {
    closePicker();
    return;
  }

  const overlay = el(
    'div',
    'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm',
  );
  overlay.id = 'elementPickerOverlay';
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closePicker();
  });

  overlay.innerHTML = `
    <div class="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col gap-3 p-4">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-bold text-white">Spawn Element</h2>
        <button id="pickerClose" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm">✕</button>
      </div>
      <input id="pickerSearch" type="text" placeholder="Search by name or symbol…"
        class="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500">
      <style>
        .picker-table { display:grid; grid-template-columns: repeat(18,1fr); gap:3px; }
        .picker-cell { border-radius:6px; padding:3px 2px; font-size:10px; font-family:'JetBrains Mono',monospace;
          display:flex; flex-direction:column; align-items:center; line-height:1.2; border:1px solid transparent; transition:all 0.1s; }
        .picker-cell .sym { font-weight:700; font-size:11px; }
        .picker-cell .num { font-size:8px; opacity:0.7; }
        .picker-cell.available { background:color-mix(in srgb, var(--el-color) 18%, #1e293b);
          border-color:color-mix(in srgb, var(--el-color) 40%, transparent); color:var(--el-color); cursor:pointer; }
        .picker-cell.available:hover { background:color-mix(in srgb, var(--el-color) 35%, #1e293b); transform:scale(1.1); }
        .picker-cell.unavailable { background:#0f172a; border-color:#1e293b; color:#334155; cursor:not-allowed; }
        #pickerGrid .picker-cell { min-width:36px; }
      </style>
      <div id="pickerGrid" class="overflow-x-auto"></div>
      <p class="text-[11px] text-slate-500 text-center">Greyed elements not yet in simulation · More coming soon</p>
    </div>`;

  document.body.appendChild(overlay);
  document.getElementById('pickerClose').addEventListener('click', closePicker);
  const search = document.getElementById('pickerSearch');
  search.addEventListener('input', () => showGrid(search.value));
  search.focus();
  showGrid();
}
