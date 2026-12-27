/** Nucleon zoom model, hit testing, and canvas view (task 15.20; Req 61). */
const TAU = Math.PI * 2;
const COLOURS = [
  { name: 'red', fill: '#ef4444' },
  { name: 'green', fill: '#22c55e' },
  { name: 'blue', fill: '#3b82f6' },
];
/** The teaching model for one proton or neutron. */
export function nucleonZoomModel(kind) {
  const type = kind === 'neutron' ? 'neutron' : 'proton';
  const flavours = type === 'proton' ? ['u', 'u', 'd'] : ['u', 'd', 'd'];
  return {
    kind: type,
    content: flavours.join(''),
    valence: flavours.map((flavour, i) => ({ flavour, colour: COLOURS[i].name })),
    sea: ['u', 'd'].map((flavour) => ({
      flavour,
      quark: { flavour, anti: false },
      antiquark: { flavour, anti: true },
    })),
  };
}

/** Reduced_Motion fixes every moving phase. */
export const nucleonZoomPhase = (now, reduced) => (reduced ? 0.35 : now * 0.001);

/** Project a packed nucleon into one canvas's client coordinates. */
export function nucleonCanvasPoint(canvas, layout, point) {
  const box = canvas.getBoundingClientRect();
  const [w, h] = [Math.max(1, box.width || 280), Math.max(1, box.height || 160)];
  const radius = Math.max(1, Math.min(w * 0.4, h * 0.38));
  const scale = layout.radiusFm ? radius / layout.radiusFm : 0;
  return {
    x: box.left + w / 2 + point.x * scale,
    y: box.top + h / 2 + 4 + point.y * scale,
    radius: Math.min(11, Math.max(3.1, scale * 0.52)),
  };
}

/** Front-most nucleon hit by a tap, or null. */
export function nucleonAtPoint(canvas, layout, clientX, clientY) {
  for (let i = layout.nucleons.length - 1; i >= 0; i--) {
    const point = layout.nucleons[i];
    const screen = nucleonCanvasPoint(canvas, layout, point);
    if (Math.hypot(clientX - screen.x, clientY - screen.y) <= screen.radius + 5) return point;
  }
  return null;
}

const circle = (ctx, x, y, radius, fill) => {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
};

function fit(canvas) {
  const box = canvas.getBoundingClientRect();
  const [w, h] = [Math.max(1, box.width || 280), Math.max(1, box.height || 160)];
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const [bw, bh] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (canvas.width !== bw || canvas.height !== bh) [canvas.width, canvas.height] = [bw, bh];
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawFlux(ctx, points, phase, reduced) {
  ctx.strokeStyle = 'rgba(250,204,21,.75)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([4, 5]);
  ctx.lineDashOffset = reduced ? 0 : -phase * 10;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const [a, b] = [points[i], points[(i + 1) % 3]];
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 7, b.x, b.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawSea(ctx, model, cx, cy, radius, phase, reduced) {
  model.sea.forEach((pair, i) => {
    const angle = i * Math.PI + phase * (i ? -0.7 : 0.8);
    const alpha = reduced ? 0.62 : Math.max(0, Math.sin(phase * 2.4 + i * 2)) * 0.8;
    const [x, y] = [cx + Math.cos(angle) * radius * 0.82, cy + Math.sin(angle) * radius * 0.45];
    ctx.globalAlpha = alpha;
    circle(ctx, x - 8, y, 6, pair.flavour === 'u' ? '#fb7185' : '#38bdf8');
    circle(ctx, x + 8, y, 6, pair.flavour === 'u' ? '#fecdd3' : '#bae6fd');
    ctx.fillStyle = '#020617';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pair.flavour, x - 8, y + 3);
    ctx.fillText(`${pair.flavour}̄`, x + 8, y + 3);
  });
  ctx.globalAlpha = 1;
}

/** Draw one zoom frame and expose its content to the surrounding view. */
export function drawNucleonZoom(canvas, kind, now, reduced) {
  const started = performance.now();
  const model = nucleonZoomModel(kind);
  const { ctx, w, h } = fit(canvas);
  const [cx, cy, radius] = [w / 2, h * 0.49, Math.min(w, h) * 0.3];
  const phase = nucleonZoomPhase(now, reduced);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius * 1.35);
  glow.addColorStop(0, 'rgba(79,70,229,.35)');
  glow.addColorStop(1, 'rgba(2,6,23,0)');
  circle(ctx, cx, cy, radius * 1.35, glow);
  const points = model.valence.map((quark, i) => {
    const angle = -Math.PI / 2 + (i * TAU) / 3 + (reduced ? 0 : Math.sin(phase + i) * 0.035);
    return {
      ...quark,
      x: cx + Math.cos(angle) * radius * 0.58,
      y: cy + Math.sin(angle) * radius * 0.58,
    };
  });
  drawFlux(ctx, points, phase, reduced);
  drawSea(ctx, model, cx, cy, radius, phase, reduced);
  points.forEach((quark, i) => {
    circle(ctx, quark.x, quark.y, Math.max(13, radius * 0.2), COLOURS[i].fill);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(quark.flavour, quark.x, quark.y + 5);
    ctx.font = '8px monospace';
    ctx.fillText(quark.colour, quark.x, quark.y + Math.max(23, radius * 0.3));
  });
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${model.kind} · ${model.content}`, 10, 17);
  const root = canvas.closest('[data-nucleus-root]');
  const status = root?.querySelector('[data-nucleus-status]');
  const note = root?.querySelector('[data-nucleus-zoom-note]');
  if (status) status.textContent = `${model.kind} · ${model.content}`;
  if (note) note.hidden = false;
  canvas.dataset.nucleusZoom = model.kind;
  canvas.setAttribute(
    'aria-label',
    `Illustrative ${model.kind}: valence quarks ${model.content}, gluon flux, and neutral sea-quark pairs`,
  );
  return { ms: performance.now() - started, markers: 3, model };
}
