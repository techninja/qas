/** Canvas drawing for the Nucleus_View (task 15.18). */
import { drawNucleusAnimation } from "#sim/nucleusViewAnim.js";

/** Stated large-A target on the Reference_Device (OD39). */
export const NUCLEUS_FRAME_BUDGET_MS = 1.5;
const TAU = Math.PI * 2;
const PALETTE = {
  proton: ["#9f1239", "#be123c", "#e11d48", "#fb7185"],
  neutron: ["#075985", "#0369a1", "#0284c7", "#38bdf8"],
};

/** @param {HTMLCanvasElement} canvas @param {import('#sim/nucleusLayout.js').NucleusLayout} model @param {any} frame */
export function drawNucleusCanvas(canvas, model, frame) {
  const started = performance.now();
  const box = canvas.getBoundingClientRect();
  const [w, h] = [
    Math.max(1, box.width || 280),
    Math.max(1, box.height || 160),
  ];
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const [bw, bh] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (canvas.width !== bw || canvas.height !== bh)
    [canvas.width, canvas.height] = [bw, bh];
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const [cx, cy] = [w / 2, h / 2 + 4];
  const radius = Math.max(1, Math.min(w * 0.4, h * 0.38));
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius * 1.25);
  glow.addColorStop(0, "rgba(99,102,241,.28)");
  glow.addColorStop(0.7, "rgba(30,41,59,.2)");
  glow.addColorStop(1, "rgba(2,6,23,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.25, 0, TAU);
  ctx.fill();
  const scale = model.radiusFm ? radius / model.radiusFm : 0;
  const marker = Math.min(11, Math.max(3.1, scale * 0.52));
  for (const kind of ["neutron", "proton"]) {
    for (let bin = 0; bin < 4; bin++) {
      ctx.beginPath();
      let count = 0;
      for (const p of model.nucleons) {
        const b = model.radiusFm
          ? Math.min(
              3,
              Math.max(0, Math.floor(((p.depth / model.radiusFm + 1) / 2) * 4)),
            )
          : 0;
        if (p.kind !== kind || b !== bin) continue;
        ctx.moveTo(cx + p.x * scale + marker, cy + p.y * scale);
        ctx.arc(cx + p.x * scale, cy + p.y * scale, marker, 0, TAU);
        count++;
      }
      if (!count) continue;
      ctx.fillStyle = PALETTE[kind][bin];
      ctx.strokeStyle =
        kind === "proton" ? "rgba(254,205,211,.65)" : "rgba(186,230,253,.6)";
      ctx.lineWidth = 0.75;
      ctx.fill();
      ctx.stroke();
    }
  }
  drawNucleusAnimation(ctx, frame, { cx, cy, radius });
  const root = canvas.closest("[data-nucleus-root]");
  const countEl = root?.querySelector("[data-nucleus-count]");
  const status = root?.querySelector("[data-nucleus-status]");
  const zoomNote = root?.querySelector("[data-nucleus-zoom-note]");
  if (zoomNote) zoomNote.hidden = true;
  delete canvas.dataset.nucleusZoom;
  const countText = `${model.z} p (uud) + ${model.n} n (udd) = ${model.a * 3} valence quarks`;
  if (countEl && countEl.textContent !== countText)
    countEl.textContent = countText;
  const note =
    frame.change?.label ??
    (model.omitted ? `representative ${model.shown} of ${model.a}` : "");
  if (status && status.textContent !== note) status.textContent = note;
  canvas.setAttribute(
    "aria-label",
    `Illustrative nucleus: ${model.z} protons and ${model.n} neutrons. Tap a nucleon to zoom in`,
  );
  return {
    ms: performance.now() - started,
    markers: model.shown,
    width: w,
    height: h,
  };
}
