// QAS physics — module root. Re-exports all public symbols so that
// `use super::physics::*` in lib.rs and qas_sim.rs continues to work unchanged.

pub mod config;
pub mod types;
pub mod pair;
pub mod forces;
pub mod manybody;
pub mod integrator;
pub mod bonds;
pub mod report;
pub mod scratch;
pub mod observables;
pub mod align;
pub mod volume;
pub use volume::{set_volume_scale, VolumeScaleError};
pub use scratch::{Scratch, MAX_PAIRS};

pub use config::{KernelConfig, NbSet, Backstop, PRESETS, DEFAULT_CONFIG, find_config,
                 config_names, unknown_config_msg};
pub use types::*;
pub use forces::{accumulate_forces, cell_pair_list};
pub use integrator::{baoab_substeps, apply_boundary, apply_plasma_break,
                     decrement_cooldowns, update_positions_cache, step_frame_inner, total_ke};
pub use report::compute_bond_list;
pub use align::{apply_alignment, K_ALIGN_DEFAULT, THETA_MAX};
pub use observables::{update_obs, refresh_obs, temperature, pressure, BAR_PER_KJ_MOL_PM3};
pub use bonds::{spark, inject_energy, add_impulse, set_gamma, set_k_iso,
                count_bonds, mean_z, max_z};
