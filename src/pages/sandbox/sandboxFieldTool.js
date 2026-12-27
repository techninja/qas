/**
 * Device-default Tool (canvas-first-ui task 19.5; Req 4.4, 28; design §19).
 *
 * The Primary_Pointer is read once at boot through `matchMedia('(pointer:
 * fine)')`: a fine pointer (a desktop mouse or stylus) defaults to the
 * Slingshot, so a click-and-drag on an atom aims; a coarse one (touch, a
 * tablet) defaults to the Force_Hand, so a touch-and-drag moves the atom.
 * The same reading decides whether a long press under a grab Tool enters
 * the Slingshot: only where the Primary_Pointer is coarse (Req 28.5); on a
 * fine pointer the Slingshot Tool and the secondary-button drag aim, and a
 * press held still before a drag stays a grab. These are device-level
 * choices: no Tool behaviour branches on an event's `pointerType` (Req 28.7).
 * A persisted `ui.tool` overrides the default (`restoreToolId`, trapTool.js).
 *
 * When `matchMedia` is missing, throws, or returns no boolean `matches`
 * (old or headless environments), the pointer counts as fine, with a warning.
 * @module pages/sandbox/sandboxFieldTool
 */

/** The media query of a fine Primary_Pointer. */
export const FINE_POINTER_QUERY = '(pointer: fine)';

/** @typedef {(query: string) => { matches: boolean }} MatchMediaFn */

/** The page's `matchMedia`, bound to the window, or undefined. @returns {MatchMediaFn | undefined} */
export function pageMatchMedia() {
  const mm = globalThis.matchMedia;
  return typeof mm === 'function' ? mm.bind(globalThis) : undefined;
}

/**
 * Whether the Primary_Pointer is fine.
 * @param {MatchMediaFn | undefined | null} matchMediaFn
 * @returns {boolean} true for fine, and when matchMedia cannot answer
 */
export function primaryPointerFine(matchMediaFn) {
  const fallback = (/** @type {string} */ why) => {
    console.warn(`[sandboxFieldTool] ${why}; the Primary_Pointer counts as fine`);
    return true;
  };
  if (typeof matchMediaFn !== 'function') return fallback('matchMedia is unavailable');
  try {
    const matches = matchMediaFn(FINE_POINTER_QUERY)?.matches;
    return typeof matches === 'boolean' ? matches : fallback('matchMedia gave no answer');
  } catch (e) {
    return fallback(`matchMedia threw (${e instanceof Error ? e.message : e})`);
  }
}

/** The Device_Default_Tool for a fine (true) or coarse (false) Primary_Pointer. @param {boolean} fine */
export const toolForPointer = (fine) => (fine ? 'slingshot' : 'hand');

/**
 * The Device_Default_Tool: `slingshot` where `(pointer: fine)` matches,
 * `hand` (the Force_Hand) otherwise (Req 28.1, 28.2).
 * @param {MatchMediaFn | undefined | null} matchMediaFn
 * @returns {'slingshot' | 'hand'}
 */
export const deviceDefaultTool = (matchMediaFn) => toolForPointer(primaryPointerFine(matchMediaFn));

/**
 * The device's pointer profile, read once: whether the Primary_Pointer is
 * fine, its Device_Default_Tool, and whether a long press under a grab Tool
 * aims (coarse only, Req 28.5).
 * @param {MatchMediaFn | undefined | null} matchMediaFn
 */
export function pointerProfile(matchMediaFn) {
  const fine = primaryPointerFine(matchMediaFn);
  return { fine, tool: toolForPointer(fine), longPressAim: !fine };
}

/** @type {ReturnType<typeof pointerProfile> | null} */
let profile = null;
/**
 * The page's pointer profile, read once at boot (Req 28.7); re-exported by
 * sandboxFieldPointer.js. Here, beside `pointerProfile`, so the
 * Element_Palette's hint reads it without importing the pointer binding.
 */
export const devicePointer = () => (profile ??= pointerProfile(pageMatchMedia()));
