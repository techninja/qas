/**
 * The Energy_Histogram's kinds (subatomic-expansion task 13.18; Req 45.1,
 * 45.5; design Component 26 "Draw"). Pure: one entry per kind code
 * (`PARTICLE_KINDS`), with its glyph, its name, its colour and its line
 * pattern, so a kind differs in pattern as well as colour (WCAG 1.4.1).
 * The colours are the particle sprites' of task 3.13 (`rendererParticles.js`
 * `SPRITES`) and, for photons, the γ gold of the Particle_Palette (its γ
 * band at 100 keV, `particlePalette.js`):
 * - α amber, solid; electrons (β⁻ among them) sky, dashed; positrons pink,
 *   dotted; protons red, dash-dot; neutrons grey, long-dash; photons gold,
 *   a double line.
 * `SHOW_ORDER` is the order of the kind toggles and the legend: α,
 * electrons, positrons, photons, neutrons, protons (Req 45.1).
 * @module sim/radiationHistogramKinds
 */
import { E_GAMMA, photonCss } from '#sim/particlePalette.js';

/**
 * @typedef {{ code: number, key: string, glyph: string, name: string, color: string,
 *   dash: number[], double: boolean }} KindStyle
 */
/** @type {readonly KindStyle[]} by kind code */
// prettier-ignore
export const KIND_STYLES = Object.freeze([
  { code: 0, key: 'photon', glyph: 'γ', name: 'photons', color: photonCss(E_GAMMA), dash: [], double: true },
  { code: 1, key: 'electron', glyph: 'e⁻', name: 'electrons', color: '#38bdf8', dash: [6, 3], double: false },
  { code: 2, key: 'positron', glyph: 'e⁺', name: 'positrons', color: '#f472b6', dash: [1.5, 2.5], double: false },
  { code: 3, key: 'alpha', glyph: 'α', name: 'α particles', color: '#fbbf24', dash: [], double: false },
  { code: 4, key: 'neutron', glyph: 'n', name: 'neutrons', color: '#94a3b8', dash: [12, 4], double: false },
  { code: 5, key: 'proton', glyph: 'p', name: 'protons', color: '#f87171', dash: [6, 3, 1.5, 3], double: false },
].map((k) => Object.freeze(k)));

/** The kind codes in the order of the toggles and the legend. */
export const SHOW_ORDER = Object.freeze([3, 1, 2, 0, 4, 5]);
