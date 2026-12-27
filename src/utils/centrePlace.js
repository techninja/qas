/**
 * The Centre_Place point (canvas-first-ui task 34.1; Req 43.8, 43.9; design
 * §36; Property 54), pure: the Free_Point nearest the Fit_Rect centre, so
 * the Element_Palette can add an atom from the keyboard alone.
 *
 * Candidates are visited in a fixed order (`centreCandidates`): the Fit_Rect
 * centre, then ring k = 1, 2, … of radius k·`step` with 6k evenly spaced
 * points, starting at angle 0 (right of the centre) and turning
 * counter-clockwise as drawn (canvas y grows downwards, so the point at
 * angle θ is (cx + r·cos θ, cy − r·sin θ)). The rings stop once one lies
 * wholly outside the Fit_Rect, that is once k·step passes the centre's
 * distance to a corner. Candidates outside the Fit_Rect (its edges count as
 * inside) are skipped. With `step` the pick radius, successive placements
 * sit about one pick radius apart. The visit costs about 3·(R / step)²
 * calls of `isFree` for a full view, R the half-diagonal.
 * @module utils/centrePlace
 */

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect canvas px */
/** @typedef {{ x: number, y: number }} Pt canvas px */

/** True for a rect with finite fields and a positive size. @param {Rect | null | undefined} r */
const usable = (r) => !!r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;

/** True when `p` lies in `r`, edges included. @param {Rect} r @param {Pt} p */
export const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/**
 * The candidates inside `rect` in visiting order: the centre, then the
 * rings outward. Only the centre when `step` is not a positive finite
 * number; nothing for an unusable rect.
 * @param {Rect} rect @param {number} step
 * @returns {Generator<Pt>}
 */
export function* centreCandidates(rect, step) {
  if (!usable(rect)) return;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  yield { x: cx, y: cy };
  if (!(Number.isFinite(step) && step > 0)) return;
  const reach = Math.hypot(rect.w / 2, rect.h / 2);
  for (let k = 1; k * step <= reach; k++) {
    const r = k * step;
    const n = 6 * k;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      const p = { x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) };
      if (inRect(rect, p)) yield p;
    }
  }
}

/**
 * The first candidate `isFree` accepts: the Fit_Rect centre when it is free,
 * else the nearest free ring point in visiting order; null when no
 * candidate inside the Fit_Rect is free.
 * @param {Rect} rect - The Fit_Rect, canvas px.
 * @param {(p: Pt) => boolean} isFree - True for a Free_Point.
 * @param {number} step - The ring spacing, canvas px (the pick radius).
 * @returns {Pt | null}
 */
export function centrePlacePoint(rect, isFree, step) {
  for (const p of centreCandidates(rect, step)) if (isFree(p)) return p;
  return null;
}
