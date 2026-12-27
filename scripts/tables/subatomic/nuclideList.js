/**
 * The committed Nuclides (Req 7.7: only what a scene, a tool or a validation
 * target uses, plus decay daughters) and why each is in the table.
 * @module scripts/tables/subatomic/nuclideList
 */
/** Z of the Element_Table elements, kernel index order (`layout::EL_SYMS`). */
export const ELEMENT_Z = [
  1, 6, 7, 8, 9, 11, 12, 15, 16, 17, 18, 19, 20, 26, 35, 53, 2, 3, 4, 5, 10,
];
/** Element symbols by Z for every Z the table covers. */
export const SYMBOL = {
  1: 'H',
  2: 'He',
  3: 'Li',
  4: 'Be',
  5: 'B',
  6: 'C',
  7: 'N',
  8: 'O',
  9: 'F',
  10: 'Ne',
  11: 'Na',
  12: 'Mg',
  15: 'P',
  16: 'S',
  17: 'Cl',
  18: 'Ar',
  19: 'K',
  20: 'Ca',
  26: 'Fe',
  35: 'Br',
  52: 'Te',
  53: 'I',
  54: 'Xe',
  82: 'Pb',
  84: 'Po',
};
/**
 * Every stable isotope (NUBASE2020 `stbl`) of an Element_Table element is
 * committed: Natural_Mode takes the most abundant one (Req 2.3, glossary),
 * and the Composition_API add/remove-neutron operations (Req 3.1, 3.6, the
 * Inspector buttons of Req 5.4) step between them.
 */
export const STABLE_USE =
  'stable isotope of an Element_Table element (Natural_Mode, Composition_API)';
/** Radioactive Nuclides with the scene, tool or target that uses each. */
export const RADIOACTIVE = [
  { id: 'H-3', use: 'tritium_decay scene, T → ³He + e⁻ + ν̄ (Req 20.2, OD8); ²H + n' },
  {
    id: 'Be-8',
    use: 'α emitter inside the element set (⁸Be → 2 ⁴He), in no scene (decay_chain uses ²¹⁰Po, task 3.11); ⁹Be − n',
  },
  {
    id: 'C-14',
    use: 'β⁻ emitter, in no scene (decay_chain uses ²¹⁰Bi, task 3.11); ¹³C + n',
  },
  {
    id: 'Na-22',
    use: 'decay_chain β⁺/EC emitter and the 511 keV annihilation Target_Test source (Req 22.6); ²³Na − n',
  },
  { id: 'Na-24', use: 'neutron activation ²³Na + n (Composition_API); IT daughter of ²⁴ᵐNa' },
  { id: 'Na-24m', use: 'isomeric γ transition (Req 8.2, 8.7)' },
  {
    id: 'K-40',
    use: 'natural radioactivity with β⁻ / EC / β⁺ branching (Req 8.3); Radioactive_Source tool; ³⁹K + n',
  },
  { id: 'Po-210', use: 'decay_chain α emitter and Radioactive_Source tool (Req 8.4, 17.4)' },
  {
    id: 'I-128',
    use: 'neutron_activation scene: ¹²⁷I + n → ¹²⁸I, β⁻ to ¹²⁸Xe and β⁺/EC to ¹²⁸Te (Req 31.6, 33.4)',
  },
];
/** Stable daughters outside the Element_Table elements. */
export const EXTRA_STABLE = [
  { id: 'Pb-206', use: 'α daughter of ²¹⁰Po (Unsupported_Fallback element, Req 4)' },
  { id: 'Xe-128', use: 'neutron_activation scene (Unsupported_Fallback element, Req 4)' },
];
/**
 * Daughters whose every decay mode is one the Decay_Engine does not model
 * (`entry.js::UNMODELLED`): listed with their NUBASE2020 half-life and those
 * modes, and no Detailed_Tier mode. ¹²⁸Te decays only by 2β⁻ with t½ 2.25 Yy
 * (2.2·10²⁴ y), so it does not decay at any Decay_Clock factor a scene uses.
 */
export const UNMODELLED = [
  { id: 'Te-128', use: 'neutron_activation scene (Unsupported_Fallback element, Req 4)' },
];
/**
 * Entries added after the first 57 (task 3.33). They follow the others in
 * their own (Z, A) order, so no earlier entry moves in `nuclides.inc` or the
 * Full_Tier link (`FULL_TO_DETAILED`).
 */
export const APPENDED = new Set(['Te-128', 'I-128', 'Xe-128']);
/** `Na-24m` → { sym: 'Na', a: 24, isomer: 1 }. @param {string} id */
export function parseId(id) {
  const m = id.match(/^([A-Z][a-z]?)-(\d+)(m?)$/);
  if (!m) throw new Error(`bad nuclide id ${id}`);
  return { sym: m[1], a: Number(m[2]), isomer: m[3] ? 1 : 0 };
}
/** Z of a symbol. @param {string} sym */
export const zOf = (sym) => Number(Object.keys(SYMBOL).find((z) => SYMBOL[z] === sym));
/** Nuclide id. @param {number} z @param {number} a @param {number} [isomer] */
export const idOf = (z, a, isomer = 0) => `${SYMBOL[z]}-${a}${isomer ? 'm' : ''}`;
