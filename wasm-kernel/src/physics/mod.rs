// QAS physics — module root. Re-exports all public symbols so that
// `use super::physics::*` in lib.rs and qas_sim.rs continues to work unchanged.

pub mod types;
pub mod forces;
pub mod integrator;
pub mod bonds;

pub use types::*;
pub use forces::{accumulate_forces, cell_pair_list};
pub use integrator::{baoab_substeps, apply_boundary, apply_plasma_break,
                     decrement_cooldowns, update_positions_cache, step_frame_inner, total_ke};
pub use bonds::{compute_bond_list, spark, inject_energy, add_impulse, set_gamma, set_k_iso,
                count_bonds, mean_z, max_z};
