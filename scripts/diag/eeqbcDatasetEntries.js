/** EEQBC Reference_Dataset entry builder split from eeqbc-dataset.js. */
import { MC_URL, MCTC_URL, PARAM_DOC, PARAMS, SYMS, Z, source } from './eeqbcDatasetSource.js';

export function entries({ el, pairs, en, constants }) {
  const out = [];
  for (const p of PARAMS) {
    SYMS.forEach((s, k) =>
      out.push({
        id: `eeqbc.${p}.${s}`,
        quantity: 'charge_model_parameter',
        species: s,
        basis: 'analytic',
        value: Number(el[p][k]),
        unit: 'a.u.',
        uncertainty: 0,
        kind: 'p_EEQBC',
        derivation: `EEQBC ${PARAM_DOC[p][0]}, atomic units (${PARAM_DOC[p][1]}), copied from eeqbc_${p} (Z = ${Z[k]}); converted at load with 1 bohr = 52.9177210903 pm and 1 Eh = 27.211386245988 eV`,
        source: source(
          'src/multicharge/param/eeqbc2025.f90',
          MC_URL('src/multicharge/param/eeqbc2025.f90'),
        ),
        note: 'Fitted parameter; the source states no uncertainty (0 = exact transcription of the published table). The full Z = 1-103 table is in the source.',
        affects: ['eeqbc'],
      }),
    );
  }
  SYMS.forEach((s, k) =>
    out.push({
      id: `eeqbc.en.${s}`,
      quantity: 'electronegativity',
      species: s,
      basis: 'analytic',
      value: Number(en[k]),
      unit: '1',
      uncertainty: 0,
      kind: 'chi_Pauling',
      derivation:
        'Pauling electronegativity (Z < 90 as tabulated); EEQBC divides by 3.98 (fluorine) for the electronegativity-weighted CN of the local charge (new_eeqbc2025_model in multicharge param.f90)',
      source: {
        citation:
          'grimme-lab/mctc-lib (Apache-2.0) src/mctc/data/paulingen.f90, used by EEQBC (multicharge param.f90)',
        url: MCTC_URL('src/mctc/data/paulingen.f90'),
      },
      note: 'Transcribed table value, no uncertainty stated.',
      affects: ['eeqbc'],
    }),
  );
  for (const [a, b, v] of pairs)
    out.push({
      id: `eeqbc.rvdw.${SYMS[a]}-${SYMS[b]}`,
      quantity: 'vdw_radius',
      species: `${SYMS[a]}-${SYMS[b]}`,
      basis: 'analytic',
      value: Number(v),
      unit: 'Å',
      uncertainty: 0,
      kind: 'R_vdw_pair',
      derivation:
        'D3 pairwise van der Waals radius (Å). mctc-lib stores aatoau·value and EEQBC multiplies by autoaa (multicharge param.f90), so the Å value is used numerically as a length in bohr in the bond capacitance erf(−kbc(r − rvdw)/rvdw); the port reproduces this (rvdw_pm = value · 52.9177210903)',
      source: {
        citation:
          'grimme-lab/mctc-lib (Apache-2.0) src/mctc/data/vdwrad.f90, used by EEQBC (multicharge param.f90)',
        url: MCTC_URL('src/mctc/data/vdwrad.f90'),
      },
      note: 'Transcribed table value, no uncertainty stated.',
      affects: ['eeqbc'],
    });
  out.push(...globalEntries(constants));
  return out;
}
