/**
 * Parsers for the `--events` (`EV\t…`) and `--trans` (`TR\t…`) stderr dumps
 * of `qas_sim` (split from parse.js), and for the Matrix_Row JSONL detail
 * item `traj:<stride>`.
 * @module scripts/validate/parseDumps
 */

/**
 * @typedef {object} EventLine
 * @property {number} frame
 * @property {number} i - First slot of the pair.
 * @property {number} j - Second slot.
 * @property {'FORMED' | 'BROKEN'} kind
 */

/**
 * Parse `--events` lines `EV\tframe\ti\tj\tFORMED|BROKEN` from stderr.
 * Malformed lines are skipped.
 * @param {string} stderr
 * @returns {EventLine[]}
 */
export function parseEvents(stderr) {
  const out = [];
  for (const l of String(stderr ?? '').split('\n')) {
    if (!l.startsWith('EV\t')) continue;
    const p = l.trim().split('\t');
    if (p.length !== 5 || (p[4] !== 'FORMED' && p[4] !== 'BROKEN')) continue;
    const [f, i, j] = p.slice(1, 4).map(Number);
    if (![f, i, j].every(Number.isInteger)) continue;
    out.push({ frame: f, i, j, kind: /** @type {'FORMED' | 'BROKEN'} */ (p[4]) });
  }
  return out;
}

/**
 * @typedef {object} TransitionLine
 * @property {number} frame
 * @property {number} i - Lower slot index of the Transition_Pair.
 * @property {number} j - Higher slot index.
 * @property {number} bo - Bond order of the pair at that frame.
 */

/**
 * Parse `--trans` lines `TR\tframe\ti\tj\tbo` from stderr (Req 9.5).
 * Malformed lines (wrong field count or non-numeric fields) are skipped.
 * @param {string} stderr
 * @param {number} [frame] - Keep only this frame.
 * @returns {TransitionLine[]}
 */
export function parseTransitions(stderr, frame) {
  const out = [];
  for (const l of stderr.split('\n')) {
    if (!l.startsWith('TR\t')) continue;
    const p = l.trim().split('\t');
    if (p.length !== 5) continue;
    const [f, i, j, bo] = p.slice(1).map(Number);
    if (![f, i, j, bo].every(Number.isFinite)) continue;
    if (frame !== undefined && f !== frame) continue;
    out.push({ frame: f, i, j, bo });
  }
  return out;
}
/**
 * @typedef {object} TrajComp
 * @property {Uint8Array} z
 * @property {Int16Array} n - Neutron count; −1 = natural abundance.
 * @property {Uint8Array} ne
 * @property {Int8Array} formal
 */
/**
 * @typedef {object} TrajFrame
 * @property {number} frame - Printed-frame index; 0 is the state before the first step.
 * @property {Int32Array} i - Slot index per atom.
 * @property {string[]} el
 * @property {Float64Array} pos - Flat `[x0, y0, z0, x1, …]` (pm).
 * @property {Float64Array} vel - Flat velocities (pm/fs).
 * @property {Float64Array} q - Partial charge per atom (e).
 * @property {TrajComp | null} comp - Composition; `null` until Phase C.
 */
/** @typedef {{ stride: number, frames: TrajFrame[] }} Traj */
/** Float list with `null` (non-finite on write) as NaN. */
const f64 = (/** @type {unknown} */ v) =>
  Float64Array.from(Array.isArray(v) ? v : [], (x) => (x === null ? NaN : Number(x)));
/**
 * Parse the `traj` detail item of a Matrix_Row into frames of typed arrays.
 * Accepts a JSONL line, a parsed row, or the `traj` object itself; returns
 * `null` when the row has no `traj` item. Throws when per-atom lists
 * disagree in length.
 * @param {string | Record<string, any>} row
 * @returns {Traj | null}
 */
export function parseTraj(row) {
  const o = typeof row === 'string' ? JSON.parse(row) : row;
  const t = o && ('frames' in o && 'stride' in o ? o : o.traj);
  if (!t) return null;
  const frames = (t.frames ?? []).map((/** @type {any} */ f) => {
    const n = (f.i ?? []).length;
    const out = {
      frame: Number(f.frame),
      i: Int32Array.from(f.i ?? []),
      el: (f.el ?? []).map(String),
      pos: f64(f.pos),
      vel: f64(f.vel),
      q: f64(f.q),
      comp: f.comp
        ? {
            z: Uint8Array.from(f.comp.z),
            n: Int16Array.from(f.comp.n),
            ne: Uint8Array.from(f.comp.ne),
            formal: Int8Array.from(f.comp.formal),
          }
        : null,
    };
    if (
      out.el.length !== n ||
      out.pos.length !== 3 * n ||
      out.vel.length !== 3 * n ||
      out.q.length !== n
    )
      throw new Error(`traj frame ${out.frame}: per-atom lists disagree with ${n} atoms`);
    return out;
  });
  return { stride: Number(t.stride), frames };
}
/**
 * Atom snapshots (`{ i, el, x, y, z }`) of each `traj` frame, the input of
 * `metricsDiffusion.msd` and the other metrics.
 * @param {Traj} traj
 * @returns {{ i: number, el: string, x: number, y: number, z: number }[][]}
 */
export function trajAtoms(traj) {
  return traj.frames.map((f) =>
    Array.from(f.i, (i, k) => ({
      i,
      el: f.el[k],
      x: f.pos[3 * k],
      y: f.pos[3 * k + 1],
      z: f.pos[3 * k + 2],
    })),
  );
}
