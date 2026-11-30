/**
 * Sim_Worker core: scene and topology commands (split from simCore.js).
 * Each handler takes the core context `c` and the command.
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreSceneCmds
 */

const ANGLE_STRIDE = 8;
/** Ignition types fired by `wasm_fire_ignition` at a catalog frame. */
const TIMED_IGNITIONS = new Set(['spark', 'photolysis', 'thermal_pulse']);

/** Drop typed arrays from logged commands (element tables, angle buffers). */
export function stripLarge(cmd) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, v] of Object.entries(cmd)) {
    if (k === '_done') continue;
    out[k] = ArrayBuffer.isView(v) ? `<${v.length} values>` : v;
  }
  return out;
}

/** Select a kernel config by name. */
export function applyConfig(c, name) {
  const { wasm, st } = c;
  try {
    wasm.wasm_set_config(String(name));
    st.config = wasm.wasm_get_config();
    st.align = Boolean(wasm.wasm_get_align());
    return { ok: true, config: st.config, align: st.align };
  } catch (e) {
    return { ok: false, config: st.config, align: st.align, error: String(e?.message ?? e) };
  }
}

function loadScene(c, cmd) {
  const { wasm, st } = c;
  wasm.wasm_init();
  c.clearScene();
  c.log.push({ frame: 0, cmd: stripLarge(cmd) });
  if (cmd.config) applyConfig(c, cmd.config);
  // `seed` (a non-negative safe integer) replaces the catalog layout seed,
  // like `qas_sim --seed`; without it the catalog seed is used.
  const seeded = Number.isSafeInteger(cmd.seed) && cmd.seed >= 0;
  const ok = seeded
    ? wasm.wasm_load_scene_seeded(cmd.id, BigInt(cmd.seed))
    : wasm.wasm_load_scene(cmd.id);
  if (!ok) return { ok: false, meta: null };
  if (cmd.elementTable) wasm.wasm_set_element_table(cmd.elementTable);
  const meta = JSON.parse(wasm.wasm_get_scene_meta(cmd.id));
  st.box = [meta.width_pm, meta.height_pm, meta.depth_pm];
  const slots = wasm.get_active_slots();
  const base = cmd.idBase ?? 1;
  for (let si = 0; si < slots.length; si++) {
    c.slotToId.set(slots[si], base + si);
    c.idToSlot.set(base + si, slots[si]);
  }
  // `autoSpark` arms the scene's own frame-timed ignition (spark,
  // photolysis, thermal_pulse) at its catalog frame.
  const ig = meta.ignition;
  const auto = cmd.autoSpark && TIMED_IGNITIONS.has(ig?.type) ? (ig.frame ?? 10) : -1;
  st.sparkAt = Number.isInteger(cmd.sparkAt) ? cmd.sparkAt : auto;
  st.align = Boolean(wasm.wasm_get_align());
  return { ok: true, meta, nAtoms: slots.length };
}

function setAngles(c, cmd) {
  const src = cmd.data;
  const out = [];
  for (let k = 0; k + ANGLE_STRIDE <= src.length; k += ANGLE_STRIDE) {
    const ce = c.slotOf(src[k]),
      a = c.slotOf(src[k + 1]),
      b = c.slotOf(src[k + 2]);
    if (ce === undefined || a === undefined || b === undefined) continue;
    out.push(ce, a, b);
    for (let q = 3; q < ANGLE_STRIDE; q++) out.push(src[k + q]);
  }
  c.wasm.wasm_set_angles(new Float64Array(out));
  return out.length / ANGLE_STRIDE;
}

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const SCENE_COMMANDS = {
  init(c, cmd) {
    c.wasm.wasm_init();
    c.clearScene();
    if (cmd.elementTable) c.wasm.wasm_set_element_table(cmd.elementTable);
    return true;
  },
  clear(c, cmd) {
    // Empty the field (Clear button): no atoms, new epoch, frame 0. The
    // box is kept so atoms spawned afterwards land in the same domain.
    c.wasm.wasm_init();
    c.clearScene();
    if (cmd.elementTable) c.wasm.wasm_set_element_table(cmd.elementTable);
    const [w, h, d] = c.st.box;
    c.wasm.wasm_set_bounds(w, h, cmd.pad ?? 75, d);
    return true;
  },
  loadScene,
  addAtom(c, cmd) {
    const slot = c.wasm.wasm_add_atom(
      cmd.x,
      cmd.y,
      cmd.z ?? 0,
      cmd.vx ?? 0,
      cmd.vy ?? 0,
      cmd.vz ?? 0,
      cmd.mass,
      cmd.charge ?? 0,
      cmd.el,
      cmd.tEff ?? 298,
    );
    c.slotToId.set(slot, cmd.id);
    c.idToSlot.set(cmd.id, slot);
    return slot;
  },
  removeAtom(c, cmd) {
    const slot = c.slotOf(cmd.id);
    if (slot === undefined) return false;
    c.wasm.wasm_remove_atom(slot);
    c.slotToId.delete(slot);
    c.idToSlot.delete(cmd.id);
    return true;
  },
  seedBond(c, cmd) {
    const i = c.slotOf(cmd.a),
      j = c.slotOf(cmd.b);
    if (i === undefined || j === undefined) return false;
    c.wasm.wasm_seed_bond(i, j, cmd.De ?? 400, cmd.r0 ?? 150, cmd.alpha ?? 1.8);
    return true;
  },
  setAngles,
  setBounds(c, cmd) {
    c.wasm.wasm_set_bounds(cmd.w, cmd.h, cmd.pad ?? 75, cmd.d);
    if (cmd.kIso !== undefined) c.wasm.wasm_set_k_iso(cmd.kIso);
    c.st.box = [cmd.w, cmd.h, cmd.d];
    return true;
  },
};
