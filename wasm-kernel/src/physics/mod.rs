// QAS physics — module root. Re-exports all public symbols so that
// `use super::physics::*` in lib.rs and qas_sim.rs continues to work unchanged.

pub mod align;
pub mod angles;
pub mod atom_add;
pub mod beam;
pub mod beta_spectrum;
pub mod bonds;
pub mod breakup;
pub mod capture;
pub mod charge_shift;
pub mod composition;
pub mod composition_api;
pub mod config;
pub mod decay;
pub mod decay_modes;
pub mod decay_products;
pub mod detach;
pub mod eeqbc;
pub mod elec;
pub mod elec_ewald;
pub mod excitation;
pub mod forces;
pub mod free_decay;
pub mod ignition;
pub mod integrator;
pub mod interact;
pub mod ionization;
pub mod ledger;
pub mod leps;
pub mod leps_cons;
pub mod liquid_drop;
pub mod manybody;
pub mod nuclides;
pub mod nuclides_full;
pub mod observables;
pub mod pair;
pub mod particle_stop;
pub mod particles;
pub mod pe_jump;
pub mod phase;
pub mod qeq;
pub mod report;
pub mod rng;
pub mod scratch;
pub mod so_eps;
pub mod spin_orbit;
pub mod sqe;
pub mod stopping;
pub mod subatomic;
pub mod tracks;
pub mod traps;
pub mod types;
pub mod volume;
pub mod xray;
pub use ignition::{
    apply_ignition_schedule, inject_photolysis, set_bath, set_bath_temp, start_thermal_pulse,
};
pub use scratch::{Scratch, MAX_PAIRS};
pub use subatomic::subatomic_frame;
pub use traps::{
    apply_traps, clear_trap, set_group_trap, set_group_trap_damped, set_trap, set_trap_damped,
    Damping,
};
pub use volume::{set_volume_scale, VolumeScaleError};

pub use align::{apply_alignment, K_ALIGN_DEFAULT, THETA_MAX};
pub use bonds::{
    add_impulse, count_bonds, inject_energy, max_z, mean_z, set_gamma, set_k_iso, spark,
};
pub use config::{
    config_names, find_config, unknown_config_msg, Backstop, KernelConfig, LepsBlock, NbSet,
    SpinOrbit, DEFAULT_CONFIG, PRESETS,
};
pub use elec::Elec;
pub use forces::{accumulate_forces, cell_pair_list};
pub use integrator::{
    apply_boundary, apply_plasma_break, baoab_substeps, decrement_cooldowns, step_frame_inner,
    total_ke, update_positions_cache,
};
pub use observables::{pressure, refresh_obs, temperature, update_obs, BAR_PER_KJ_MOL_PM3};
pub use qeq::ChargeModel;
pub use report::compute_bond_list;
pub use types::*;
