// Cited elementary rate constants and the reaction-test mechanisms built from
// them (task 5.40, docs/test-redefinition.md). Every k is a modified
// Arrhenius form k = A·(T/298 K)^n·exp(−E_a/RT) (the NIST Chemical Kinetics
// Database convention): A in cm³ molecule⁻¹ s⁻¹ (cm⁶ molecule⁻² s⁻¹ for a
// third-body step), E_a in J/mol. Values given per mole in the source are
// divided by N_A (and cal → J × 4.184); the conversion is noted where made.
// A temperature outside a source's stated range is an extrapolation and is
// marked in `range`.

import { HALOGEN_STEPS } from './sourcedHalogenSteps.js';
import { OXYGEN_STEPS } from './sourcedOxygenSteps.js';

/** Cited elementary mechanism steps keyed by id. */
export const STEPS = Object.freeze({ ...HALOGEN_STEPS, ...OXYGEN_STEPS });

/** Mechanism of the H₂/Cl₂ photochemical chain. */
export const H2_CL2_STEPS = [STEPS.cl_h2, STEPS.h_cl2, STEPS.h_hcl, STEPS.cl_cl_m];
/** Mechanism of H₂/F₂ after F₂ photolysis. */
export const H2_F2_STEPS = [STEPS.f_h2, STEPS.h_f2, STEPS.f_f_m];
/** Mechanism of H₂/O₂ after O₂ photolysis (radical steps of FFCM-1, no initiation). */
export const H2_O2_STEPS = [
  STEPS.o_h2_lo,
  STEPS.o_h2_hi,
  STEPS.oh_h2,
  STEPS.h_o2,
  STEPS.o_oh,
  STEPS.oh_oh,
  STEPS.o_o_m,
  STEPS.h_o2_m,
  STEPS.h_oh_m,
  STEPS.ho2_h_oh,
  STEPS.ho2_h_h2,
  STEPS.ho2_oh,
];
