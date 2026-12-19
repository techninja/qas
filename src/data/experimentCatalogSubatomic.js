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
import { BEAM_TARGET_EXPERIMENT } from './experimentCatalogSubatomicBeam.js';

/** Category of the Subatomic_Layer scenes in the Lab_Gallery. */
export const SUBATOMIC_CATEGORY = 'Atoms & nuclei';

/** Why a scene's Decay_Clock is an Illustrative_Marker quantity (task 3.16). */
const clockWhy = (
  /** @type {string} */ s,
  /** @type {string} */ real,
  /** @type {string} */ shown,
) =>
  `Decays run ${s} times faster than in nature (the decay clock), so ${real} half-life shows as ` +
  `about ${shown} at 1× speed: the decay times are illustrative; the half-lives are NUBASE2020’s.`;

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
    decayClock: { scale: 4.32e20, nuclide: 'H-3', halfLife: '12.32 y', shownS: 10 },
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
    decayClock: { scale: 1.33e19, nuclide: 'Po-210', halfLife: '138.376 d', shownS: 10 },
    marker: { text: 'decay clock ×1.3×10¹⁹', why: clockWhy('1.3×10¹⁹', 'polonium’s 138 days', '10 s') }, // prettier-ignore
    desc:
      '16 bismuth-210 and 24 sodium-22 atoms. Bismuth-210 β⁻-decays to polonium-210, which then ' +
      'shoots out an α particle and becomes lead-206, the end of the uranium series. Sodium-22 emits ' +
      'positrons (β⁺) and becomes neon-22. The decay clock runs 1.3×10¹⁹ times faster: polonium’s ' +
      '138-day half-life shows as about 10 s at 1× speed, bismuth’s 5 days as 0.4 s and sodium’s ' +
      '2.6 years as about 70 s.',
  },
  {
    // Task 3.33 (Req 33.4): capture, Szilard–Chalmers recoil and decay. ΔH is
    // −(S_n + Q_β⁻), 6826.13 + 2122.50 keV a capture and decay.
    id: 'neutron_activation',
    name: 'Neutron activation: ¹²⁷I + n → ¹²⁸I → ¹²⁸Xe',
    layman: 'Make iodine radioactive with neutrons',
    category: SUBATOMIC_CATEGORY,
    icon: '☢️',
    equation: '¹²⁷I + n → ¹²⁸I + γ → ¹²⁸Xe⁺ + e⁻ + ν̄',
    dH: '−863400000',
    tags: ['subatomic', 'radioactive', 'neutron capture', 'beta decay', 'isotopes', 'nuclear'],
    decayClock: { scale: 3.33e15, nuclide: 'I-128', halfLife: '24.99 m', shownS: 5 },
    crossSection: { scale: 1e8 },
    marker: {
      text: 'decay clock ×3.3×10¹⁵ · cross sections ×10⁸',
      why:
        `${clockWhy('3.3×10¹⁵', 'iodine-128’s 25 minutes', '5 s')} ` +
        'Neutron capture cross sections are 10⁸ times the measured ones (¹²⁷I: 6.15 b), so that ' +
        'captures happen within seconds in a box a few nanometres wide: the capture rate is illustrative.',
    },
    desc:
      'Iodine molecules (I₂) and a source of slow neutrons on the left. The neutrons come from the ' +
      'marked block at the left edge of the box, a moderated source that sends out one thermal ' +
      'neutron (about 26 meV) every 0.75 s at 1× speed, in any direction; the Scene beam toggle ' +
      'under Source stops it. When an iodine-127 nucleus ' +
      'catches a neutron it becomes iodine-128 and flashes γ rays, whose kick throws the atom out of ' +
      'its molecule. Iodine-128 is radioactive: it shoots out an electron and becomes xenon, or now ' +
      'and then (7 %) takes in an electron and becomes tellurium. Its half-life is 25 minutes; the ' +
      'decay clock runs 3.3×10¹⁵ times faster, so half of it is gone in about 5 s at 1× speed.',
  },
  {
    // Task 13.7 (Req 43.5, 43.6, OD23): three α steps, then ²⁸²Cn, whose fission is not
    // modelled. ΔH is −Q of the three steps, 33 219.2 keV (AME2020).
    id: 'superheavy_chain',
    name: 'Superheavy α chain ²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl → ²⁸²Cn',
    layman: 'Watch the heaviest element decay',
    category: SUBATOMIC_CATEGORY,
    icon: '☢️',
    equation: '²⁹⁴Og → ²⁹⁰Lv + α → ²⁸⁶Fl + 2α → ²⁸²Cn + 3α',
    dH: '−3205200000',
    tags: ['subatomic', 'radioactive', 'alpha decay', 'decay chain', 'superheavy', 'nuclear'],
    decayClock: { scale: 1.44e11, nuclide: 'Fl-286', halfLife: '130 ms', shownS: 10 },
    marker: { text: 'decay clock ×1.4×10¹¹', why: clockWhy('1.4×10¹¹', 'flerovium-286’s 130 ms', '10 s') }, // prettier-ignore
    desc:
      '12 atoms of oganesson-294, the heaviest element known. Each shoots out an α particle and ' +
      'becomes livermorium-290, then flerovium-286, then copernicium-282. About five ²⁹⁴Og atoms ' +
      'have ever been observed, so these twelve are a thought experiment. In nature the chain ends ' +
      'when ²⁸⁶Fl or ²⁸²Cn splits by fission. Fission is not modelled here, so ²⁸²Cn stays. The ' +
      'simulation runs far slower than real time, and the decay clock runs 1.4×10¹¹ times faster: ' +
      'flerovium’s 130 ms half-life shows as about 10 s at 1× speed, livermorium’s 9 ms as 0.7 s ' +
      'and oganesson’s 0.7 ms as a twentieth of a second.',
  },
  // Task 15.14 (Req 57): the Beam_Target scene, in its own file.
  { ...BEAM_TARGET_EXPERIMENT, category: SUBATOMIC_CATEGORY },
];
