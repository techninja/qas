/**
 * Decay accounting of one `qas_sim --events --comp` run for the Phase B
 * half-life Target_Tests (subatomic-expansion task 3.15, Req 22.1, 33.6):
 * for one Nuclide (Z, N), how many atoms were it, the frame boundaries each
 * was at risk of decaying, and its decays by mode, so that the runs of many
 * seeds pool into one exponential fit (`subBFit.js`).
 *
 * An atom is at risk from the first boundary it meets as the Nuclide: frame
 * 0 for an atom loaded as it or made by a frame-0 `--tickle` (the drain runs
 * before `decay::step`), and f + 1 for an atom a decay (a DE daughter) or a
 * capture (an NC product) made at boundary f, because the Decay_Engine
 * decides each slot once per frame and a capture comes after it, in the
 * transport (`subatomic.rs`). A sub-0 DE row of the Nuclide at f is a decay
 * after f − entry + 1 boundaries; an NC row that takes it away at f censors
 * it after as many; an atom that is still it after the last frame (the
 * `COMP` rows) survived F − entry boundaries. Anything else (an exit with no
 * entry, a second entry, a final state the events do not explain) counts as
 * an anomaly.
 * @module scripts/validate/tests/subBAccount
 */
import { DECAY_MODES } from '../../../src/sim/simCoreDecayCmds.js';
import { cliDecays } from '../../parity/decay.js';
import { cliCaptures } from '../../parity/capture.js';
import { cliCompBlock } from '../../parity/compareComp.js';

/** An empty account (`merge` identity). */
export const emptyAccount = () => ({
  runs: 0,
  atoms: 0,
  decays: 0,
  exposure: 0,
  censored: 0,
  anomalies: 0,
  /** @type {Record<string, number>} */ modes: {},
});

/**
 * The events of one run that make or take away an atom of (z, n), per slot,
 * in boundary order (an entry first at a tie).
 * @param {string} err @param {{ z: number, n: number }} t
 */
function slotEvents(err, { z, n }) {
  const is = (a, b) => a === z && b === n;
  /** @type {Map<number, { frame: number, entry?: boolean, mode?: string }[]>} */
  const by = new Map();
  const add = (slot, e) => by.set(slot, [...(by.get(slot) ?? []), e]);
  // DE: [frame, sub, slot, z0, n0, z1, n1, …, mode (9), …]; a later step (sub > 0) is not a decision.
  for (const r of cliDecays(err).filter((d) => d[1] === 0)) {
    if (is(r[3], r[4])) add(r[2], { frame: r[0], mode: DECAY_MODES[r[9]] ?? '?' });
    else if (is(r[5], r[6])) add(r[2], { frame: r[0] + 1, entry: true });
  }
  // NC: [frame, particle, kind, slot, z0, n0, z1, n1, …].
  for (const r of cliCaptures(err)) {
    if (is(r[4], r[5])) add(r[3], { frame: r[0] });
    else if (is(r[6], r[7])) add(r[3], { frame: r[0] + 1, entry: true });
  }
  for (const list of by.values()) list.sort((a, b) => a.frame - b.frame || +!!b.entry - +!!a.entry);
  return by;
}

/**
 * The account of Nuclide `t` in one run of `frames` frames.
 * @param {string} err  the CLI stderr (`--events --comp`)
 * @param {{ z: number, n: number }} t @param {number} frames
 */
export function account(err, t, frames) {
  const out = { ...emptyAccount(), runs: 1 };
  const final = new Map(cliCompBlock(err).map((r) => [r[0], r[1] === t.z && r[2] === t.n]));
  const by = slotEvents(err, t);
  for (const slot of new Set([...by.keys(), ...final.keys()])) {
    const list = by.get(slot) ?? [];
    // It from frame 0 when its first event takes it away, or none comes and it ends as it.
    let at = (list.length ? !list[0].entry : final.get(slot)) ? 0 : null;
    if (at === 0) out.atoms++;
    for (const e of list) {
      if (e.entry) {
        if (at !== null) out.anomalies++;
        at = e.frame;
        out.atoms++;
      } else if (at === null) out.anomalies++;
      else {
        out.exposure += e.frame - at + 1;
        if (!e.mode) out.censored++;
        else {
          out.decays++;
          out.modes[e.mode] = (out.modes[e.mode] ?? 0) + 1;
        }
        at = null;
      }
    }
    if ((at !== null) !== Boolean(final.get(slot))) out.anomalies++;
    else if (at !== null) out.exposure += frames - at;
  }
  return out;
}

/** The counts `merge` adds. */
const SUMS = Object.freeze(['runs', 'atoms', 'decays', 'exposure', 'censored', 'anomalies']);
/** The sum of two accounts. @param {any} a @param {any} b */
export function merge(a, b) {
  const modes = { ...a.modes };
  for (const [m, k] of Object.entries(b.modes)) modes[m] = (modes[m] ?? 0) + k;
  return { ...Object.fromEntries(SUMS.map((k) => [k, a[k] + b[k]])), modes };
}

/**
 * The run's Decay_Clock and lost-event counters: the `[decay]` line's
 * factor, `log_overflow` and `void_ec` (an EC drawn on an atom with no
 * electron, which does not decay), and the `[capture]` line's
 * `log_overflow` (0 when the line is absent).
 * @param {string} err
 */
export function counters(err) {
  const d = err.match(/^\[decay\] decay_scale=(\S+) decays=\d+ log_overflow=(\d+) void_ec=(\d+)$/m);
  const c = err.match(/^\[capture\] .*\blog_overflow=(\d+)\b/m);
  return {
    scale: d ? Number(d[1]) : NaN,
    lost: d ? Number(d[2]) + Number(d[3]) + Number(c?.[1] ?? 0) : NaN,
  };
}

/**
 * The slots of the atoms loaded as (z, n), from a 0-frame `--comp` stderr.
 * @param {string} err @param {{ z: number, n: number }} host
 */
export const hostSlots = (err, { z, n }) =>
  cliCompBlock(err)
    .filter((r) => r[1] === z && r[2] === n)
    .map((r) => r[0]);
