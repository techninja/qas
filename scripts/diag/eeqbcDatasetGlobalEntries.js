/** EEQBC global-model and CODATA entries. */
import { MC_URL, source } from './eeqbcDatasetSource.js';

export function globalEntries(constants) {
  const out = [];
  const c = (id, value, unit, what) =>
    out.push({
      id: `eeqbc.const.${id}`,
      quantity: 'charge_model_parameter',
      species: 'EEQBC',
      basis: 'analytic',
      value,
      unit,
      uncertainty: 0,
      kind: 'p_EEQBC',
      derivation: what,
      source: source(
        'src/multicharge/param.f90 (new_eeqbc2025_model)',
        MC_URL('src/multicharge/param.f90'),
      ),
      note: 'Global model constant of the eeqbc2025 parameter set.',
      affects: ['eeqbc'],
    });
  c(
    'kcnrad',
    Number(constants.kcnrad),
    '1',
    'CN scaling of the charge width, R = rad·(1 − kcnrad·CN/avg_cn^norm_exp)',
  );
  c(
    'kbc',
    Number(constants.kbc),
    '1',
    'erf steepness of the bond capacitance c_ij = sqrt(cap_i cap_j)·½[1 + erf(−kbc(r − rvdw)/rvdw)] (the model default 0.65 is overridden by 0.60)',
  );
  c(
    'cutoff',
    Number(constants.cutoff),
    'a.u.',
    'CN and local-charge cutoff, 25 bohr = 1322.9 pm; the port truncates both at R_CUT = 800 pm with a 50 pm C² taper',
  );
  c(
    'cn_exp',
    Number(constants.cn_exp),
    '1',
    'steepness kcn of the erf CN counting function ½[1 + erf(−kcn(r − rc)/rc^norm_exp)], rc = rcov_i + rcov_j in bohr',
  );
  c(
    'norm_exp',
    Number(constants.norm_exp),
    '1',
    'exponent of the CN distance normalization rc^norm_exp and of the width normalization avg_cn^norm_exp (bohr-based)',
  );
  c('en_norm', 3.98, '1', 'Pauling electronegativity divisor (fluorine) of the local-charge CN');
  out.push({
    id: 'eeqbc.const.bohr',
    quantity: 'unit_conversion',
    species: 'bohr',
    basis: 'analytic',
    value: 52.9177210903,
    unit: 'pm',
    uncertainty: 8e-9,
    kind: 'codata',
    derivation:
      'Bohr radius a0 (CODATA 2018), converts the EEQBC atomic-unit lengths to pm at load',
    source: {
      citation:
        'CODATA 2018 recommended values (Tiesinga et al., Rev. Mod. Phys. 93, 025010 (2021)), Bohr radius',
      url: 'https://physics.nist.gov/cgi-bin/cuu/Value?bohrrada0',
    },
    affects: ['eeqbc'],
  });
  out.push({
    id: 'eeqbc.const.hartree',
    quantity: 'unit_conversion',
    species: 'Eh',
    basis: 'analytic',
    value: 27.211386245988,
    unit: 'eV',
    uncertainty: 5.3e-11,
    kind: 'codata',
    derivation:
      'Hartree energy Eh (CODATA 2018), converts EEQBC energies (Eh) to eV and kJ/mol at load',
    source: {
      citation:
        'CODATA 2018 recommended values (Tiesinga et al., Rev. Mod. Phys. 93, 025010 (2021)), Hartree energy in eV',
      url: 'https://physics.nist.gov/cgi-bin/cuu/Value?hrev',
    },
    affects: ['eeqbc'],
  });
  return out;
}
