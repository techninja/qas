/**
 * `<audio-mixer>` text (split from audioMixerTemplate.js, which re-exports
 * it): the row labels and tooltips of the master and each Mixer_Channel, the
 * Consonance_Scale labels, and the hint above the faders.
 * @module components/molecules/audio-mixer/audioMixerLabels
 */

/** Row labels: the master, then each Mixer_Channel. */
export const LEVEL_LABELS = Object.freeze({
  master: 'Master',
  pad: 'Pad',
  formed: 'Formed',
  broken: 'Broken',
  clicks: 'Clicks',
  strum: 'Strum',
  cue: 'Cue',
  noise: 'Noise',
  geiger: 'Geiger',
  radiation: 'Radiation',
  tool: 'Tools',
});
/** What each row's source is (its tooltip). */
export const LEVEL_TITLES = Object.freeze({
  master: 'Master level, times the temperature swell',
  pad: 'Element chord pad: the ambient bed of the elements present',
  formed: 'Bond formed notes',
  broken: 'Bond broken notes',
  clicks: 'Collision clicks',
  strum: 'Strums of busy regions',
  cue: 'Reaction cue swell',
  noise: 'Filtered-noise texture (off by default)',
  geiger: 'Geiger counter: one tick per particle the detector counts',
  radiation:
    'Radiation: a sound for each particle by kind and energy, each decay and each change of element',
  tool: 'Your tools: grab and release ticks, the tether hum, the slingshot swoop, place and erase',
});
/** Consonance_Scale labels, in `SCALES` order. */
export const SCALE_LABELS = Object.freeze({
  pentatonic: 'Major pentatonic',
  minorPentatonic: 'Minor pentatonic',
  major: 'Major',
  minor: 'Natural minor',
  dorian: 'Dorian',
  lydian: 'Lydian',
});
/** The hint above the faders. */
export const MIXER_HINT =
  "Audio starts off on every load: the toolbar's speaker button turns it on and off.";
