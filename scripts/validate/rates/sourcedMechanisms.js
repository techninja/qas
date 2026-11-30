// Cited elementary rate constants and the reaction-test mechanisms built from
// them (task 5.40, docs/test-redefinition.md). Every k is a modified
// Arrhenius form k = A·(T/298 K)^n·exp(−E_a/RT) (the NIST Chemical Kinetics
// Database convention): A in cm³ molecule⁻¹ s⁻¹ (cm⁶ molecule⁻² s⁻¹ for a
// third-body step), E_a in J/mol. Values given per mole in the source are
// divided by N_A (and cal → J × 4.184); the conversion is noted where made.
// A temperature outside a source's stated range is an extrapolation and is
// marked in `range`.

const NA = 6.02214076e23;
const CAL = 4.184;
/** cm³ mol⁻¹ s⁻¹ ChemKin form A·T^n·exp(−E/RT) (E in cal/mol) → T_ref = 298 K form. */
const chemkin = (A, n, Ecal) => ({ A: (A * 298 ** n) / NA, n, Ea_J: Ecal * CAL });
/** cm⁶ mol⁻² s⁻¹ ChemKin third-body form → molecule units, T_ref = 298 K. */
const chemkin3 = (A, n, Ecal) => ({ A: (A * 298 ** n) / NA ** 2, n, Ea_J: Ecal * CAL });

/** @typedef {import('./mechanism.js').Step & { source: string, range: string }} SourcedStep */

/** @type {Record<string, SourcedStep>} */
export const STEPS = {
  // ── H₂/Cl₂ ──────────────────────────────────────────────────────────────
  cl_h2: {
    id: 'cl_h2', reactants: ['Cl', 'H2'], products: ['HCl', 'H'],
    k: { A: 3.87e-12, n: 1.58, Ea_J: 13386 },
    source: 'Kumaran, Lim & Michael, J. Chem. Phys. 101, 9487 (1994), measured (flash photolysis, shock tube); NIST record 1994KUM/LIM9487-9498:3',
    range: '296–3000 K',
  },
  h_cl2: {
    id: 'h_cl2', reactants: ['H', 'Cl2'], products: ['HCl', 'Cl'],
    k: { A: 1.43e-10, Ea_J: 4906 },
    source: 'Baulch, Duxbury, Grant & Montague, J. Phys. Chem. Ref. Data 10 (1981), evaluation; NIST record 1981BAU/DUX:82',
    range: '250–730 K (extrapolated above)',
  },
  h_hcl: {
    id: 'h_hcl', reactants: ['H', 'HCl'], products: ['H2', 'Cl'],
    k: { A: 2.41e-12, n: 1.44, Ea_J: 10310 },
    source: 'Adusei & Fontijn, Symp. (Int.) Combust. 25, 801 (1994), review; NIST record 1994ADU/FON801-808:3',
    range: '200–1200 K (extrapolated above)',
  },
  cl_cl_m: {
    id: 'cl_cl_m', reactants: ['Cl', 'Cl', 'M'], products: ['Cl2'],
    k: { A: 6.15e-34, Ea_J: -7533 },
    source: 'Baulch et al., J. Phys. Chem. Ref. Data 10 (1981), M = Ar; NIST record 1981BAU/DUX:130',
    range: '195–520 K (extrapolated above)',
  },
  // ── H₂/F₂ ───────────────────────────────────────────────────────────────
  f_h2: {
    id: 'f_h2', reactants: ['F', 'H2'], products: ['HF', 'H'],
    k: { A: 1.1e-10, Ea_J: 3742 },
    source: 'Atkinson et al. (IUPAC), Atmos. Chem. Phys. 7, 981 (2007); NIST record 2007ATK/BAU981-1191:7 (k(298) = 2.4e-11)',
    range: '190–380 K',
  },
  h_f2: {
    id: 'h_f2', reactants: ['H', 'F2'], products: ['HF', 'F'],
    k: { A: 1.4e-11, n: 1.4, Ea_J: 5546 },
    source: 'Cohen & Westberg, J. Phys. Chem. Ref. Data 12, 531 (1983), review; NIST record 1983COH/WES531:37',
    range: '225–2000 K',
  },
  f_f_m: {
    id: 'f_f_m', reactants: ['F', 'F', 'M'], products: ['F2'],
    k: { A: 6.09e-34 },
    source: 'Ultee, Chem. Phys. Lett. 46, 366 (1977), 298 K, M = He; NIST record 1977ULT366-367:1',
    range: '298 K',
  },
  // ── H₂/O₂ (FFCM-1 trial rates page, Smith, Tao & Wang 2016) ─────────────
  o_h2_lo: {
    id: 'o_h2_lo', reactants: ['O', 'H2'], products: ['OH', 'H'],
    k: chemkin(3.82e12, 0, 7950),
    source: 'Baulch et al., J. Phys. Chem. Ref. Data 34, 757 (2005), dual Arrhenius (low-T term), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_h2_hi: {
    id: 'o_h2_hi', reactants: ['O', 'H2'], products: ['OH', 'H'],
    k: chemkin(8.79e14, 0, 19180),
    source: 'Baulch et al. 2005, dual Arrhenius (high-T term), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  oh_h2: {
    id: 'oh_h2', reactants: ['OH', 'H2'], products: ['H2O', 'H'],
    k: chemkin(2.16e8, 1.51, 3437),
    source: 'Michael & Sutherland (1988) high-temperature expression (FFCM-1 source code MS88; the table notes it is very similar to Baulch et al. 2005), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016) entry 4',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_o2: {
    id: 'h_o2', reactants: ['H', 'O2'], products: ['O', 'OH'],
    k: chemkin(1.04e14, 0, 15310),
    source: 'Hong et al. (2011) (FFCM-1 source code HDB11), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016) entry 1',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_oh: {
    id: 'o_oh', reactants: ['O', 'OH'], products: ['O2', 'H'],
    k: { A: 2.41e-11, Ea_J: 2935 },
    source: 'Baulch et al., J. Phys. Chem. Ref. Data 21, 411 (1992); NIST record 1992BAU/COB411-429:189',
    range: '1000–2000 K',
  },
  oh_oh: {
    id: 'oh_oh', reactants: ['OH', 'OH'], products: ['O', 'H2O'],
    k: chemkin(3.35e4, 2.42, -1928),
    source: 'Baulch et al. 2005, FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  o_o_m: {
    id: 'o_o_m', reactants: ['O', 'O', 'M'], products: ['O2'],
    k: chemkin3(6.16e15, -0.5, 0),
    source: 'Tsang & Hampson, J. Phys. Chem. Ref. Data 15, 1087 (1986), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016), M = generic',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_o2_m: {
    id: 'h_o2_m', reactants: ['H', 'O2', 'M'], products: ['HO2'],
    k: chemkin3(6.37e20, -1.72, 525),
    source: 'Burke et al. 2012 / Michael et al. 2002 low-pressure limit (M = N₂), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016); the falloff to k∞ is ignored (k0·[M] < k∞ at the scene density)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  h_oh_m: {
    id: 'h_oh_m', reactants: ['H', 'OH', 'M'], products: ['H2O'],
    k: { A: 6.87e-31, n: -2 },
    source: 'Baulch et al., J. Phys. Chem. Ref. Data 21, 411 (1992), M = N₂; NIST record 1992BAU/COB411-429:185',
    range: '300–3000 K',
  },
  ho2_h_oh: {
    id: 'ho2_h_oh', reactants: ['HO2', 'H'], products: ['OH', 'OH'],
    k: chemkin(7.08e13, 0, 300),
    source: 'Mueller, Yetter & Dryer (1999), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  ho2_h_h2: {
    id: 'ho2_h_h2', reactants: ['HO2', 'H'], products: ['H2', 'O2'],
    k: chemkin(3.68e6, 2.087, -1455),
    source: 'Michael et al. (2000), FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
  ho2_oh: {
    id: 'ho2_oh', reactants: ['HO2', 'OH'], products: ['H2O', 'O2'],
    k: chemkin(7.0e12, 0, -1093),
    source: 'Hong et al. (2013), low-T term, FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016)',
    range: 'not stated in the FFCM-1 table (mechanism value for combustion conditions)',
  },
};

/** Mechanism of the H₂/Cl₂ photochemical chain. */
export const H2_CL2_STEPS = [STEPS.cl_h2, STEPS.h_cl2, STEPS.h_hcl, STEPS.cl_cl_m];
/** Mechanism of H₂/F₂ after F₂ photolysis. */
export const H2_F2_STEPS = [STEPS.f_h2, STEPS.h_f2, STEPS.f_f_m];
/** Mechanism of H₂/O₂ after O₂ photolysis (radical steps of FFCM-1, no initiation). */
export const H2_O2_STEPS = [
  STEPS.o_h2_lo, STEPS.o_h2_hi, STEPS.oh_h2, STEPS.h_o2, STEPS.o_oh, STEPS.oh_oh,
  STEPS.o_o_m, STEPS.h_o2_m, STEPS.h_oh_m, STEPS.ho2_h_oh, STEPS.ho2_h_h2, STEPS.ho2_oh,
];
