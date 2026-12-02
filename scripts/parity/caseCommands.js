/**
 * One parity case command on the three legs (canvas-first-ui task 5.2,
 * Req 13.4, 13.5). A case command is a Sim_Worker message with an
 * `atFrame`: `bath`, `gamma`, `config`, `spark`, `trap` or `impulse`.
 *
 * Trap and Impulse Commands name their atoms twice, from one choice of the
 * case generator (`trapArb.js`): `slot` / `slots` are kernel slots at scene
 * load, which the CLI Commands_File and the raw Wasm_Build address, and
 * `atom` / `atoms` are the same atoms as load-order indices, which the
 * Sim_Worker leg turns into atom ids (the worker `loadScene` gives the i-th
 * active slot the id `idBase + i`). `slot: -1` (with `atom: -1`) clears trap
 * `trapId`. The trap target is `x`, `y` in pm (`tx`, `ty` in the
 * Commands_File); `k` is in kJ/mol/pm², `cap` in kJ/mol/pm, `dvx`, `dvy` in
 * pm/fs. A damped trap (the Force_Hand, task 19.17) adds `c` (u/fs) and the
 * target velocity `vx`, `vy` (pm/fs; `vtx`, `vty` in the Commands_File).
 *
 *   case:     { atFrame, type: 'trap', trapId, slot: 3, atom: 3, k, cap, x, y [, c, vx, vy] }
 *   CLI:      { atFrame, type: 'trap', trapId, slot: 3, k, cap, tx, ty [, c, vtx, vty] }
 *   worker:   ['trap', { trapId, id: idBase + 3, k, cap, x, y [, c, vx, vy] }]
 *   Wasm:     wasm_set_trap(trapId, 3, k, cap, x, y [, c, vx, vy])
 * @module scripts/parity/caseCommands
 */

/** The damping of a damped case trap, or nothing. */
const damping = (m) => (m.c === undefined ? [] : [m.c, m.vx, m.vy]);

/** True for a trap clear (`slot: -1`). */
export const isClear = (m) => m.type === 'trap' && m.slot === -1;

/**
 * True when the worker reply to `m` must be `true`: a trap set or update on
 * active atoms, or an impulse (the generator targets only active slots).
 */
export const expectsApplied = (m) => (m.type === 'trap' && !isClear(m)) || m.type === 'impulse';

/** Commands_File entry (`qas_sim --commands`) of case command `m`, atoms by kernel slot. */
export function cliCommand(m) {
  const { atFrame, type } = m;
  if (isClear(m)) return { atFrame, type, trapId: m.trapId, slot: -1 };
  const who = m.slots ? { slots: m.slots } : { slot: m.slot };
  if (type === 'trap') {
    const [c, vtx, vty] = damping(m);
    const damp = c === undefined ? {} : { c, vtx, vty };
    return { atFrame, type, trapId: m.trapId, ...who, k: m.k, cap: m.cap, tx: m.x, ty: m.y, ...damp };
  }
  if (type === 'impulse') return { atFrame, type, ...who, dvx: m.dvx, dvy: m.dvy };
  return m;
}

/**
 * Sim_Worker `[type, args]` of case command `m` (without `atFrame`), atoms
 * by id: `idBase + atom` (`id: -1` clears a trap).
 */
export function workerCommand(m, idBase) {
  const { atFrame, type, slot, slots, atom, atoms, ...args } = m;
  if (isClear(m)) return [type, { trapId: m.trapId, id: -1 }];
  if (type !== 'trap' && type !== 'impulse') return [type, args];
  const who = atoms ? { ids: atoms.map((i) => idBase + i) } : { id: idBase + atom };
  return [type, { ...args, ...who }];
}

/**
 * Apply case command `m` to the raw Wasm_Build by kernel slot, through the
 * export the worker handler calls (`simCoreControlCmds.js`).
 */
export function wasmApply(w, m) {
  switch (m.type) {
    case 'bath':
      return w.wasm_set_bath(m.t, m.morseScale ?? 1);
    case 'gamma':
      return w.wasm_set_gamma(m.g);
    case 'config':
      return w.wasm_set_config(m.name);
    case 'spark':
      return w.wasm_fire_ignition();
    case 'trap':
      if (isClear(m)) return w.wasm_clear_trap(m.trapId);
      return m.slots
        ? w.wasm_set_group_trap(m.trapId, Uint32Array.from(m.slots), m.k, m.cap, m.x, m.y, ...damping(m))
        : w.wasm_set_trap(m.trapId, m.slot, m.k, m.cap, m.x, m.y, ...damping(m));
    case 'impulse':
      for (const s of m.slots ?? [m.slot]) w.wasm_add_impulse(s, m.dvx, m.dvy);
      return true;
    default:
      throw new Error(`unknown command ${m.type}`);
  }
}
