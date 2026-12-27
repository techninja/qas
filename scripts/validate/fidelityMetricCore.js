/** Core water geometry and transport Fidelity_Report metrics. */
import {
  bondAngles,
  bondLengths,
  diffusionInitFinal,
  FRAME_FS,
  rdf,
  rdfFirstPeak,
} from './metrics.js';
import { BLOCKS, BOXES, finals, meanOf } from './fidelityScenes.js';

/** @typedef {Record<string, any>} Row */
const box = /** @type {[number, number, number]} */ (BOXES.water_liquid);
/** @type {Record<string, { id: string, ref: string, block: keyof typeof BLOCKS, compute: (rows: Row[]) => number | null }>} */
export const CORE_METRICS = {
  'h2o.r_oh': {
    id: 'h2o.r_oh',
    ref: 'h2o.r_oh',
    block: 'water',
    compute: (rows) =>
      meanOf(finals(rows).flatMap((f) => bondLengths(f.atoms, f.bonds, 'H', 'O', box))),
  },
  'h2o.theta_hoh': {
    id: 'h2o.theta_hoh',
    ref: 'h2o.theta_hoh',
    block: 'water',
    compute: (rows) =>
      meanOf(finals(rows).flatMap((f) => bondAngles(f.atoms, f.bonds, 'O', 'H', box))),
  },
  'water.rdf_oo_peak': {
    id: 'water.rdf_oo_peak',
    ref: 'water.rdf_oo_peak',
    block: 'water',
    compute: (rows) => {
      const f = finals(rows);
      return f.length
        ? rdfFirstPeak(
            rdf(
              f.map((x) => x.atoms),
              'O',
              'O',
              box,
              { dr: 5 },
            ),
          )
        : null;
    },
  },
  'water.self_diffusion': {
    id: 'water.self_diffusion',
    ref: 'water.self_diffusion',
    block: 'water',
    compute: (rows) => {
      const f = finals(rows);
      if (f.length < 2) return null;
      const a = f[0],
        b = f.at(-1);
      return diffusionInitFinal(a.atoms, b.atoms, box, (b.frames - a.frames) * FRAME_FS, 'O');
    },
  },
};
