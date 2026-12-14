// QAS physics — module root. Re-exports all public symbols so that
// `use super::physics::*` in lib.rs and qas_sim.rs continues to work unchanged.

pub mod config;
pub mod types;
pub mod pair;
pub mod forces;
pub mod manybody;
pub mod angles;
pub mod leps;
pub mod leps_cons;
pub mod integrator;
pub mod bonds;
pub mod report;
pub mod scratch;
pub mod observables;
pub mod align;
pub mod volume;
pub mod rng;
pub mod ignition;
pub mod so_eps;
pub mod spin_orbit;
pub mod elec;
pub mod elec_ewald;
pub mod qeq;
pub mod sqe;
pub mod eeqbc;
pub mod phase;
pub mod traps;
pub mod subatomic;
pub mod nuclides;
pub mod nuclides_full;
pub mod composition;
pub mod composition_api;
pub mod ionization;
pub mod ledger;
pub mod beta_spectrum;
pub mod decay_modes;
pub mod decay;
pub mod decay_products;
pub mod charge_shift;
pub mod particles;
pub mod atom_add;
pub mod particle_stop;
pub mod free_decay;
pub mod liquid_drop;
pub mod breakup;
pub mod capture;
pub mod interact;
pub mod detach;
pub mod pe_jump;
pub mod stopping;
pub mod tracks;
pub mod beam;
pub use subatomic::subatomic_frame;
pub use traps::{set_trap, set_group_trap, set_trap_damped, set_group_trap_damped, clear_trap, apply_traps,
                Damping};
pub use ignition::{inject_photolysis, start_thermal_pulse, set_bath_temp, set_bath,
                   apply_ignition_schedule};
pub use volume::{set_volume_scale, VolumeScaleError};
pub use scratch::{Scratch, MAX_PAIRS};

pub use elec::Elec;
pub use qeq::ChargeModel;
pub use config::{KernelConfig, NbSet, Backstop, SpinOrbit, LepsBlock, PRESETS, DEFAULT_CONFIG, find_config,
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
