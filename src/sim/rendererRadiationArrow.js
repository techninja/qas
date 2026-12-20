/** Draw an arrow from (x, y) along unit (ux, uy), `len` pixels long. */
export function drawRadiationArrow(ctx, x, y, ux, uy, len) {
  const [tx, ty] = [x + ux * len, y + uy * len];
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.moveTo(tx - 6 * ux + 4 * uy, ty - 6 * uy - 4 * ux);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx - 6 * ux - 4 * uy, ty - 6 * uy + 4 * ux);
  ctx.stroke();
}
