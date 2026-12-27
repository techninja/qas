/**
 * Experiment hooks — one plain-language hook per Experiment_Catalog id.
 * Used by the Lab_Picker card and the Experiment_Details.
 * A missing hook falls back to the first sentence of the entry's description.
 *
 * Design Component 5 / guided-labs task 1.9.
 * @module data/experimentHooks
 */

/** @type {Record<string, string>} */
export const EXPERIMENT_HOOKS = {
  water_sphere:        'A tiny droplet of water molecules in motion',
  water_cluster:       'A small cluster of water molecules held by hydrogen bonds',
  hf_water:            'Hydrofluoric acid dissolving into water',
  h2_f2:               'Hydrogen and fluorine react explosively',
  nacl_water:          'Salt dissolving into its ions in water',
  isotope_ch4:         'Methane with a heavy deuterium isotope',
  knallgas:            'Hydrogen and oxygen explode into water with a spark',
  methane_burn:        'Natural gas burning in oxygen',
  neutralization:      'Hydrochloric acid meets lye and makes salt water',
  sodium_water:        'Sodium metal reacts violently with water',
  peroxide_decomp:     'Hydrogen peroxide breaks down into water and oxygen',
  argon_water:         'Noble gas argon clustering around water molecules',
  argon_cluster:       'Argon atoms clustering at cryogenic temperatures',
  water_liquid:        'Liquid water at room temperature',
  knallgas_3d:         'Oxyhydrogen explosion in three dimensions',
  knallgas_3d_ign:     'Oxyhydrogen with a timed ignition spark',
  methane_burn_3d:     'Methane combustion in three dimensions',
  h2_cl2:              'Hydrogen and chlorine react in a chain reaction',
  neutralization_3d:   'Acid-base neutralization in three dimensions',
  nacl_dissolve_3d:    'Salt crystal dissolving in water',
  caf2_precipitate:    'Calcium fluoride precipitating from solution',
  caf2_control:        'Calcium fluoride control scene',
  peroxide_hot_3d:     'Hydrogen peroxide decomposing at high temperature',
  ozone:               'Ozone forming from oxygen atoms',
  ammonia_gas:         'Ammonia gas molecules in motion',
  n2_h2:               'Nitrogen and hydrogen combining into ammonia',
  argon_liquid:        'Liquid argon at cryogenic temperature',
  argon_phase:         'Argon undergoing a phase transition',
  water_vapor:         'Water vapour condensing into droplets',
  mol_h2o:             'A single water molecule',
  mol_hf:              'A single hydrogen fluoride molecule',
  mol_hcl:             'A single hydrogen chloride molecule',
  mol_nh3:             'A single ammonia molecule',
  mol_nacl:            'A single sodium chloride ion pair',
  water_dimer:         'Two water molecules held by a hydrogen bond',
  nacl_crystal:        'A sodium chloride crystal lattice',
  oil_water:           'Oil and water separating into layers',
  nh3_hcl:             'Ammonia and hydrogen chloride forming ammonium chloride',
  atom_builder:        'Build any atom by adding protons, neutrons and electrons',
  tritium_decay:       'Tritium atoms undergoing beta decay into helium-3',
  decay_chain:         'A radioactive decay chain through several elements',
  neutron_activation:  'Iodine atoms capturing neutrons and transmuting to xenon',
  superheavy_chain:    'A superheavy nucleus decaying through an alpha chain',
  beam_target:         'A particle beam crossing an empty target zone',
  flame_sodium:        'Sodium burning in a flame',
  xray_tube:           'An X-ray tube producing bremsstrahlung and characteristic lines',
};

/**
 * The hook for a catalog id, or the first sentence of `desc` as a fallback.
 * @param {string} id
 * @param {string} [desc]
 * @returns {string}
 */
export function hookFor(id, desc = '') {
  return EXPERIMENT_HOOKS[id] ?? desc.split(/[.!?]/)[0].trim();
}
