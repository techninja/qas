/** Synthetic Fidelity_Report sweep data shared by tests. */
export const ITEM = 'bond_table',
  // The pre-24.8 baseline: `cand-x` (no overrides) has the same pair table.
  BASE = 'baseline-pre-wf3',
  CAND = 'cand-x';
export const ARGV = ['--item', ITEM, '--baseline', BASE, '--candidate', CAND];
export const NOW = new Date('2024-01-02T03:04:05Z');
const RT = 0.0083144626 * 298;
const DEG = Math.PI / 180;

/** Cartesian product of axis value lists, as `{axis: value}` cells. */
export const cells = (/** @type {Record<string, unknown[]>} */ axes) =>
  Object.entries(axes).reduce(
    (acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))),
    [{}],
  );
/** One-row frame TSV. */
const tsv = (frame, { bonds = 30, ke = 1, broken = false } = {}) =>
  `frame\tke\tke_target\tke_ratio\tbonds\tbond_log\n${frame}\t1\t1\t${ke}\t${bonds}\t${broken ? 'BROKEN 0-1' : ''}\n`;
/** `--atoms` lines at `frame`. @param {[string, number, number, number, number, number][]} atoms */
const atomLines = (frame, atoms) =>
  atoms
    .map(([s, x, y, z, vx, vy], i) => `A\t${frame}\t${i}\t${s}\t${x}\t${y}\t${z}\t${vx}\t${vy}`)
    .join('\n');
/** One H–O–H triplet at 104.5° with KE ratio 1 per atom. */
const water = () => {
  const vh = Math.sqrt((2 * RT) / 1.008),
    vo = Math.sqrt((2 * RT) / 15.999),
    r = 95.8,
    a = 104.5 * DEG;
  return [
    ['H', r, 0, 0, vh, 0],
    ['O', 0, 0, 0, vo, 0],
    ['H', r * Math.cos(a), r * Math.sin(a), 0, vh, 0],
  ];
};
/** CH4 with tetrahedral H (109.47°). */
const methane = () => [
  ['C', 0, 0, 0, 0, 0],
  ...[
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map(([x, y, z]) => ['H', 63 * x, 63 * y, 63 * z, 0, 0]),
];

/**
 * Synthetic output of one cell: `test` is the wire block's test id, `blk` the block id.
 * @param {string} test @param {string} blk @param {Record<string, any>} c @param {{ t2Ke: number }} o
 */
export function cellRow(test, blk, c, o) {
  // `--phase` blocks: Seed_Sweep rows reuse the Baseline_Test rows (experiments get none).
  if (test === 'SEED') {
    try {
      return cellRow(blk, 'seed', c, o);
    } catch {
      return {};
    }
  }
  if (test.startsWith('phase_')) return { value: c.preset === CAND ? 2 : 1 };
  const cand = c.preset === CAND,
    out = (stdout, stderr = '') => ({ output: { stdout, stderr } });
  switch (test) {
    case 'M': {
      const r = cand ? 95.78 : 100;
      return {
        atoms: {
          final: [
            { i: 0, el: 'H', x: 500 + r, y: 500, z: 500 },
            { i: 1, el: 'O', x: 500, y: 500, z: 500 },
            { i: 2, el: 'H', x: 500, y: 500 + r, z: 500 },
          ],
        },
        bond_list: [
          { i: 0, j: 1 },
          { i: 1, j: 2 },
        ],
      };
    }
    case 'T1':
      return out(tsv(c.frames));
    case 'T2':
      return out(tsv(c.frames, { ke: cand ? o.t2Ke : 1 }));
    case 'T4':
      return out(tsv(c.frames, { bonds: 12 }));
    case 'T5':
      return out('', '  bond types = OH:4 OO:0 HH:0\n');
    case 'T7':
    case 'T8':
      return out(tsv(c.frames), atomLines(c.frames, water()));
    case 'T9':
      return out('', '  bonds  FH:2 FF:0\n');
    case 'T10':
      return out(tsv(c.frames), atomLines(c.frames, methane()));
    case 'T11':
      return out('', '  bonds  OO:6 HO:9\n');
    case 'T6':
      return { bonds: { 'H-O': 30 }, overflow: 0 };
    default:
      throw new Error(`no synthetic rows for ${test}.${blk}`);
  }
}
