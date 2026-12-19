/**
 * The Experiment_Catalog entry of the Beam_Target scene (subatomic-expansion
 * task 15.14; Req 57.1, 57.2, 57.6, 57.7; design Component 30, OD35, OD36),
 * split from `experimentCatalogSubatomic.js`, which lists it last under the
 * Atoms & nuclei category. Display metadata only.
 *
 * The scene (`scenes.rs` `beam_target`): an empty target zone crossed by a
 * steady collimated thermal-neutron beam (`BEAM_TARGET_BEAM`) from the left
 * edge, one neutron every 15 frames, 200 pm wide. It has no `decayClock`, so
 * the Decay_Speed_Control selects Auto on load (OD19); its
 * Cross_Section_Scale (`crossSection`) is the kernel's 10⁸. The marker
 * marks both illustrative quantities (Req 57.7).
 * @module data/experimentCatalogSubatomicBeam
 */

/** The beam_target entry, without its category (the split file adds it). */
export const BEAM_TARGET_EXPERIMENT = {
  // ΔH depends on what is placed; nothing reacts at load.
  id: 'beam_target',
  name: 'Beam target: put any element in a neutron beam',
  layman: 'Put any element in a neutron beam',
  icon: '🎯',
  equation: 'ᴬX + n → ᴬ⁺¹X + γ',
  dH: '0',
  tags: ['subatomic', 'neutron capture', 'beam', 'beta decay', 'isotopes', 'nuclear'],
  crossSection: { scale: 1e8 },
  marker: {
    text: 'decay clock Auto · cross sections ×10⁸',
    why:
      'Decays run faster than in nature: the decay clock is on Auto, which speeds them up so that ' +
      'the shortest-lived nucleus in the box shows a half-life of about 1 s at 1× speed: the decay ' +
      'times are illustrative; the half-lives are NUBASE2020’s. Neutron capture cross sections are ' +
      '10⁸ times the measured ones (¹⁹⁷Au: 98.65 b, ¹²⁷I: 6.15 b), so that an atom in the beam ' +
      'catches a neutron within seconds: the capture rate is illustrative.',
  },
  desc:
    'An empty box with a steady beam of slow neutrons across it. The neutrons come from the ' +
    'marked block at the left edge of the box, a moderated source that sends one thermal neutron ' +
    '(about 26 meV) every 0.25 s at 1× speed straight to the right, in a beam 0.2 nm wide; the ' +
    'Scene beam toggle under Source stops it. Place any element in the beam: a nucleus that ' +
    'catches a neutron becomes a heavier isotope, and a radioactive one then decays. Gold-197 ' +
    'becomes gold-198, which decays to mercury; iodine-127 becomes iodine-128, which decays to ' +
    'xenon. The decay clock is on Auto, so what the beam makes decays within seconds. Auto speeds ' +
    'up the free neutrons’ decay too, so while such a nucleus is here the beam fades near its ' +
    'source; Decay ×1 brings it back.',
};
