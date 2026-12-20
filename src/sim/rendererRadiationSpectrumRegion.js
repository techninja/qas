/** Draw the Spectrometer's in-progress rectangular region. */
export function drawSpectrometerDraft(ctx, spectrum) {
  if (!spectrum) return;
  const [x, y] = [
    Math.min(spectrum.p0.x, spectrum.p.x),
    Math.min(spectrum.p0.y, spectrum.p.y),
  ];
  const [w, h] = [
    Math.abs(spectrum.p.x - spectrum.p0.x),
    Math.abs(spectrum.p.y - spectrum.p0.y),
  ];
  ctx.setLineDash([5, 4]);
  ctx.fillStyle = 'rgb(250 204 21 / 10%)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
}
