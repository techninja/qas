/** Cited H₂/O₂ mechanism steps. */
const NA = 6.02214076e23;
const CAL = 4.184;
const chemkin = (A, n, Ecal) => ({
  A: (A * 298 ** n) / NA,
  n,
  Ea_J: Ecal * CAL,
});
const chemkin3 = (A, n, Ecal) => ({
  A: (A * 298 ** n) / NA ** 2,
  n,
  Ea_J: Ecal * CAL,
});
/** @type {Record<string, import('./mechanism.js').Step & { source: string, range: string }>} */
export const OXYGEN_STEPS = {
  // ── H₂/O₂ (FFCM-1 trial rates page, Smith, Tao & Wang 2016) ─────────────
  o_h2_lo: {
    id: 'o_h2_lo',
    reactants: ['O', 'H2'],
    products: ['OH', 'H'],
    k: chemkin(3.82e12, 0, 7950),
    source:
      'Baulch et al., J. Phys. Chem. Ref. Data 34, 757 (2005), dual Arrhenius (low-T term), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_h2_hi: {
    id: 'o_h2_hi',
    reactants: ['O', 'H2'],
    products: ['OH', 'H'],
    k: chemkin(8.79e14, 0, 19180),
    source:
      'Baulch et al. 2005, dual Arrhenius (high-T term), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  oh_h2: {
    id: 'oh_h2',
    reactants: ['OH', 'H2'],
    products: ['H2O', 'H'],
    k: chemkin(2.16e8, 1.51, 3437),
    source:
      'Michael & Sutherland (1988) high-temperature expression (FFCM-1 source code MS88; the table notes it is very similar to Baulch et al. 2005), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016) entry 4',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_o2: {
    id: 'h_o2',
    reactants: ['H', 'O2'],
    products: ['O', 'OH'],
    k: chemkin(1.04e14, 0, 15310),
    source:
      'Hong et al. (2011) (FFCM-1 source code HDB11), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016) entry 1',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_oh: {
    id: 'o_oh',
    reactants: ['O', 'OH'],
    products: ['O2', 'H'],
    k: { A: 2.41e-11, Ea_J: 2935 },
    source:
      'Baulch et al., J. Phys. Chem. Ref. Data 21, 411 (1992); NIST record 1992BAU/COB411-429:189',
    range: '1000–2000 K',
  },
  oh_oh: {
    id: 'oh_oh',
    reactants: ['OH', 'OH'],
    products: ['O', 'H2O'],
    k: chemkin(3.35e4, 2.42, -1928),
    source: 'Baulch et al. 2005, FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_o_m: {
    id: 'o_o_m',
    reactants: ['O', 'O', 'M'],
    products: ['O2'],
    k: chemkin3(6.16e15, -0.5, 0),
    source:
      'Tsang & Hampson, J. Phys. Chem. Ref. Data 15, 1087 (1986), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016), M = generic',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_o2_m: {
    id: 'h_o2_m',
    reactants: ['H', 'O2', 'M'],
    products: ['HO2'],
    k: chemkin3(6.37e20, -1.72, 525),
    source:
      'Burke et al. 2012 / Michael et al. 2002 low-pressure limit (M = N₂), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016); the falloff to k∞ is ignored (k0·[M] < k∞ at the scene density)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_oh_m: {
    id: 'h_oh_m',
    reactants: ['H', 'OH', 'M'],
    products: ['H2O'],
    k: { A: 6.87e-31, n: -2 },
    source:
      'Baulch et al., J. Phys. Chem. Ref. Data 21, 411 (1992), M = N₂; NIST record 1992BAU/COB411-429:185',
    range: '300–3000 K',
  },
  ho2_h_oh: {
    id: 'ho2_h_oh',
    reactants: ['HO2', 'H'],
    products: ['OH', 'OH'],
    k: chemkin(7.08e13, 0, 300),
    source:
      'Mueller, Yetter & Dryer (1999), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  ho2_h_h2: {
    id: 'ho2_h_h2',
    reactants: ['HO2', 'H'],
    products: ['H2', 'O2'],
    k: chemkin(3.68e6, 2.087, -1455),
    source: 'Michael et al. (2000), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  ho2_oh: {
    id: 'ho2_oh',
    reactants: ['HO2', 'OH'],
    products: ['H2O', 'O2'],
    k: chemkin(7.0e12, 0, -1093),
    source:
      'Hong et al. (2013), low-T term, FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
};
