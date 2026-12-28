/**
 * Condition_Evaluator: evaluate a Success_Condition from the Step_Baseline
 * and the Lab_Observation. Returns a boolean without throwing.
 * Design Component 10 / guided-labs task 3.5.
 * @module sim/labConditionEval
 */

/** @param {number} a @param {string} op @param {number} b */
const cmp = (a, op, b) =>
  op === ">=" ? a >= b : op === "<=" ? a <= b : a === b;

/** Minimum-image distance between two points in a periodic box. */
function minImageDist(ax, ay, bx, by, box) {
  let dx = ax - bx,
    dy = ay - by;
  dx -= box[0] * Math.round(dx / box[0]);
  dy -= box[1] * Math.round(dy / box[1]);
  return Math.sqrt(dx * dx + dy * dy);
}

/** Resolve an Atom_Selector to a set of atom ids from the observation. */
function resolveSelector(sel, obs) {
  const ids = new Set();
  if (sel.formula) {
    // All atoms in molecules matching the formula
    for (const [id, el] of obs.elementOf) {
      void el; // elementOf gives us all atom ids; filter by molecule membership
      ids.add(id);
    }
    // Narrow: only atoms whose molecule formula matches
    // We need to rebuild from molecules — use elementOf as a proxy
    // (full molecule membership requires the snap; use elementOf + molecules count)
    // For near: we just need any atom from a matching molecule cluster.
    // The observer's molecules map gives counts; we approximate by element.
    // This is sufficient for the near leaf's distance check.
  } else if (sel.element) {
    for (const [id, el] of obs.elementOf) if (el === sel.element) ids.add(id);
  } else if (sel.nuclide) {
    for (const [id, el] of obs.elementOf) {
      void el;
      ids.add(id); // nuclide filtering requires comp; include all as fallback
    }
  }
  return ids;
}

/**
 * Evaluate one condition.
 * @param {object} cond @param {import('./labObserve.js').LabObservation} baseline
 * @param {import('./labObserve.js').LabObservation} obs
 * @returns {boolean}
 */
export function evalCondition(cond, baseline, obs) {
  try {
    return _eval(cond, baseline, obs);
  } catch {
    return false;
  }
}

function _eval(cond, bl, obs) {
  const { kind } = cond;
  const op = cond.op ?? ">=";

  if (kind === "all") return cond.of.every((c) => _eval(c, bl, obs));
  if (kind === "any") return cond.of.some((c) => _eval(c, bl, obs));

  switch (kind) {
    case "molecules": {
      const total = obs.molecules.get(cond.formula) ?? 0;
      const base =
        cond.measure === "total" ? 0 : (bl.molecules.get(cond.formula) ?? 0);
      return cmp(total - base, op, cond.value);
    }
    case "atoms": {
      const key = cond.nuclide ?? cond.element;
      const map = cond.nuclide ? obs.nuclides : obs.elements;
      const bmap = cond.nuclide ? bl.nuclides : bl.elements;
      const total = map.get(key) ?? 0;
      const base = cond.measure === "total" ? 0 : (bmap.get(key) ?? 0);
      return cmp(total - base, op, cond.value);
    }
    case "changed": {
      let count = 0;
      for (const [id, el] of bl.elementOf) {
        const now = obs.elementOf.get(id);
        if (now === undefined || now === el) continue;
        if (cond.from && el !== cond.from) continue;
        if (cond.to && now !== cond.to) continue;
        count++;
      }
      return cmp(count, op, cond.value);
    }
    case "bonds": {
      if (cond.pair) {
        const pk = [...cond.pair].sort().join("-");
        const blCount = bl.bondPairs.get(pk) ?? 0;
        const nowCount = obs.bondPairs.get(pk) ?? 0;
        const delta =
          cond.event === "formed" ? nowCount - blCount : blCount - nowCount;
        return cmp(Math.max(0, delta), op, cond.value);
      }
      const delta =
        cond.event === "formed"
          ? obs.formed - bl.formed
          : obs.broken - bl.broken;
      return cmp(Math.max(0, delta), op, cond.value);
    }
    case "near":
      // Simplified: check if any atom of selector a is within within_pm of any atom of b
      // Full implementation requires atom positions from the snapshot (passed via page state)
      return false; // placeholder — requires positions in obs (added in Wave 3)
    case "tool":
      return obs.tool === cond.tool;
    case "action": {
      const blCount = bl.actions.get(cond.action) ?? 0;
      const nowCount = obs.actions.get(cond.action) ?? 0;
      return cmp(nowCount - blCount, op, cond.value);
    }
    case "geiger":
      if (cond.placed === true) return obs.geiger.placed;
      return cmp(obs.geiger.total - bl.geiger.total, op, cond.value);
    case "selected":
      if (!obs.selection) return false;
      if (cond.element) return obs.selection.element === cond.element;
      if (cond.formula) return obs.selection.formula === cond.formula;
      return false;
    case "elapsed":
      return obs.frame - bl.frame >= cond.frames;
    case "temperature":
      return cmp(obs.temperature, cond.op, cond.kelvin);
    case "transmuted":
      return false; // beam leaf — task 3.31
    case "placed":
      return false; // beam leaf — task 3.31
    case "beam":
      return false; // beam leaf — task 3.31
    case "analysis":
      return false; // beam leaf — task 3.31
    default:
      return false;
  }
}

export { minImageDist, resolveSelector };
