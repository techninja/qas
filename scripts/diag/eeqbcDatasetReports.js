/** EEQBC Rust-table and cutoff reports split from eeqbc-dataset.js. */
import { PARAMS, SYMS } from './eeqbcDatasetSource.js';

export function rust({ el, pairs, en }) {
  const lines = [];
  for (const p of PARAMS) lines.push(`    ${p}: [${el[p].join(', ')}],`);
  console.log(`// per element, EL_SYMS order\n${lines.join('\n')}`);
  console.log(`EN: [${en.map((x) => (x.includes('.') ? x : `${x}.0`)).join(', ')}]`);
  const m = Array.from({ length: 16 }, () => Array(16).fill('0.0'));
  for (const [a, b, v] of pairs) {
    m[a][b] = v;
    m[b][a] = v;
  }
  console.log('RVDW_A:');
  for (let a = 0; a < 16; a++) console.log(`    [${m[a].join(', ')}], // ${SYMS[a]}`);
}

/** erfc via the complementary series (double precision is enough for a report). */
function erfc(x) {
  // Abramowitz–Stegun 7.1.26 is too coarse for tails; use a continued fraction.
  if (x < 0) return 2 - erfc(-x);
  if (x < 2) {
    let s = 0,
      t = x,
      n = 0;
    while (Math.abs(t) > 1e-17 * Math.abs(s) || n < 3) {
      s += t / (2 * n + 1);
      n++;
      t *= (-x * x) / n;
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * s;
  }
  let f = 0;
  for (let k = 60; k >= 1; k--) f = k / 2 / (x + f);
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}
export function tails({ pairs, constants }) {
  const kbc = Number(constants.kbc),
    a0 = 52.9177210903,
    rcut = 800;
  // y* with ½erfc(y*) = 1e-6.
  let lo = 0,
    hi = 10;
  for (let k = 0; k < 200; k++) {
    const m = (lo + hi) / 2;
    if (0.5 * erfc(m) > 1e-6) lo = m;
    else hi = m;
  }
  console.log(`y* = ${hi.toFixed(6)} (½erfc(y*) = 1e-6)`);
  console.log('pair | rvdw (Å→bohr) | rvdw pm | r_tail pm | ½erfc at 800 pm');
  for (const [a, b, v] of pairs) {
    const rv = Number(v) * a0;
    const rt = rv * (1 + hi / kbc);
    const t = 0.5 * erfc((kbc * (rcut - rv)) / rv);
    console.log(
      `${SYMS[a]}-${SYMS[b]} | ${v} | ${rv.toFixed(1)} | ${rt.toFixed(1)} | ${t.toExponential(2)}${t > 1e-6 ? ' *' : ''}`,
    );
  }
}

/** Upper-triangle matrix of the tails at R_CUT, as Rust doc-comment lines. */
export function tailMatrix({ pairs, constants }) {
  const kbc = Number(constants.kbc),
    a0 = 52.9177210903;
  const m = Array.from({ length: 16 }, () => Array(16).fill(''));
  for (const [a, b, v] of pairs) {
    const rv = Number(v) * a0;
    m[a][b] = (0.5 * erfc((kbc * (800 - rv)) / rv)).toExponential(0).replace('e-', '-');
  }
  console.log(`//!       ${SYMS.map((s) => s.padStart(5)).join('')}`);
  for (let a = 0; a < 16; a++)
    console.log(`//!   ${SYMS[a].padEnd(3)} ${m[a].map((x) => x.padStart(5)).join('')}`);
}
