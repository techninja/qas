/** Cited H₂/Cl₂ and H₂/F₂ mechanism steps. */
/** @type {Record<string, import('./mechanism.js').Step & { source: string, range: string }>} */
export const HALOGEN_STEPS = {
  // ── H₂/Cl₂ ──────────────────────────────────────────────────────────────
  cl_h2: {
    id: 'cl_h2',
    reactants: ['Cl', 'H2'],
    products: ['HCl', 'H'],
    k: { A: 3.87e-12, n: 1.58, Ea_J: 13386 },
    source:
      'Kumaran, Lim & Michael, J. Chem. Phys. 101, 9487 (1994), measured (flash photolysis, shock tube); NIST record 1994KUM/LIM9487-9498:3',
    range: '296–3000 K',
  },
  h_cl2: {
    id: 'h_cl2',
    reactants: ['H', 'Cl2'],
    products: ['HCl', 'Cl'],
    k: { A: 1.43e-10, Ea_J: 4906 },
    source:
      'Baulch, Duxbury, Grant & Montague, J. Phys. Chem. Ref. Data 10 (1981), evaluation; NIST record 1981BAU/DUX:82',
    range: '250–730 K (extrapolated above)',
  },
  h_hcl: {
    id: 'h_hcl',
    reactants: ['H', 'HCl'],
    products: ['H2', 'Cl'],
    k: { A: 2.41e-12, n: 1.44, Ea_J: 10310 },
    source:
      'Adusei & Fontijn, Symp. (Int.) Combust. 25, 801 (1994), review; NIST record 1994ADU/FON801-808:3',
    range: '200–1200 K (extrapolated above)',
  },
  cl_cl_m: {
    id: 'cl_cl_m',
    reactants: ['Cl', 'Cl', 'M'],
    products: ['Cl2'],
    k: { A: 6.15e-34, Ea_J: -7533 },
    source:
      'Baulch et al., J. Phys. Chem. Ref. Data 10 (1981), M = Ar; NIST record 1981BAU/DUX:130',
    range: '195–520 K (extrapolated above)',
  },
  // ── H₂/F₂ ───────────────────────────────────────────────────────────────
  f_h2: {
    id: 'f_h2',
    reactants: ['F', 'H2'],
    products: ['HF', 'H'],
    k: { A: 1.1e-10, Ea_J: 3742 },
    source:
      'Atkinson et al. (IUPAC), Atmos. Chem. Phys. 7, 981 (2007); NIST record 2007ATK/BAU981-1191:7 (k(298) = 2.4e-11)',
    range: '190–380 K',
  },
  h_f2: {
    id: 'h_f2',
    reactants: ['H', 'F2'],
    products: ['HF', 'F'],
    k: { A: 1.4e-11, n: 1.4, Ea_J: 5546 },
    source:
      'Cohen & Westberg, J. Phys. Chem. Ref. Data 12, 531 (1983), review; NIST record 1983COH/WES531:37',
    range: '225–2000 K',
  },
  f_f_m: {
    id: 'f_f_m',
    reactants: ['F', 'F', 'M'],
    products: ['F2'],
    k: { A: 6.09e-34 },
    source: 'Ultee, Chem. Phys. Lett. 46, 366 (1977), 298 K, M = He; NIST record 1977ULT366-367:1',
    range: '298 K',
  },
};
