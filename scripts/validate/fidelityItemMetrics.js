/** Item-specific metric families used by Fidelity_Report generation. */
import { tableMetrics } from './fidelityTable.js';
import { lepsMetrics } from './fidelityLeps.js';
import { soMetrics } from './fidelitySo.js';
import { hbMetrics } from './fidelityHb.js';

export async function itemMetrics(canonical, presets, doc, run) {
  if (canonical === 'bond_table') return tableMetrics(presets, doc);
  if (canonical === 'leps') return lepsMetrics(presets, run);
  if (canonical === 'so') return soMetrics(presets, run);
  if (canonical === 'hb') return hbMetrics(presets, run);
  return [];
}
