/**
 * Experiment_Catalog entries of the Subatomic_Layer scenes (subatomic-expansion
 * Req 20.1; display metadata only, like the other split files). Each id is a
 * Scene_Catalog scene with `subatomic: true` in `wasm-kernel/src/scenes.rs`,
 * so it loads with the layer on and its composition buttons work. Phase B
 * and later add their scenes here.
 *
 * A scene with its own Decay_Clock (task 3.11, `scenes.rs::SCENE_LAYERS`)
 * names it in `decayClock`: the factor `scale` the kernel sets at load, the
 * nuclide whose half-life the card quotes (`halfLife`), and the half-life it
 * shows at speed 1× (`shownS`, 60 frames of 1.5 fs a second). The
 * description says the same in words; the split's test pins all of it to
 * the kernel and the Nuclide_Table. A scene with its own Cross_Section_Scale
 * (task 3.33) names it in `crossSection`. The card shows each factor with
 * an Illustrative_Marker (`marker`: the text and why; the clock since task 3.16).
 * A scene with no `decayClock` loads at the real half-lives and the page
 * selects Auto (OD19): beam_target (task 15.14, `experimentCatalogSubatomicBeam.js`).
 * @module data/experimentCatalogSubatomic
 */
import { ACTIVATION_EXPERIMENTS } from './experimentCatalogSubatomicActivation.js';
import { BEAM_TARGET_EXPERIMENT } from './experimentCatalogSubatomicBeam.js';
import { clockWhy } from './experimentCatalogSubatomicClock.js';
import { FLAME_SODIUM_EXPERIMENT } from './experimentCatalogSubatomicFlame.js';
import { XRAY_TUBE_EXPERIMENT } from './experimentCatalogSubatomicXray.js';

/** Category of the Subatomic_Layer scenes in the Lab_Gallery. */
export const SUBATOMIC_CATEGORY = 'Atoms & nuclei';

export const SUBATOMIC_EXPERIMENTS = [
  {
    // Task 1.14: the composition demo.
    id: 'atom_builder',
    name: 'Atom Builder: protons, neutrons, electrons',
    layman: 'Build atoms from protons and neutrons',
    category: SUBATOMIC_CATEGORY,
    icon: '⚛️',
    equation: '²H + p⁺ → ³He⁺',
    dH: '0',
    tags: ['subatomic', 'isotopes', 'ions', 'nuclear'],
    desc:
      'H₂, a lone H, deuterium (²H), tritium (³H) and a Na⁺–Cl⁻ pair with the subatomic layer on. ' +
      "Select an atom and use the Inspector's p⁺, n⁰ and e⁻ buttons: a proton turns deuterium into " +
      'helium-3, a neutron turns hydrogen into deuterium, an electron neutralises Na⁺.',
  },
  {
    // Task 3.11 (Req 20.2, OD8): the first decay scene. ΔH is −Q, 18.59 keV a decay.
    id: 'tritium_decay',
    name: 'Tritium β⁻ decay in T₂ gas',
    layman: 'Watch tritium decay',
    category: SUBATOMIC_CATEGORY,
    icon: '☢️',
    equation: '³H → ³He⁺ + e⁻ + ν̄',
    dH: '−1794000',
    tags: ['subatomic', 'radioactive', 'beta decay', 'isotopes', 'nuclear'],
    decayClock: {
      scale: 4.32e20,
      nuclide: 'H-3',
      halfLife: '12.32 y',
      shownS: 10,
    },
    marker: { text: 'decay clock ×4.3×10²⁰', why: clockWhy('4.3×10²⁰', 'tritium’s 12.32 years', '10 s') }, // prettier-ignore
    desc:
      '24 T₂ molecules of tritium gas. In each decay one neutron of a tritium nucleus turns into a ' +
      'proton, and an electron and an antineutrino fly off: the atom becomes helium-3 that still ' +
      'holds one electron (³He⁺), and its molecule falls apart. Tritium’s half-life is 12.32 years; ' +
      'the decay clock here runs 4.3×10²⁰ times faster, so half of it is gone in about 10 s at 1× speed.',
  },
  {
    // Task 3.11 (Req 20.2): β⁻, then α in the daughter, and a β⁺ emitter. ΔH is −Q of ²¹⁰Bi → ²⁰⁶Pb.
    id: 'decay_chain',
    name: 'Decay chain ²¹⁰Bi → ²¹⁰Po → ²⁰⁶Pb, with ²²Na β⁺',
    layman: 'A radioactive decay chain',
    category: SUBATOMIC_CATEGORY,
    icon: '☢️',
    equation: '²¹⁰Bi → ²¹⁰Po + e⁻ + ν̄ → ²⁰⁶Pb + α',
    dH: '−633800000',
    tags: [
      'subatomic',
      'radioactive',
      'decay chain',
      'alpha decay',
      'beta decay',
      'positron',
      'nuclear',
    ],
    decayClock: {
      scale: 1.33e19,
      nuclide: 'Po-210',
      halfLife: '138.376 d',
      shownS: 10,
    },
    marker: { text: 'decay clock ×1.3×10¹⁹', why: clockWhy('1.3×10¹⁹', 'polonium’s 138 days', '10 s') }, // prettier-ignore
    desc:
      '16 bismuth-210 and 24 sodium-22 atoms. Bismuth-210 β⁻-decays to polonium-210, which then ' +
      'shoots out an α particle and becomes lead-206, the end of the uranium series. Sodium-22 emits ' +
      'positrons (β⁺) and becomes neon-22. The decay clock runs 1.3×10¹⁹ times faster: polonium’s ' +
      '138-day half-life shows as about 10 s at 1× speed, bismuth’s 5 days as 0.4 s and sodium’s ' +
      '2.6 years as about 70 s.',
  },
  ...ACTIVATION_EXPERIMENTS.map((experiment) => ({
    ...experiment,
    category: SUBATOMIC_CATEGORY,
  })),
  // Task 15.14 (Req 57): the Beam_Target scene, in its own file.
  { ...BEAM_TARGET_EXPERIMENT, category: SUBATOMIC_CATEGORY },
  // Task 5.10 (Req 15.3): the sodium flame-test scene, in its own file.
  { ...FLAME_SODIUM_EXPERIMENT, category: SUBATOMIC_CATEGORY },
  // Task 7.6 (Req 16.4, 16.5): the copper X-ray tube, in its own file.
  { ...XRAY_TUBE_EXPERIMENT, category: SUBATOMIC_CATEGORY },
];
