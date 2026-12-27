/** FIRE relaxation parser split from parse.js. */
/**
 * @typedef {object} Relax
 * @property {Record<string, string>} header - `key=value` pairs of the `#` lines
 *   (`scene`, `config`, `charge_model`, `steps`, `converged`, `fmax_kj_pm`, `e_tot_kj`, …).
 * @property {string | null} chargeDetail - The `# charge_detail` text, if any.
 * @property {boolean} converged
 * @property {number} eKj - E_tot (kernel PE at 0 K), kJ/mol.
 * @property {{ i: number, el: string, x: number, y: number, z: number, q: number }[]} atoms
 * @property {{ formula: string, atoms: number[], q: number, dipoleD: number }[]} molecules
 */
/**
 * Parse `qas_sim <scene> --relax` stdout (`wasm-kernel/src/bin/qas_sim/relax.rs`).
 * @param {string} stdout
 * @returns {Relax}
 */
export function parseRelax(stdout) {
  /** @type {Record<string, string>} */
  const header = {};
  let chargeDetail = null;
  const atoms = [];
  const molecules = [];
  for (const l of String(stdout ?? '').split(/\r?\n/)) {
    if (l.startsWith('# charge_detail ')) chargeDetail = l.slice('# charge_detail '.length);
    else if (l.startsWith('#')) for (const [, k, v] of l.matchAll(/(\w+)=(\S+)/g)) header[k] = v;
    else if (l.startsWith('atom\t') && !l.startsWith('atom\ti\t')) {
      const p = l.split('\t');
      atoms.push({
        i: +p[1],
        el: p[2],
        x: +p[3],
        y: +p[4],
        z: +p[5],
        q: +p[6],
      });
    } else if (l.startsWith('molecule\t') && !l.startsWith('molecule\tformula\t')) {
      const p = l.split('\t');
      molecules.push({
        formula: p[1],
        atoms: p[2].split(',').map(Number),
        q: +p[3],
        dipoleD: +p[4],
      });
    }
  }
  return {
    header,
    chargeDetail,
    converged: header.converged === '1',
    eKj: Number(header.e_tot_kj),
    atoms,
    molecules,
  };
}
