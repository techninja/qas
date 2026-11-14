/**
 * Element picker — periodic table overlay with search.
 * @module sim/elementPicker
 */

import { ELEMENTS } from '#data/elements.js';
import { createAtom } from '#sim/atomManager.js';
import SimState from '#store/SimState.js';

// Periodic table grid positions [symbol, row, col]
const GRID = [
  ['H', 1, 1],
  ['He', 1, 18],
  ['Li', 2, 1],
  ['Be', 2, 2],
  ['B', 2, 13],
  ['C', 2, 14],
  ['N', 2, 15],
  ['O', 2, 16],
  ['F', 2, 17],
  ['Ne', 2, 18],
  ['Na', 3, 1],
  ['Mg', 3, 2],
  ['Al', 3, 13],
  ['Si', 3, 14],
  ['P', 3, 15],
  ['S', 3, 16],
  ['Cl', 3, 17],
  ['Ar', 3, 18],
  ['K', 4, 1],
  ['Ca', 4, 2],
  ['Fe', 4, 8],
  ['Br', 4, 17],
  ['I', 5, 17],
];

const AVAILABLE = new Set(Object.keys(ELEMENTS));

function el(tag, cls, html = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Spawn at explicit canvas coords — used by toolbar and shift+click. */
export function spawnAt(symbol, x, y, charge = 0) {
  const elem = ELEMENTS[symbol];
  if (!elem) return null;
  const atom = createAtom(
    symbol,
    x,
    y,
    (Math.random() - 0.5) * 0.4,
    (Math.random() - 0.5) * 0.4,
    elem.defaultMass,
    charge,
  );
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

function buildGrid(filter = '') {
  const wrap = document.getElementById('pickerGrid');
  if (!wrap) return;
  wrap.innerHTML = '';
  const query = filter.toLowerCase();

  if (query) {
    // search mode — flat list of matches
    Object.values(ELEMENTS)
      .filter((e) => e.symbol.toLowerCase().includes(query) || e.name.toLowerCase().includes(query))
      .forEach((e) => {
        const btn = el(
          'button',
          `picker-cell available`,
          `<span class="sym">${e.symbol}</span><span class="num">${e.Z}</span>`,
        );
        btn.style.setProperty('--el-color', e.color);
        btn.title = e.name;
        btn.addEventListener('click', () => spawnElement(e.symbol));
        wrap.appendChild(btn);
      });
    return;
  }

  // grid mode
  const grid = el('div', 'picker-table');
  GRID.forEach(([sym, row, col]) => {
    const avail = AVAILABLE.has(sym);
    const e = ELEMENTS[sym];
    const btn = el(
      'button',
      `picker-cell ${avail ? 'available' : 'unavailable'}`,
      `<span class="sym">${sym}</span>${e ? `<span class="num">${e.Z}</span>` : ''}`,
    );
    btn.style.gridRow = row;
    btn.style.gridColumn = col;
    if (e) btn.style.setProperty('--el-color', e.color);
    btn.title = e?.name ?? sym;
    if (avail) btn.addEventListener('click', () => spawnElement(sym));
    grid.appendChild(btn);
  });
  wrap.appendChild(grid);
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
  search.addEventListener('input', () => buildGrid(search.value));
  search.focus();
  buildGrid();
}
