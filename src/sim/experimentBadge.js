/**
 * The Experiment_HUD's state badge for a staged scene before its reaction
 * (subatomic-expansion task 3.16, the task 3.11 and 3.33 findings). A
 * chemistry scene waits for its activation energy: "Metastable · Needs Eₐ".
 * A Subatomic_Layer scene needs none, so the badge says what it does:
 * - neutron capture (`crossSection` or the "neutron capture" tag): "Neutron activation";
 * - a radioactive scene (`decayClock` or the "radioactive" tag): "Radioactive · decays on its own";
 * - another layer-on scene (atom_builder): "Subatomic · edit in the Inspector".
 * Each has its classes and the status dot's. Pure, from the catalog entry.
 * @module sim/experimentBadge
 */

/** @typedef {{ text: string, cls: string, dot: string }} Badge */

const AMBER = 'bg-amber-500/20 text-amber-300 border border-amber-500/40';
const RADIATION = 'bg-yellow-400/15 text-yellow-300 border border-yellow-400/40';
const SKY = 'bg-sky-500/15 text-sky-300 border border-sky-500/40';

/** The badges by kind. */
export const BADGES = Object.freeze({
  metastable: { text: 'Metastable · Needs Eₐ', cls: AMBER, dot: 'bg-amber-400 animate-ping' },
  activation: { text: 'Neutron activation', cls: RADIATION, dot: 'bg-yellow-400 animate-ping' },
  radioactive: {
    ...{ text: 'Radioactive · decays on its own', cls: RADIATION },
    dot: 'bg-yellow-400 animate-ping',
  },
  subatomic: { text: 'Subatomic · edit in the Inspector', cls: SKY, dot: 'bg-sky-400' },
});

/**
 * The badge kind of a catalog entry (null or unknown: a chemistry scene).
 * @param {{ tags?: string[], decayClock?: object, crossSection?: object } | null | undefined} e
 * @returns {keyof typeof BADGES}
 */
export function badgeKind(e) {
  const tags = e?.tags ?? [];
  if (e?.crossSection || tags.includes('neutron capture')) return 'activation';
  if (e?.decayClock || tags.includes('radioactive')) return 'radioactive';
  return tags.includes('subatomic') ? 'subatomic' : 'metastable';
}

/** The staged badge of a catalog entry. @param {Parameters<typeof badgeKind>[0]} e @returns {Badge} */
export const stagedBadge = (e) => BADGES[badgeKind(e)];
