/**
 * The selectable Tool registry (canvas-first-ui Req 4.3, 4.4, 7.1, 7.2, 28;
 * design §5 and "Force_Cap values"; split from trapTool.js).
 *
 * Grab Tools hold a Trap: a spring constant `k` (kJ/mol/pm²) and a
 * Force_Cap `cap` (kJ/mol/pm; 1 kJ/mol/pm ≈ 1.66 nN through the Avogadro
 * constant):
 * - Optical_Tweezer: cap 0.03 ≈ 50 pN, the piconewton optical-trap regime,
 *   three orders of magnitude below covalent rupture (Req 7.1).
 * - AFM_Tip: cap 1.5 ≈ 2.5 nN, inside the 1–4 nN (0.6–2.4 kJ/mol/pm)
 *   covalent rupture range of Grandbois et al., "How Strong Is a Covalent
 *   Bond?", Science 283, 1727 (1999), doi:10.1126/science.283.5408.1727 (Req 7.2).
 * - Force_Hand (`hand`, task 19.17, Req 27): an unphysical sandbox force,
 *   not an instrument, and the coarse-pointer Device_Default_Tool (Req
 *   28.2). A stiff, critically damped Trap that drags the atom (or the
 *   molecule's centre of mass) nearly 1:1 with the pointer: k = 0.16 gives
 *   ω = √(k/m) = 0.398 fs⁻¹ for ¹H (1.008 u), ω·DT = 0.0996 at the
 *   kernel's DT = 0.25 fs (Req 27.6); `zeta` = 1 sets c = 2·√(k·M) for the
 *   trapped mass at each grab (`trapToolHand.js`, Req 27.7); cap 30 ≈ 50 nN,
 *   above covalent rupture, so it tears bonds (Req 27.5).
 * The force reaches its cap at cap / k from the target: 75 pm for the soft
 * tweezer (about the 298 K thermal spread, so the atom jitters in it), 30 pm
 * for the stiff tip, as in `scripts/parity/replaySession.commands.json`, and
 * about 190 pm for the Force_Hand.
 *
 * The Slingshot (`slingshot`) is a selectable Tool too, but it aims an
 * Impulse and holds no Trap, so `toolOf('slingshot')` is null and
 * `toolDef('slingshot')` is SLINGSHOT_TOOL. The Explore_Tool (`explore`,
 * task 29.1, Req 38.12, 38.13) holds no Trap either: a tap selects and a
 * drag pans the Camera, with no Command (`sandboxFieldExplore.js`). Nor does
 * the Place_Tool (`place`, task 30.1, Req 37.1–37.3): an empty-space tap
 * places the Element_Palette's element through addAtom
 * (`sandboxFieldPlace.js`), anything else is as under Explore. Nor does the
 * Erase_Tool (`erase`, task 30.2, Req 37.4–37.6): a tap on an atom removes it
 * through removeAtom, a second tap on its molecule within the Erase_Window
 * the rest of the molecule (`sandboxFieldErase.js`). Nor do the Radiation
 * Tools (subatomic task 3.13): the Radioactive_Source and the Geiger_Counter
 * (`sandboxFieldRadiation.js`). Every TOOL_IDS value is a valid `ui.tool`.
 * @module sim/trapToolRegistry
 */
import { uiGet } from '#utils/uiPersist.js';

/**
 * `zeta`, a damping ratio, marks a damped grab Tool (the Force_Hand).
 * @typedef {{ id: string, name: string, label: string, k: number, cap: number, zeta?: number }} TrapToolDef
 */
/** @typedef {{ id: string, name: string, label: string }} ToolDef  any selectable Tool */

/** The grab Tools by id (the `ui.tool` value). */
export const TOOLS = Object.freeze({
  tweezer: Object.freeze({
    id: 'tweezer',
    name: 'Optical_Tweezer',
    label: 'Optical tweezer',
    k: 0.0004,
    cap: 0.03,
  }),
  afm: Object.freeze({ id: 'afm', name: 'AFM_Tip', label: 'AFM tip', k: 0.05, cap: 1.5 }),
  hand: Object.freeze({
    id: 'hand',
    name: 'Force_Hand',
    label: 'Force hand',
    k: 0.16,
    cap: 30,
    zeta: 1,
  }),
});

/** The Slingshot Tool id: a drag on an atom aims instead of trapping (Req 8.7, 28.3). */
export const SLINGSHOT = 'slingshot';
/** The Slingshot entry: a selectable Tool with no Trap. @type {Readonly<ToolDef>} */
export const SLINGSHOT_TOOL = Object.freeze({
  id: SLINGSHOT,
  name: 'Slingshot',
  label: 'Slingshot',
});

/** The Explore_Tool id: a tap selects, a one-pointer drag pans (Req 38.12, 38.13). */
export const EXPLORE = 'explore';
/** The Explore_Tool entry: a selectable Tool with no Trap. @type {Readonly<ToolDef>} */
export const EXPLORE_TOOL = Object.freeze({ id: EXPLORE, name: 'Explore_Tool', label: 'Explore' });

/** The Place_Tool id: an empty-space tap places the chosen element (Req 37.1–37.3). */
export const PLACE = 'place';
/** The Place_Tool entry: a selectable Tool with no Trap. @type {Readonly<ToolDef>} */
export const PLACE_TOOL = Object.freeze({ id: PLACE, name: 'Place_Tool', label: 'Place' });

/** The Erase_Tool id: a tap on an atom erases it, a second tap its molecule (Req 37.4–37.6). */
export const ERASE = 'erase';
/** The Erase_Tool entry: a selectable Tool with no Trap. @type {Readonly<ToolDef>} */
export const ERASE_TOOL = Object.freeze({ id: ERASE, name: 'Erase_Tool', label: 'Erase' });

/** The Radioactive_Source id: a tap places an emitter, a drag aims its beam (task 3.13). */
export const SOURCE = 'source';
/** The Geiger_Counter id: a tap places the detector region (task 3.13). */
export const GEIGER = 'geiger';

/** The selectable Tools that hold no Trap, by id. @type {Readonly<Record<string, ToolDef>>} */
const NO_TRAP = Object.freeze({
  [EXPLORE]: EXPLORE_TOOL,
  [SLINGSHOT]: SLINGSHOT_TOOL,
  [PLACE]: PLACE_TOOL,
  [ERASE]: ERASE_TOOL,
  [SOURCE]: Object.freeze({ id: SOURCE, name: 'Radioactive_Source', label: 'Radioactive source' }),
  [GEIGER]: Object.freeze({ id: GEIGER, name: 'Geiger_Counter', label: 'Geiger counter' }),
});

/** Every selectable Tool id in Toolbar order, each a valid persisted `ui.tool`. */
const LATER = [SLINGSHOT, PLACE, ERASE, SOURCE, GEIGER];
export const TOOL_IDS = Object.freeze([EXPLORE, ...Object.keys(TOOLS), ...LATER]);

/**
 * The Tool when no `ui.tool` is persisted and the caller passes no device
 * default; the page passes `deviceDefaultTool` (sandboxFieldTool.js, Req 4.4).
 */
export const DEFAULT_TOOL = 'tweezer';
/** uiPersist record name of the active Tool (`ui.tool`). */
export const TOOL_KEY = 'tool';

/** The grab registry entry for `id`, or null when it is not a grab Tool. @param {unknown} id @returns {TrapToolDef | null} */
export function toolOf(id) {
  return typeof id === 'string' && Object.hasOwn(TOOLS, id)
    ? TOOLS[/** @type {keyof typeof TOOLS} */ (id)]
    : null;
}

/**
 * The entry of any selectable Tool (a grab Tool, the Slingshot, Explore, Place, Erase, or a
 * Radiation Tool), or null.
 * @param {unknown} id @returns {ToolDef | null}
 */
export const toolDef = (id) =>
  typeof id === 'string' && Object.hasOwn(NO_TRAP, id) ? NO_TRAP[id] : toolOf(id);

/**
 * The active Tool id at boot: the persisted `ui.tool` when it is a Tool id
 * (it overrides the device default, Req 28.6), else `fallback`. A stored
 * value that is not a Tool id warns (uiGet warns for a corrupt record) and
 * uses `fallback`.
 * @param {import('#utils/uiPersist.js').UiStorage | null | undefined} storage  undefined: local storage
 * @param {string} fallback  a TOOL_IDS id
 * @returns {string}
 */
export function restoreToolId(storage, fallback) {
  const stored = uiGet(TOOL_KEY, '', storage); // '' when absent or corrupt
  if (stored === '') return fallback;
  if (toolDef(stored)) return stored;
  console.warn(`[trapTool] ui.tool ${JSON.stringify(stored)} is not a Tool; using ${fallback}`);
  return fallback;
}
