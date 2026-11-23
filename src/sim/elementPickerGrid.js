/**
 * Element picker grid: periodic table layout and search results (split from
 * elementPicker.js).
 * @module sim/elementPickerGrid
 */

import { ELEMENTS } from '#data/elements.js';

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

export function el(tag, cls, html = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/**
 * Fill #pickerGrid with the periodic table, or with search matches.
 * @param {string} filter  Search text ('' = table).
 * @param {(symbol: string) => void} onPick  Called when an available element is clicked.
 */
export function buildGrid(filter, onPick) {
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
        btn.addEventListener('click', () => onPick(e.symbol));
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
    if (avail) btn.addEventListener('click', () => onPick(sym));
    grid.appendChild(btn);
  });
  wrap.appendChild(grid);
}
