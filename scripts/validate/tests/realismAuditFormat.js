/**
 * BOND_TABLE audit table and registry result (split from realism.js).
 * @module scripts/validate/tests/realismAuditFormat
 */

/** @typedef {ReturnType<typeof import('./realismAudit.js').auditBondTable>} Audit */

/** Plain-text audit table and lists. @param {Audit} a */
export function formatAudit(a) {
  const pct = (/** @type {any} */ v) =>
    `${(v.err * 100).toFixed(1)}%${v.comparable ? '' : `(${v.kind})`}${v.candidate ? '*' : ''}`;
  const lines = ['pair\tr0 err\tDe err\tω err\tω sim/ref cm⁻¹\tcandidate?'];
  for (const p of a.pairs) {
    const c = ['r0', 'De', 'omega'].filter((k) => p[k].candidate);
    lines.push(
      [
        p.pair,
        pct(p.r0),
        pct(p.De),
        pct(p.omega),
        `${p.omega.sim.toFixed(0)}/${p.omega.ref}`,
        c.length ? `yes (${c.join(',')})` : 'no',
      ].join('\t'),
    );
  }
  lines.push(
    '',
    '* correction candidate: like-for-like kind and err > unc/ref + 5%.',
    '(kind) reference kind differs from the table quantity; reported, not a candidate.',
    '',
    `correction candidates (${a.candidates.length}):`,
    ...a.candidates.map(
      (x) =>
        `  ${x.pair} ${x.quantity}: sim=${+x.sim.toFixed(2)} ref=${x.ref}±${x.unc} ${x.unit} err=${(x.err * 100).toFixed(1)}%`,
    ),
    '',
    `kind mismatches that exceed unc+5% (review by hand): ${
      a.kindMismatch
        .filter((x) => x.exceeds)
        .map((x) => `${x.pair}.${x.quantity}[${x.kind}]`)
        .join(', ') || 'none'
    }`,
  );
  return lines.join('\n');
}
/** BOND_AUDIT result for the registry. @param {Audit} a */
export function auditResult(a) {
  const list = a.candidates.map((x) => `${x.pair}.${x.quantity}`);
  return {
    pass: list.length === 0,
    metrics: {
      pairs: a.pairs.length,
      candidates: list.length,
      kind_mismatch: a.kindMismatch.length,
    },
    expected: { candidates: '== 0' },
    detail: list.length ? `correction candidates: ${list.join(', ')}` : '',
  };
}
