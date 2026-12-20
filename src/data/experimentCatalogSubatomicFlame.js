/** Sodium flame-test Experiment_Catalog entry (subatomic task 5.10, Req 15.3). */
export const FLAME_SODIUM_EXPERIMENT = Object.freeze({
  id: 'flame_sodium',
  name: 'Sodium flame emission at 589 nm',
  layman: 'See sodium’s orange-yellow flame light',
  icon: '🔥',
  equation: 'Na* → Na + hν (589 nm)',
  dH: '0',
  tags: ['subatomic', 'spectrum', 'sodium', 'flame test', 'thermal'],
  thermalExcitation: true,
  marker: {
    text: 'thermal excitation rate illustrative',
    why:
      'The sodium D-line wavelengths are sourced spectra; the collision probability is illustrative so the glow appears on sandbox time scales.',
  },
  desc:
    'A hot gas of 64 neutral sodium-23 atoms at 3000 K. Collisions excite the atoms and they emit the sodium D doublet at 588.9950 and 589.5924 nm. Open Radiation → Spectrum, or use the Spectrometer on a region, to see the line. The line wavelengths are sourced; the collision rate is illustrative.',
});
