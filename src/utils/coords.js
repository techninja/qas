/**
 * Coordinate conversion — pm (physics) ↔ px (screen).
 * All physics works in pm. Renderers call sx()/sy() to get screen coords.
 * @module utils/coords
 */

import SimState from '#store/SimState.js';

/** pm → screen px */
export const sx = (pm) => pm * SimState.pxPerPm;
export const sy = (pm) => pm * SimState.pxPerPm;

/** screen px → pm */
export const pxToPm = (px) => px / SimState.pxPerPm;

/** Canvas width/height in pm */
export const canvasWidthPm = (canvas) => canvas.width / SimState.pxPerPm;
export const canvasHeightPm = (canvas) => canvas.height / SimState.pxPerPm;
