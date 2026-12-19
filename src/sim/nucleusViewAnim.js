/**
 * Nucleus_View transition model and canvas overlays (task 15.18; Req 60.3,
 * 60.4, 60.6). It covers composition diffs plus Decay/Capture events. The
 * caller supplies Reduced_Motion; a reduced animation has one static frame.
 * @module sim/nucleusViewAnim
 */
import { DECAY_COLUMNS, DECAY_FLAGS, DECAY_MODES } from '#sim/simCoreDecayCmds.js';
import { CAPTURE_COLUMNS } from '#sim/simCoreCaptureCmds.js';

export const NUCLEUS_ANIMATION_MS = 720;
const index = (columns) => Object.fromEntries(columns.map((name, i) => [name, i]));
const D = index(DECAY_COLUMNS);
const C = index(CAPTURE_COLUMNS);
const comp = (z, n, ne = 0) => ({ z, n, ne });
export const changeKey = (c) => `${c.before.z}:${c.before.n}>${c.after.z}:${c.after.n}`;

/** Classify a Snapshot composition change, using an event hint when present. */
export function classifyNucleusChange(before, after, hint = null) {
  const [dz, dn, de] = [after.z - before.z, after.n - before.n, after.ne - before.ne];
  let type = hint?.type;
  if (!type) {
    if (dz === 1 && dn === -1) type = "beta-";
    else if (dz === -1 && dn === 1) type = "beta+";
    else if (dz === -2 && dn === -2) type = "alpha";
    else if (dz === 1 && dn === 0) type = "add-proton";
    else if (dz === 0 && dn === 1) type = "add-neutron";
    else if (dz || dn) type = dz + dn < 0 ? "breakup" : "capture";
    else if (de) type = "electron";
    else type = "flash";
  }
  const labels = {
    "add-proton": "proton flies in",
    "add-neutron": "neutron flies in",
    alpha: "α cluster leaves · 2p + 2n",
    "beta-": "β⁻ · d → u · W⁻ → e⁻ + ν̄",
    "beta+": "β⁺ · u → d · W⁺ → e⁺ + ν",
    ec: "electron capture · u → d · W⁺ exchange",
    gamma: "γ transition",
    capture: `${hint?.kind ?? "nucleon"} capture`,
    breakup: "unbound breakup",
    electron: "electron changed · nucleus unchanged",
    flash: "nucleus updated",
  };
  return {
    before: { ...before },
    after: { ...after },
    type,
    label: labels[type] ?? type,
  };
}

/** Turn one selected atom's Decay/Capture event into an animation hint. */
export function radiationNucleusChange(event, ne = 0) {
  const row = event?.row;
  if (!row) return null;
  if (event.type === "capture") {
    const kind = row[C.kind] === 5 ? "proton" : "neutron";
    const before = comp(row[C.z0], row[C.n0], ne);
    const after = comp(row[C.z1], row[C.n1], ne);
    return {
      id: row[C.slot],
      ...classifyNucleusChange(before, after, { type: "capture", kind }),
    };
  }
  if (event.type !== "decay") return null;
  const mode = DECAY_MODES[row[D.mode]];
  const breakup =
    (row[D.flags] & DECAY_FLAGS.BREAKUP) !== 0 ||
    /^(?:[234]?[np]|d|t|3He|p\+alpha)$/.test(mode);
  const type = breakup ? 'breakup' : ({ alpha: 'alpha', 'beta-': 'beta-', 'beta+': 'beta+', EC: 'ec', gamma: 'gamma' }[mode] ?? 'flash'); // prettier-ignore
  const before = comp(row[D.z0], row[D.n0], ne);
  const after = comp(row[D.z1], row[D.n1], ne);
  return { id: row[D.slot], ...classifyNucleusChange(before, after, { type }) };
}

/** Timed animation state. */
export const nucleusAnimation = (change, now, reduced = false) => ({
  change,
  start: now,
  duration: reduced ? 0 : NUCLEUS_ANIMATION_MS,
});

/** Animation progress and whether another frame is needed. */
export function nucleusAnimationFrame(animation, now) {
  if (!animation) return { change: null, progress: 1, active: false };
  const progress = animation.duration
    ? Math.min(1, (now - animation.start) / animation.duration)
    : 1;
  return { change: animation.change, progress, active: progress < 1 };
}

/** Draw the fly/cluster/flip/flash overlay over a static nucleus. */
export function drawNucleusAnimation(ctx, frame, { cx, cy, radius }) {
  const c = frame.change;
  if (!c) return;
  const p = frame.progress;
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "600 11px JetBrains Mono, monospace";
  ctx.fillStyle = "rgba(226,232,240,.92)";
  ctx.fillText(c.label, cx, 16);
  if (c.type === "gamma") {
    ctx.strokeStyle = `rgba(250,204,21,${1 - p})`;
    ctx.lineWidth = 5 * (1 - p) + 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (0.45 + p * 0.65), 0, Math.PI * 2);
    ctx.stroke();
  } else if (c.type === "alpha" || c.type === "breakup") {
    const kinds =
      c.type === "alpha"
        ? ["proton", "proton", "neutron", "neutron"]
        : ["neutron", "proton"];
    kinds.forEach((kind, i) =>
      particle(ctx, cx + p * radius * 1.45, cy + (i - 1.5) * 8, kind),
    );
  } else if (c.type === "capture" || c.type.startsWith("add-")) {
    const kind =
      c.type.includes("proton") || c.label.startsWith("proton")
        ? "proton"
        : "neutron";
    particle(ctx, cx - radius * (1.5 - 1.5 * p), cy, kind);
  } else if (c.type === "beta-" || c.type === "beta+" || c.type === "ec") {
    ctx.strokeStyle = "rgba(250,204,21,.9)";
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy);
    ctx.lineTo(cx + 22, cy);
    ctx.stroke();
    ctx.fillStyle = "rgba(250,204,21,.95)";
    ctx.fillText(
      c.type === "beta-" ? "d → u   W⁻ → e⁻ + ν̄" : "u → d   W⁺",
      cx,
      cy + 28,
    );
  } else if (c.type === "electron") {
    ctx.strokeStyle = `rgba(34,211,238,${0.8 * (1 - p)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (1.05 + p * 0.25), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function particle(ctx, x, y, kind) {
  ctx.fillStyle = kind === "proton" ? "#fb7185" : "#38bdf8";
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
}
