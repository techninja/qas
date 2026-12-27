// QAS physics — constants, data structures, and pure math helpers.
use super::config::{KernelConfig, DEFAULT_CONFIG};
use super::scratch::Scratch;

pub const ATOM_STRIDE: usize = 14;
pub const BOND_STRIDE: usize = 7;
pub const PAIR_STRIDE: usize = 7;
/// Element-table row: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds,
/// uffX1 (pm), uffD1 (kJ/mol) (G1, Req 20.1).
pub const EL_STRIDE: usize = 8;
/// Row length of element tables written before G1 (no UFF columns).
pub const EL_STRIDE_LEGACY: usize = 6;
/// Column of `uffX1` (pm) in an element-table row.
pub const EL_UFF_X1: usize = 6;
/// Column of `uffD1` (kJ/mol) in an element-table row.
pub const EL_UFF_D1: usize = 7;
pub const REAX_STRIDE: usize = 3;
pub const ANGLE_STRIDE: usize = 8;
pub const EVENT_STRIDE: usize = 3;

pub const DT: f64 = 0.25;
pub const N_SUB: usize = 6;
pub const C1_DEFAULT: f64 = 0.98757860;
pub const C2_DEFAULT: f64 = 0.15713108;
pub const R_GAS: f64 = 0.0083144626;
pub const K_COUL: f64 = 138_935.458;
pub const C_LIGHT: f64 = 299.792;
pub const F_MAX: f64 = 150.0;
pub const ABO: f64 = 3.5;
pub const BO_ON: f64 = 0.15; // physics bond threshold: exclusion, LEPS free-atom check
                             // BO_OFF removed — no Schmitt trigger. Bond list is computed from BO > BO_REPORT each frame.

pub const MAX_ATOMS: usize = 512;
pub const MAX_BONDS: usize = 1024;
pub const MAX_ANGLES: usize = 2048;
pub const MAX_EVENTS: usize = 256;
/// Transition_Pair buffer capacity (pairs) and stride: [i, j, bo] as f64.
pub const MAX_TRANSITIONS: usize = 512;
pub const TRANSITION_STRIDE: usize = 3;
/// u64 words per row of an atom-pair bitset.
pub const PAIR_WORDS: usize = MAX_ATOMS / 64;
/// Element indices (`layout::EL_SYMS` order): the 16 elements of the
/// start of subatomic-expansion (H … I) at 0–15, then He, Li, Be, B, Ne at
/// 16–20 (subatomic task 1.4, D4/D23). Indices only ever append, so every
/// existing `el_idx`, pair cell and Snapshot element id keeps its meaning.
pub const N_ELEMENTS: usize = 21;
/// Element count of the tables written before the element-set expansion
/// (`pair_table.inc`, legacy JSON scenes and fixtures, the browser's
/// `buildElementTable`). `copy_el_table` and `State::load_pair_table` remap
/// such 16-element inputs.
pub const N_ELEMENTS_V1: usize = 16;
/// Pair-table row of every pair with an appended element: non-bonding
/// (noble flag), D_e = r0 = α = 0, no π term (D23). The Morse, bond-order,
/// overcoordination, LEPS and Charge_Model edge code all skip noble pairs, so
/// such a pair interacts through LJ (and Coulomb, when charged) only.
pub const PAIR_NONBONDING: [f64; PAIR_STRIDE] = [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0];
/// Pair-table length in the `N_ELEMENTS` layout and in the 16-element layout.
pub const PAIR_TABLE_LEN: usize = N_ELEMENTS * N_ELEMENTS * PAIR_STRIDE;
pub const PAIR_TABLE_LEN_V1: usize = N_ELEMENTS_V1 * N_ELEMENTS_V1 * PAIR_STRIDE;
/// A 16-element pair table in the `N_ELEMENTS` layout, at compile time:
/// cell (a, b) of `src` moves from (a·16 + b) to (a·N_ELEMENTS + b), and
/// every pair with an appended element is `PAIR_NONBONDING`.
pub const fn widen_pair_table(src: &[f64; PAIR_TABLE_LEN_V1]) -> [f64; PAIR_TABLE_LEN] {
    let mut out = [0.0f64; PAIR_TABLE_LEN];
    let mut a = 0;
    while a < N_ELEMENTS {
        let mut b = 0;
        while b < N_ELEMENTS {
            let mut c = 0;
            while c < PAIR_STRIDE {
                out[(a * N_ELEMENTS + b) * PAIR_STRIDE + c] =
                    if a < N_ELEMENTS_V1 && b < N_ELEMENTS_V1 {
                        src[(a * N_ELEMENTS_V1 + b) * PAIR_STRIDE + c]
                    } else {
                        PAIR_NONBONDING[c]
                    };
                c += 1;
            }
            b += 1;
        }
        a += 1;
    }
    out
}
/// Pair table of `State::new`: zero for the 16 original elements (as before
/// the expansion), `PAIR_NONBONDING` for every pair with an appended element.
const EMPTY_PAIR_TABLE: [f64; PAIR_TABLE_LEN] = widen_pair_table(&[0.0; PAIR_TABLE_LEN_V1]);
/// Load a pair table of any length other than `PAIR_TABLE_LEN` as a
/// 16-element table, exactly as `load_pair_table` read it before the
/// expansion: flat index k < `src.len()` of the 16-wide layout sets its cell,
/// cells past the end keep their value. Pairs with an appended element get
/// `PAIR_NONBONDING`, since a 16-element table has no row for them.
fn remap_pair_table_v1(dst: &mut [f64], src: &[f64]) {
    for a in 0..N_ELEMENTS {
        for b in 0..N_ELEMENTS {
            let d = (a * N_ELEMENTS + b) * PAIR_STRIDE;
            if a >= N_ELEMENTS_V1 || b >= N_ELEMENTS_V1 {
                dst[d..d + PAIR_STRIDE].copy_from_slice(&PAIR_NONBONDING);
                continue;
            }
            let s = (a * N_ELEMENTS_V1 + b) * PAIR_STRIDE;
            for c in 0..PAIR_STRIDE {
                if s + c < src.len() && s + c < PAIR_TABLE_LEN_V1 {
                    dst[d + c] = src[s + c];
                }
            }
        }
    }
}

// ── Observables (`st.obs`, Req 11) ────────────────────────────────────────────
/// `st.obs` = [frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds, overflow,
/// qeq_fail, frag_changes, ext_work]. The browser snapshot carries all of
/// them (`OBS_LEN` in src/sim/simProtocolLayout.js must match). No state
/// hash reads `st.obs`.
pub const OBS_LEN: usize = 12;
pub const OBS_FRAME: usize = 0;
pub const OBS_T: usize = 1;
pub const OBS_P: usize = 2;
pub const OBS_KE: usize = 3;
pub const OBS_PE: usize = 4;
pub const OBS_ETOT: usize = 5;
pub const OBS_NTRANS: usize = 6;
pub const OBS_NBONDS: usize = 7;
pub const OBS_OVERFLOW: usize = 8;
/// Charge_Model solves of the frame that missed the tolerance (Req 21.7).
pub const OBS_QEQ_FAIL: usize = 9;
/// Charge_Fragment membership changes of the frame (design D10).
pub const OBS_FRAG_CHANGES: usize = 10;
/// External_Work (kJ/mol) done by Traps and Impulses since the last scene
/// load or clear (`st.ext_work`, canvas-first-ui Req 10.1).
pub const OBS_EXT_WORK: usize = 11;
pub const MORSE_SEED_STRIDE: usize = 5; // i, j, de, r0, alpha

// ── Traps (`physics::traps`, canvas-first-ui Req 6, 12.1, 12.7) ───────────────
/// Trap rows in `st.traps` (one per pointer; ≥ realistic multitouch).
pub const MAX_TRAPS: usize = 16;
/// Member slots of one group trap (the largest molecule a group trap moves).
pub const MAX_TRAP_MEMBERS: usize = 64;
/// f64 per trap row: kind, k, cap, tx, ty, active, arg0, arg1, then the
/// External_Work bookkeeping px, py, fx, fy, then the damping c, vtx, vty
/// (canvas-first-ui task 19.17; columns `traps::TRAP_*`).
pub const TRAP_STRIDE: usize = 15;

// ── Cell list ─────────────────────────────────────────────────────────────────
pub const R_CUT: f64 = 800.0; // pm — global pair cutoff
/// Cells preallocated in `CellList::head` (e.g. 16×16×16 cells of R_CUT).
/// Larger domains grow `head` once, on their first rebuild.
pub const CELL_HEAD_CAP: usize = 4096;

pub struct CellList {
    pub nx: usize,
    pub ny: usize,
    pub nz: usize,
    pub head: Vec<i32>,
    pub next: Vec<i32>,
    pub cell_of: Vec<i32>,
    pub seen: Vec<u64>,
}

impl CellList {
    pub fn new() -> Self {
        CellList {
            nx: 1,
            ny: 1,
            nz: 1,
            head: vec![-1i32; CELL_HEAD_CAP],
            next: vec![-1i32; MAX_ATOMS],
            cell_of: vec![-1i32; MAX_ATOMS],
            seen: vec![0u64; MAX_ATOMS * (MAX_ATOMS / 64)],
        }
    }

    /// Bin every atom in `slots` into cells over the periodic box (w, h,
    /// depth_pm; depth 0 = 2-D, one z cell). Each axis of extent
    /// e = max(L, R_CUT) is cut into:
    /// - legacy (`uniform` false): n = ceil(e/R_CUT) cells of width R_CUT,
    ///   the last one e − (n−1)·R_CUT wide (G18: pairs across the periodic
    ///   seam next to a narrow last cell can be missed when n ≥ 4);
    /// - `uniform` (`cells_uniform`, `g18-cells`, Req 23.5):
    ///   n = max(1, floor(e/R_CUT)) cells of width e/n ≥ R_CUT, index
    ///   floor(x/(e/n)) clamped to n − 1.
    /// When e is a multiple of R_CUT both give the same n, width R_CUT
    /// exactly, and the same cell for every atom. The uniform n never exceeds
    /// the legacy n, so it needs no more `head` cells than the legacy layout.
    pub fn rebuild_from(
        &mut self,
        atoms: &[f64],
        slots: &[usize],
        w: f64,
        h: f64,
        depth_pm: f64,
        uniform: bool,
    ) {
        let ew = w.max(R_CUT);
        let eh = h.max(R_CUT);
        let d = if depth_pm > 0.0 {
            depth_pm.max(R_CUT)
        } else {
            R_CUT
        };
        let (cw, ch, cd);
        if uniform {
            (self.nx, cw) = uniform_axis(ew);
            (self.ny, ch) = uniform_axis(eh);
            (self.nz, cd) = uniform_axis(d);
        } else {
            self.nx = (ew / R_CUT).ceil() as usize;
            self.ny = (eh / R_CUT).ceil() as usize;
            self.nz = (d / R_CUT).ceil() as usize;
            (cw, ch, cd) = (R_CUT, R_CUT, R_CUT);
        }
        let ncells = self.nx * self.ny * self.nz;
        if self.head.len() < ncells {
            self.head.resize(ncells, -1);
        }
        for c in &mut self.head[..ncells] {
            *c = -1;
        }
        for &i in slots {
            let cx = ((atoms[i * ATOM_STRIDE].rem_euclid(ew)) / cw) as usize;
            let cy = ((atoms[i * ATOM_STRIDE + 1].rem_euclid(eh)) / ch) as usize;
            let cz = if depth_pm > 0.0 {
                (((atoms[i * ATOM_STRIDE + 2] + d * 0.5).rem_euclid(d)) / cd) as usize
            } else {
                0
            };
            let cx = cx.min(self.nx - 1);
            let cy = cy.min(self.ny - 1);
            let cz = cz.min(self.nz - 1);
            let cell = cx + cy * self.nx + cz * self.nx * self.ny;
            self.next[i] = self.head[cell];
            self.head[cell] = i as i32;
            self.cell_of[i] = cell as i32;
        }
    }
}
/// Uniform cells of one periodic axis of extent `e` ≥ R_CUT (`g18-cells`):
/// (n, e/n) with n = max(1, floor(e/R_CUT)) and e/n ≥ R_CUT. The check after
/// the floor drops one cell when e/R_CUT rounded up to an integer just above
/// the true quotient.
pub fn uniform_axis(e: f64) -> (usize, f64) {
    let mut n = ((e / R_CUT).floor() as usize).max(1);
    if n > 1 && e / (n as f64) < R_CUT {
        n -= 1;
    }
    (n, e / n as f64)
}
// ── State ─────────────────────────────────────────────────────────────────────
pub struct State {
    pub atoms: Vec<f64>,
    pub reax: Vec<f64>,
    pub active: Vec<bool>,
    pub n_atoms: usize,
    pub slots: Vec<usize>,
    pub bonds: Vec<f64>,
    pub n_bonds: usize,
    pub angles: Vec<f64>,
    pub n_angles: usize,
    pub angles_dirty: bool,
    pub pair_table: Vec<f64>,
    /// The loaded pair table before `cfg.pair_overrides` (written by
    /// `load_pair_table`; `set_config` restores overridden cells from it).
    pub pair_base: Vec<f64>,
    pub el_table: Vec<f64>,
    pub el_idx: Vec<usize>,
    pub cooldowns: Vec<u32>,
    pub drag_slot: Option<usize>,
    pub drag_x: f64,
    pub drag_y: f64,
    pub width_pm: f64,
    pub height_pm: f64,
    pub pad_pm: f64,
    pub depth_pm: f64,
    /// Isotropic confinement toward domain center (kJ/mol/pm²). 0 = pure PBC.
    pub k_iso: f64,
    pub bath_temp: f64,
    pub morse_scale: f64,
    pub gamma: f64,
    pub c1: f64,
    pub c2: f64,
    pub frame_count: u64,
    pub events: Vec<i32>,
    pub n_events: usize,
    pub positions: Vec<f64>,
    /// Bond_Reporter reported flags, upper triangle: bit (a, b) with a < b at
    /// `a*PAIR_WORDS + b/64`. Owned by `physics::report`; force code never reads it.
    pub reported: Vec<u64>,
    /// Scratch bitset for the next reported set (swapped with `reported`).
    pub report_next: Vec<u64>,
    /// Transition_Pairs of the last frame: [i, j, bo] × n_transitions.
    pub transitions: Vec<f64>,
    pub n_transitions: usize,
    pub spark_cooldown: u32,
    /// Id of the built-in scene last loaded (None for legacy/JS-built states).
    pub scene_id: Option<&'static str>,
    pub spark_ke_thresh: f64,
    pub cell_list: CellList,
    /// Per-atom-pair Morse override: [i, j, de, r0, alpha] × n_morse_seed.
    /// Written at scene load; never cleared by compute_bond_list.
    pub morse_seed: Vec<f64>,
    pub n_morse_seed: usize,
    /// Active KernelConfig_Preset. Kept across scene loads.
    pub cfg: &'static KernelConfig,
    /// Preallocated per-frame work buffers (Req 17.3).
    pub scratch: Scratch,
    /// Observables of the last frame, layout `OBS_*` (Req 11.1).
    pub obs: [f64; OBS_LEN],
    /// Entries dropped at `MAX_EVENTS`, `MAX_TRANSITIONS`, or `MAX_PAIRS`
    /// capacity since the State was created (scene load resets it).
    pub overflow: u64,
    /// Virial Σ r_ij·f_ij (kJ/mol) of the last `accumulate_forces` call.
    pub virial: f64,
    /// Potential energy (kJ/mol) of the last `accumulate_forces` call made
    /// with `pe_on` set (the last substep of a frame).
    pub pe: f64,
    /// When set, `accumulate_forces` also sums the potential energy.
    pub pe_on: bool,
    /// Plane_Alignment enabled (Req 15). Starts as `cfg.align`, is reset by
    /// `set_config`, and is toggled by `wasm_set_align` / `--align`. Kept
    /// across scene loads like `cfg`.
    pub align: bool,
    /// Scene seed of the Random_Streams (`physics::rng`): the `--seed`
    /// override, else the catalog layout seed, else 0. Set at scene load.
    pub rng_seed: u64,
    /// `Ignition::ThermalPulse`: frame at which the bath returns to
    /// `pulse_restore_temp` (`u64::MAX` when no pulse is active). Applied at
    /// the start of `step_frame_inner`, so the worker and the CLI agree.
    pub pulse_end: u64,
    /// Bath temperature in effect when the active pulse started.
    pub pulse_restore_temp: f64,
    /// Formal_Charge per slot (design D9), set at scene load by
    /// `qeq::assign_formal`. Read only by the Charge_Model.
    pub formal: Vec<i8>,
    /// Set by atom edits (`wasm_add_atom`, `wasm_remove_atom`,
    /// `wasm_set_charge`); the next Charge_Model solve recomputes `formal`.
    pub formal_dirty: bool,
    /// Set by `baoab_substeps` when the next `accumulate_forces` call starts
    /// with a Charge_Model solve (`qeq::due`); cleared by that call.
    pub qeq_due: bool,
    /// Charge_Model solver statistics and this frame's Observables counts.
    pub qeq: super::qeq::QeqStats,
    /// Trap rows, `MAX_TRAPS × TRAP_STRIDE` (columns `traps::TRAP_*`);
    /// an all-zero row is an inactive trap.
    pub traps: Vec<f64>,
    /// Group-trap member slots, `MAX_TRAPS × MAX_TRAP_MEMBERS`: trap t owns
    /// `[t·MAX_TRAP_MEMBERS, (t + 1)·MAX_TRAP_MEMBERS)`.
    pub trap_members: Vec<u32>,
    /// Highest active trap id + 1. 0 = no trap: `baoab_substeps` skips
    /// `traps::apply_traps`, so the force accumulators are untouched.
    pub n_traps: usize,
    /// External_Work (kJ/mol) done by Traps and Impulses since the last
    /// scene load or clear (`OBS_EXT_WORK`). Never read by the dynamics.
    pub ext_work: f64,
    /// Subatomic_Layer on (subatomic-expansion D1, Req 1.1): set at scene
    /// load to `scene.subatomic || cfg.subatomic`, at `wasm_init` to
    /// `cfg.subatomic`, and by `wasm_set_subatomic` / `--subatomic` until
    /// the next load. `step_frame_inner` runs `subatomic::subatomic_frame`
    /// only while set. Not part of `state_hash` or the Snapshot.
    pub subatomic: bool,
    /// Atom_Composition (Z, N, e) per slot (subatomic-expansion D2, Req 2.1,
    /// `physics::composition`), sized to `MAX_ATOMS` here and filled by every
    /// loader from `el_idx` as Natural_Mode metadata. The Excitation_Engine
    /// reads Z and e only inside the layer gate; `state_hash` does not read
    /// it, and the Snapshot exports it read-only.
    pub comp: super::composition::Composition,
    /// Electronic excitation state (subatomic task 5.2, Component 7): the
    /// discrete level code, sampled lifetime in frame boundaries, and exact
    /// absorbed energy (keV) per atom. Fixed-capacity buffers allocated by
    /// `State::new`; empty while the layer is off and outside `state_hash`.
    pub level: Vec<u8>,
    pub level_timer: Vec<f32>,
    pub level_energy: Vec<f64>,
    /// Xray_Engine state (subatomic task 7.4, Component 8): one possible
    /// K-shell vacancy per atom and this frame's aggregated electron
    /// decelerations. Fixed-capacity, outside `state_hash` and the Snapshot.
    pub xray: super::xray::Xray,
    /// Composition_API queue (subatomic task 1.9, `physics::composition_api`):
    /// `tickle` appends `(frame, slot, op)` while the Subatomic_Layer is on,
    /// `subatomic_frame` drains it at pipeline step 8. Empty while the layer
    /// is off; not part of `state_hash`.
    pub pending_ops: [super::composition_api::PendingOp; super::composition_api::MAX_PENDING_OPS],
    pub n_pending: usize,
    /// This frame's Composition_Events, `MAX_COMP_EVENTS ×
    /// COMP_EVENT_STRIDE` f64 (`composition_api::CE_*` columns); `n_comp`
    /// of them are valid. Cleared by the drain; never written with the
    /// layer off.
    pub comp_events: Vec<f64>,
    pub n_comp: usize,
    /// Composition_API counters since the load: event overflow, queue-full
    /// drops, stale ops.
    pub comp_stats: super::composition_api::CompStats,
    /// Energy ledger (subatomic task 3.1, `physics::ledger`): booked by the
    /// Composition_API and the O step and written by `subatomic_frame` while
    /// the Subatomic_Layer is on; the reset value while it is off. Fixed
    /// size; not part of `state_hash`, `st.obs` or the Snapshot.
    pub ledger: super::ledger::Ledger,
    /// Decay_Clock factor s (subatomic task 3.2, D11, `physics::decay`): it
    /// multiplies every decay constant and nothing else. 1 (real
    /// half-lives) after every load; 0 turns decays off.
    pub decay_scale: f64,
    /// This frame's Decay_Events, `MAX_DECAY_LOG × DECAY_EVENT_STRIDE` f64
    /// (`decay::DE_*` columns); `n_decay` of them are valid. Cleared by
    /// `decay::step`; never written with the layer off. Not in `state_hash`.
    pub decay_log: Vec<f64>,
    pub n_decay: usize,
    /// Decay_Engine counters since the load (steps, log overflow, void EC).
    pub decay_stats: super::decay::DecayStats,
    /// β spectra and phase-space factors of the Full_Tier β steps met so far
    /// (`beta_spectrum::BetaCache`), preallocated here.
    pub beta_cache: super::beta_spectrum::BetaCache,
    /// Radiation_Particles (subatomic task 3.5, D6, `physics::particles`):
    /// the capped SoA, preallocated here, and its per-run id counter, which
    /// only a new State (scene load, `wasm_init`) resets. Empty while the
    /// layer is off; not part of `state_hash`.
    pub particles: super::particles::Particles,
    /// Per slot, the id of the Radiation_Particle the atom was made from
    /// (subatomic task 3.21: a stopped proton or α, `particle_stop::settle`),
    /// or `atom_add::NOT_BORN`. Cleared by `atom_add::place` and
    /// `wasm_remove_atom`; `get_born_atoms` lists it for the Sim_Worker's ids.
    /// Not part of `state_hash` or the Snapshot.
    pub born: Vec<u32>,
    /// Particle_Interaction state (subatomic task 3.9, `physics::interact`):
    /// the per-slot interaction stamps and frame-start velocities of the
    /// Impulse_Channel cap, the `pe_jump` force buffer, the frame's
    /// Interaction_Events and the counters. Preallocated here; not part of
    /// `state_hash` or the Snapshot.
    pub interact: super::interact::Interact,
    /// Cross_Section_Scale k (subatomic task 3.23, `physics::capture`): it
    /// multiplies every capture cross section and nothing else. 1 (the
    /// tabulated cross sections) after every load unless the scene sets its
    /// own (`scenes::SCENE_LAYERS`, task 3.33); 0 turns capture off.
    pub xs_scale: f64,
    /// Neutron capture state (task 3.23): the frame's Capture_Events, the
    /// counters and the last event. Preallocated here; not part of
    /// `state_hash`, `st.obs` or the Snapshot.
    pub capture: super::capture::Capture,
    /// Per slot, the Unbound_Breakup steps of the current frame (task 3.23,
    /// `breakup::Marks`), so a capture's breakup continues the draw keys.
    pub breakup_marks: super::breakup::Marks,
    /// Range_Scale R_s (subatomic task 3.27, `physics::stopping`): the
    /// implicit chamber gas is dry air of density ρ·R_s, so every
    /// charged-particle range is divided by R_s. `RANGE_SCALE_DEFAULT`
    /// (7.25·10⁷: a 5 MeV α stops in 500 pm) after every load; 0 turns the
    /// medium off (no slowing, no scattering).
    pub range_scale: f64,
    /// This frame's track vertices and Photon_Rays (task 3.27,
    /// `physics::tracks`) and their counters, the Particle_Births (task
    /// 13.1) and the Photolysis_Record (task 15.8). Preallocated here; not
    /// part of `state_hash`; the Snapshot carries them through the Sim_Worker.
    pub tracks: super::tracks::Tracks,
    /// The loaded scene's particle beam (`Ignition::Beam`,
    /// `physics::beam::scene_step`), or None. Nucleon scenes and the
    /// X-ray tube's electron beam share this read-only schedule. Set at the
    /// load only; not part of `state_hash`.
    pub scene_beam: Option<super::beam::SceneBeam>,
    /// The Scene_Beam_Switch (subatomic task 15.5, `beam::set_scene_beam`):
    /// while false, `beam::scene_step` emits no burst. True after every load
    /// and `wasm_init`; only the `sceneBeam` Command changes it. Not part of
    /// `state_hash`, as `decay_scale` is not.
    pub scene_beam_on: bool,
}

impl State {
    pub fn new() -> Self {
        State {
            atoms: vec![0.0; MAX_ATOMS * ATOM_STRIDE],
            reax: vec![0.0; MAX_ATOMS * REAX_STRIDE],
            active: vec![false; MAX_ATOMS],
            n_atoms: 0,
            slots: Vec::with_capacity(MAX_ATOMS),
            bonds: vec![0.0; MAX_BONDS * BOND_STRIDE],
            n_bonds: 0,
            angles: vec![0.0; MAX_ANGLES * ANGLE_STRIDE],
            n_angles: 0,
            angles_dirty: false,
            pair_table: EMPTY_PAIR_TABLE.to_vec(),
            pair_base: EMPTY_PAIR_TABLE.to_vec(),
            el_table: vec![0.0; N_ELEMENTS * EL_STRIDE],
            el_idx: vec![0usize; MAX_ATOMS],
            cooldowns: vec![0u32; MAX_ATOMS],
            drag_slot: None,
            drag_x: 0.0,
            drag_y: 0.0,
            width_pm: 2000.0,
            height_pm: 1200.0,
            pad_pm: 75.0,
            depth_pm: 600.0,
            k_iso: 0.0,
            bath_temp: 298.0,
            morse_scale: 1.0,
            gamma: 0.30,
            c1: libm::exp(-0.30_f64 * DT),
            c2: {
                let c1 = libm::exp(-0.30_f64 * DT);
                (1.0 - c1 * c1).sqrt()
            },
            frame_count: 0,
            events: vec![0i32; MAX_EVENTS * EVENT_STRIDE],
            n_events: 0,
            positions: vec![0.0; MAX_ATOMS * 3],
            reported: vec![0u64; MAX_ATOMS * PAIR_WORDS],
            report_next: vec![0u64; MAX_ATOMS * PAIR_WORDS],
            transitions: vec![0.0; MAX_TRANSITIONS * TRANSITION_STRIDE],
            n_transitions: 0,
            spark_cooldown: 0,
            scene_id: None,
            spark_ke_thresh: 0.0,
            cell_list: CellList::new(),
            morse_seed: vec![0.0; MAX_BONDS * MORSE_SEED_STRIDE],
            n_morse_seed: 0,
            cfg: DEFAULT_CONFIG,
            scratch: Scratch::new(),
            obs: [0.0; OBS_LEN],
            overflow: 0,
            virial: 0.0,
            pe: 0.0,
            pe_on: false,
            align: DEFAULT_CONFIG.align,
            rng_seed: 0,
            pulse_end: u64::MAX,
            pulse_restore_temp: 0.0,
            formal: vec![0i8; MAX_ATOMS],
            formal_dirty: false,
            qeq_due: false,
            qeq: super::qeq::QeqStats::default(),
            traps: vec![0.0; MAX_TRAPS * TRAP_STRIDE],
            trap_members: vec![0u32; MAX_TRAPS * MAX_TRAP_MEMBERS],
            n_traps: 0,
            ext_work: 0.0,
            subatomic: DEFAULT_CONFIG.subatomic,
            comp: super::composition::Composition::new(),
            level: vec![0; MAX_ATOMS],
            level_timer: vec![0.0; MAX_ATOMS],
            level_energy: vec![0.0; MAX_ATOMS],
            xray: super::xray::Xray::new(),
            pending_ops: [super::composition_api::PendingOp::default();
                super::composition_api::MAX_PENDING_OPS],
            n_pending: 0,
            comp_events: vec![
                0.0;
                super::composition_api::MAX_COMP_EVENTS
                    * super::composition_api::COMP_EVENT_STRIDE
            ],
            n_comp: 0,
            comp_stats: super::composition_api::CompStats::default(),
            ledger: super::ledger::Ledger::default(),
            decay_scale: 1.0,
            decay_log: vec![0.0; super::decay::MAX_DECAY_LOG * super::decay::DECAY_EVENT_STRIDE],
            n_decay: 0,
            decay_stats: super::decay::DecayStats::default(),
            beta_cache: super::beta_spectrum::BetaCache::new(),
            particles: super::particles::Particles::new(),
            born: vec![super::atom_add::NOT_BORN; MAX_ATOMS],
            interact: super::interact::Interact::new(),
            xs_scale: 1.0,
            capture: super::capture::Capture::new(),
            breakup_marks: super::breakup::Marks::new(),
            range_scale: super::stopping::RANGE_SCALE_DEFAULT,
            tracks: super::tracks::Tracks::new(),
            scene_beam: None,
            scene_beam_on: true,
        }
    }

    /// Select a KernelConfig_Preset by name. Unknown names leave the active
    /// config unchanged and return a message listing the valid names.
    pub fn set_config(&mut self, name: &str) -> Result<(), String> {
        let cfg = super::config::find_config(name)
            .ok_or_else(|| super::config::unknown_config_msg(name))?;
        if cfg.elec.is_long() && self.n_atoms > super::elec::DSF_LONG_MAX_ATOMS {
            return Err(format!(
                "config '{name}' needs at most {} atoms; the scene has {}",
                super::elec::DSF_LONG_MAX_ATOMS,
                self.n_atoms
            ));
        }
        if self.n_atoms > 0 {
            super::elec_ewald::check_box(&cfg.elec, self.width_pm, self.height_pm, self.depth_pm)
                .map_err(|m| format!("config '{name}': {m}"))?;
        }
        for o in self.cfg.pair_overrides {
            if let Some(k) = super::config::override_index(o) {
                self.pair_table[k] = self.pair_base[k];
            }
        }
        if self.cfg.spin_orbit != super::config::SpinOrbit::None {
            // Undo the `so-quench` D_e rebase (every D_e cell it may touch).
            for k in (0..N_ELEMENTS * N_ELEMENTS).map(|p| p * PAIR_STRIDE) {
                self.pair_table[k] = self.pair_base[k];
            }
        }
        self.cfg = cfg;
        self.align = cfg.align;
        self.apply_pair_overrides();
        Ok(())
    }
    /// Scene-load check of the active Electrostatics_Solver against the box
    /// (`elec_ewald::check_box`): Err names the box and the `kmax` an Ewald
    /// preset would need. Ok for every other method.
    pub fn elec_box_check(&self) -> Result<(), String> {
        super::elec_ewald::check_box(&self.cfg.elec, self.width_pm, self.height_pm, self.depth_pm)
    }
    /// Load a pair table (`PAIR_STRIDE` values per pair) and apply the active
    /// preset's `pair_overrides` over it. A table of `PAIR_TABLE_LEN` values
    /// is in the `N_ELEMENTS` layout; any other length is a 16-element table
    /// (`pair_table.inc`, legacy JSON scenes) and is remapped
    /// (`remap_pair_table_v1`), so every format accepted before the element
    /// expansion loads the same cells (Req 1.6).
    pub fn load_pair_table(&mut self, src: &[f64]) {
        if src.len() == PAIR_TABLE_LEN {
            self.pair_base.copy_from_slice(src);
            self.pair_table.copy_from_slice(src);
        } else {
            remap_pair_table_v1(&mut self.pair_base, src);
            remap_pair_table_v1(&mut self.pair_table, src);
        }
        self.apply_pair_overrides();
    }
    fn apply_pair_overrides(&mut self) {
        for o in self.cfg.pair_overrides {
            if let Some(k) = super::config::override_index(o) {
                self.pair_table[k] = o.value;
            }
        }
        if self.cfg.spin_orbit != super::config::SpinOrbit::None {
            // `so-quench` well-depth rebase (Req 39.7): D_e += ε_A + ε_B − ε_AB
            // on every bonding (non-noble, D_e > 0) pair, over the overrides.
            for a in 0..N_ELEMENTS {
                for b in a..N_ELEMENTS {
                    let k = (a * N_ELEMENTS + b) * PAIR_STRIDE;
                    if self.pair_table[k + 3] > 0.5 || self.pair_table[k] <= 0.0 {
                        continue;
                    }
                    self.pair_table[k] += super::spin_orbit::rebase_de(a, b);
                }
            }
        }
    }
    /// Morse parameters of a seeded bond under the active preset. A value
    /// equal to the loaded table's (or 1.8× its De, the double-bond seed)
    /// follows a `pair_overrides` entry; any other value is the scene's own
    /// and is kept. Identity when the preset has no overrides.
    pub fn effective_bond(
        &self,
        ei: usize,
        ej: usize,
        de: f64,
        r0: f64,
        alpha: f64,
    ) -> (f64, f64, f64) {
        if self.cfg.pair_overrides.is_empty()
            && self.cfg.spin_orbit == super::config::SpinOrbit::None
        {
            return (de, r0, alpha);
        }
        let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
        let k = (a * N_ELEMENTS + b) * PAIR_STRIDE;
        let (base, eff) = (&self.pair_base[k..k + 3], &self.pair_table[k..k + 3]);
        let same = |x: f64, y: f64| (x - y).abs() <= 1e-9 * y.abs().max(1.0);
        let de = if same(de, base[0]) {
            eff[0]
        } else if same(de, 1.8 * base[0]) {
            1.8 * eff[0]
        } else {
            de
        };
        let r0 = if same(r0, base[1]) { eff[1] } else { r0 };
        let alpha = if same(alpha, base[2]) { eff[2] } else { alpha };
        (de, r0, alpha)
    }
    pub fn rebuild_slots(&mut self) {
        self.slots.clear();
        for i in 0..MAX_ATOMS {
            if self.active[i] {
                self.slots.push(i);
            }
        }
        self.n_atoms = self.slots.len();
    }

    pub fn push_event(&mut self, si: usize, sj: usize, kind: i32) {
        if self.n_events >= MAX_EVENTS {
            self.overflow += 1;
            return;
        }
        let b = self.n_events * EVENT_STRIDE;
        self.events[b] = si as i32;
        self.events[b + 1] = sj as i32;
        self.events[b + 2] = kind;
        self.n_events += 1;
    }
}

// ── Pure math helpers ─────────────────────────────────────────────────────────

#[inline]
pub fn xorshift64(s: &mut u64) -> u64 {
    *s ^= *s << 13;
    *s ^= *s >> 7;
    *s ^= *s << 17;
    *s
}

#[inline]
pub fn normal(rng: &mut u64) -> f64 {
    let u1 = ((xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)).max(1e-300);
    let u2 = (xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
    libm::sqrt(-2.0 * libm::log(u1)) * libm::cos(2.0 * std::f64::consts::PI * u2)
}

#[inline]
pub fn bond_order_sigma(r: f64, r0: f64) -> f64 {
    if r <= r0 {
        return 1.0;
    }
    let cutoff = 2.4 * r0;
    if r >= cutoff {
        return 0.0;
    }
    let s = (r - r0) / r0;
    libm::exp(-ABO * s * s)
}

/// π component: ReaxFF BO_pi = exp(p_bo3 * (r/r_pi)^p_bo4). r_pi=0 → no π.
#[inline]
pub fn bond_order_pi(r: f64, r_pi: f64, p_bo3: f64, p_bo4: f64) -> f64 {
    if r_pi < 1.0 {
        return 0.0;
    }
    let x = libm::pow(r / r_pi, p_bo4);
    libm::exp(p_bo3 * x)
}

#[inline]
pub fn bond_order_total(r: f64, r0: f64, r_pi: f64, p_bo3: f64, p_bo4: f64) -> f64 {
    bond_order_sigma(r, r0) + bond_order_pi(r, r_pi, p_bo3, p_bo4)
}

/// Returns (de, r0, alpha, noble, r_pi, p_bo3, p_bo4)
#[inline]
pub fn pair_params(st: &State, ei: usize, ej: usize) -> (f64, f64, f64, bool, f64, f64, f64) {
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    let base = (a * N_ELEMENTS + b) * PAIR_STRIDE;
    let de = st.pair_table[base];
    let r0 = st.pair_table[base + 1];
    let alpha = st.pair_table[base + 2];
    let noble = st.pair_table[base + 3] > 0.5;
    let r_pi = st.pair_table[base + 4];
    let p_bo3 = st.pair_table[base + 5];
    let p_bo4 = st.pair_table[base + 6];
    (de, r0, alpha, noble, r_pi, p_bo3, p_bo4)
}

/// Minimum-image displacement under PBC.
#[inline]
pub fn mic(dx: f64, dy: f64, dz: f64, w: f64, h: f64, d: f64) -> (f64, f64, f64) {
    let dx = dx - w * (dx / w).round();
    let dy = dy - h * (dy / h).round();
    let dz = if d > 0.0 {
        dz - d * (dz / d).round()
    } else {
        dz
    };
    (dx, dy, dz)
}

/// Look up per-atom-pair Morse override. Returns (de, r0, alpha) or None.
#[inline]
pub fn morse_override(st: &State, i: usize, j: usize) -> Option<(f64, f64, f64)> {
    let (a, b) = if i < j { (i, j) } else { (j, i) };
    for k in 0..st.n_morse_seed {
        let base = k * MORSE_SEED_STRIDE;
        let si = st.morse_seed[base] as usize;
        let sj = st.morse_seed[base + 1] as usize;
        if si == a && sj == b {
            return Some((
                st.morse_seed[base + 2],
                st.morse_seed[base + 3],
                st.morse_seed[base + 4],
            ));
        }
    }
    None
}
#[cfg(test)]
mod cell_list_tests {
    use super::*;
    /// Deterministic positions in [−L, 2L) per axis, plus every cell edge
    /// k·R_CUT (and its neighbours one ulp either side) on each axis.
    fn positions(w: f64, h: f64, d: f64, n: usize) -> Vec<f64> {
        let mut atoms = vec![0.0; MAX_ATOMS * ATOM_STRIDE];
        let mut s = 0x9E37_79B9_7F4A_7C15u64;
        let mut u = || {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            (s >> 11) as f64 / (1u64 << 53) as f64
        };
        let dz = if d > 0.0 { d } else { R_CUT };
        for i in 0..n {
            let b = i * ATOM_STRIDE;
            atoms[b] = (3.0 * u() - 1.0) * w;
            atoms[b + 1] = (3.0 * u() - 1.0) * h;
            atoms[b + 2] = (3.0 * u() - 1.0) * dz - dz * 0.5;
        }
        let mut i = n;
        let mut k = 0.0;
        while k <= w.max(h).max(dz) && i + 3 <= MAX_ATOMS {
            for (o, x) in [k.next_down(), k, k.next_up()].into_iter().enumerate() {
                let b = (i + o) * ATOM_STRIDE;
                atoms[b] = x;
                atoms[b + 1] = x;
                atoms[b + 2] = x - dz * 0.5;
            }
            i += 3;
            k += R_CUT;
        }
        atoms
    }
    /// G18 (Req 23.5): in boxes whose sides are multiples of 800 pm,
    /// `cells_uniform` gives the same cell counts, the same cell for every
    /// atom, and the same head/next chains as the legacy layout.
    #[test]
    fn uniform_cells_match_legacy_on_800_multiples() {
        let sides = [800.0, 1600.0, 2400.0, 3200.0, 4000.0, 6400.0, 12000.0];
        let slots: Vec<usize> = (0..MAX_ATOMS).collect();
        for &w in &sides {
            for &h in &sides {
                for &d in [0.0, 800.0, 2400.0, 4800.0].iter() {
                    let atoms = positions(w, h, d, MAX_ATOMS / 2);
                    let mut a = CellList::new();
                    let mut b = CellList::new();
                    a.rebuild_from(&atoms, &slots, w, h, d, false);
                    b.rebuild_from(&atoms, &slots, w, h, d, true);
                    assert_eq!((a.nx, a.ny, a.nz), (b.nx, b.ny, b.nz), "box {w}×{h}×{d}");
                    assert_eq!(a.cell_of, b.cell_of, "box {w}×{h}×{d}");
                    assert_eq!(a.next, b.next, "box {w}×{h}×{d}");
                    assert_eq!(a.head, b.head, "box {w}×{h}×{d}");
                }
            }
        }
    }
    /// Non-multiples: n = floor(L/R_CUT) cells, each ≥ R_CUT wide, never more
    /// cells than the legacy ceil layout; a box below R_CUT has one cell.
    #[test]
    fn uniform_axis_widths() {
        assert_eq!(uniform_axis(800.0), (1, 800.0));
        assert_eq!(uniform_axis(3000.0), (3, 1000.0));
        assert_eq!(uniform_axis(4100.0), (5, 820.0));
        assert_eq!(uniform_axis(6400.0), (8, 800.0));
        assert_eq!(uniform_axis(R_CUT * 4.0 - 1e-9).0, 3);
        for k in 0..2000 {
            let e = R_CUT + k as f64 * 7.3;
            let (n, cw) = uniform_axis(e);
            assert!(
                cw >= R_CUT && n <= (e / R_CUT).ceil() as usize,
                "e {e}: n {n} cw {cw}"
            );
            assert!(
                n == 1 || e / ((n + 1) as f64) < R_CUT,
                "e {e}: n {n} not maximal"
            );
        }
        let atoms = positions(500.0, 500.0, 300.0, 64);
        let slots: Vec<usize> = (0..64).collect();
        let mut c = CellList::new();
        c.rebuild_from(&atoms, &slots, 500.0, 500.0, 300.0, true);
        assert_eq!((c.nx, c.ny, c.nz), (1, 1, 1));
    }
}
