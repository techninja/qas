/**
 * The Experiment_HUD's staged badge (subatomic-expansion task 3.16, the task
 * 3.11 and 3.33 findings): a chemistry scene reads "Metastable · Needs Eₐ";
 * the spontaneous-decay scenes read "Radioactive · decays on its own";
 * neutron_activation reads "Neutron activation"; atom_builder its own; no
 * Subatomic_Layer scene keeps the chemistry badge.
 * **Validates: Requirements 23.1, 20.1**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPERIMENT_CATALOG, getExperiment } from '../data/experimentCatalog.js';
import { SUBATOMIC_EXPERIMENTS } from '../data/experimentCatalogSubatomic.js';
import { BADGES, badgeKind, stagedBadge } from './experimentBadge.js';

test('each catalog scene gets the badge of what it does', () => {
  const text = (/** @type {string} */ id) => stagedBadge(getExperiment(id)).text;
  assert.deepEqual(
    ['knallgas_3d', 'tritium_decay', 'decay_chain', 'neutron_activation', 'atom_builder'].map(text),
    [
      'Metastable · Needs Eₐ',
      'Radioactive · decays on its own',
      'Radioactive · decays on its own',
      'Neutron activation',
      'Subatomic · edit in the Inspector',
    ],
  );
  assert.equal(stagedBadge(undefined), BADGES.metastable, 'no entry: the chemistry badge');
  for (const e of SUBATOMIC_EXPERIMENTS)
    assert.notEqual(badgeKind(e), 'metastable', `${e.id}: no activation energy to wait for`);
  const chemistry = EXPERIMENT_CATALOG.filter((e) => !e.tags?.includes('subatomic'));
  assert.ok(chemistry.length > 20 && chemistry.every((e) => badgeKind(e) === 'metastable'));
  for (const b of Object.values(BADGES)) assert.match(`${b.cls} ${b.dot}`, /^bg-\S+ text-\S+ border .*bg-\S+/); // prettier-ignore
});
