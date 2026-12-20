/** Particle_Interaction record layout shared by worker reads and consumers. */

/** f64 per Interaction_Event (`interact::IX_STRIDE`, task 3.9). */
export const INTERACT_STRIDE = 15;
/** Interaction_Event columns in kernel order (`interact::IX_*`). */
export const INTERACT_COLUMNS = Object.freeze(
  "frame type particle kind slot z q0 b_pm deposit_kev bind_kev secondary secondary_kev recoil_kev medium_kev flags".split(
    " ",
  ),
);
/** Interaction_Event types by code (`interact::Ix`), the IX line spelling. */
export const INTERACT_TYPES = Object.freeze([
  null,
  "ionization",
  "capture",
  "detachment",
  "guard",
  "photoelectric",
  "compton",
  "annihilation",
]);
/** Interaction_Event flag bits (`interact::IXF_*`). */
export const INTERACT_FLAGS = Object.freeze({
  CAPPED: 1,
  UNSPAWNED: 2,
  NONFINITE: 4,
});
