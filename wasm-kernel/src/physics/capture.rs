// QAS physics — neutron and proton capture (subatomic-expansion tasks 3.23
// and 3.24; design Component 18, OD11, OD15; Req 31.4–31.7, 32.1, 32.2, 32.5,
// 6.1, 6.2).
//
// Where. Inside the transport walk (`particles::transport`, pipeline step 8),
// for every live neutron and per 25 pm segment of its walk, as the charged
// particles' interactions are (`interact`). The candidates are the atoms
// whose closest approach to the neutron's straight track falls in the
// segment at an impact parameter b < r_int = `R_INT_PM` = 100 pm, from
// `st.cell_list` (`interact::each_candidate`, the same rule and cells; the
// list is rebuilt from the current positions when a neutron lives,
// `begin`). One pass meets an atom once; on its first walk a neutron skips
// the atom it was born at.
//
// Decision (Req 31.4, 31.9; Property 26). At the c-th candidate of the
// neutron's walk in this frame, with the Capture_Table row of the atom's
// (Z, N) (`lookup`):
//
//   p = 1 − exp(−σ(E)·k/(π r_int²)),  σ(E) = σ_th·√(E_th/E),  E_th = 0.0253 eV,
//
// σ_th the table's thermal (2200 m/s) cross section in barns (1 b = 10⁻⁴ pm²),
// E the neutron's kinetic energy in the atom's rest frame, ½m_n|v_n − v_atom|²
// (so σ ∝ 1/v of the relative speed), and k the Cross_Section_Scale
// `st.xs_scale`. The neutron is captured when the keyed draw
// u = uniform(seed, Capture, frame, 0, neutron id, `K_CANDIDATE` + c) < p, and
// the first such candidate captures. c counts every candidate met in the
// frame's walk, so a draw's key never depends on another's outcome; a
// candidate with no capture (no row, another channel, a limit, σ_th = 0)
// takes no draw. With k = 0 nothing is tested.
//
// The Capture_Table (task 3.22, `../tables/capture.inc`, Sears 1992 via NIST
// NCNR). A nuclide with no row does not capture. Only `CAPTURE_NG` rows are
// radiative capture: an `np` (³He, ¹⁴N), `na` (⁶Li, ¹⁰B, ¹⁷O) or `nf` (²³³U,
// ²³⁵U, ²³⁹Pu) row absorbs by a channel v1 does not model (OD11), so the
// neutron flies on and the encounter is counted (`CaptureStats::other_channel`).
// A `LIMIT` row (⁹⁸Ru < 8 b, ¹²⁸Xe < 8 b, ¹³⁰Xe < 26 b, ²⁰⁰Hg < 60 b) gives
// only an upper bound, so it does not capture either (decision; counted in
// `limit`): capturing at the bound would overstate the rate, and ¹²⁸Xe, the
// β⁻ daughter of ¹²⁸I, would then take neutrons faster than ¹²⁷I (6.15 b).
//
// Merge (Req 31.5). The atom of (Z, N) becomes the Compound_Nucleus (Z, N + 1)
// through `apply_op(.., AddN, Cause::NucleonCapture)` (cause 5, the user-op
// validation; the CE line names it `nucleonCapture`). Its momentum is the
// sum P = M·v + p_n (the neutron relativistic, the atom Newtonian, as in
// `decay_products`), and its excitation is
//
//   E* = S_n + (½M|v|² + T_n − |P|²/2M′),
//   S_n = (M(Z, N) + m_n − M(Z, N + 1))·c²,
//
// the Separation_Energy from the composition masses (the CE line's dE is
// −S_n) plus the kinetic energy the inelastic merge loses, which is the
// centre-of-mass energy. M and M′ are the MD masses before and after.
//
// De-excitation (OD15, illustrative). E* leaves as n_γ photons through the γ
// decay's cascade (`decay::gamma_cascade`): each photon is a two-body
// emission from the recoiling nucleus with exact energy and momentum. n_γ is
// 1 for a product with A ≤ `NO_EXCITED_A` = 4 (²H, ³H, ³He and ⁴He have no
// bound excited state, so ¹H(n,γ)²H gives its single 2.2 MeV line), else 1,
// 2 or 3 from draw k = `K_COUNT`. With two photons the first takes the share
// u·E* (u from k = `K_SHARE`), with three the shares are the gaps of the two
// sorted uniforms k = `K_SHARE`, `K_SHARE` + 1 (uniform on the simplex),
// and the last photon takes the rest. Photon j's direction is
// isotropic(seed, Capture, frame, `SUB_PHOTON`, neutron id, 2j).
//
// Recoil (Szilard–Chalmers). The atom's velocity becomes P_final/M′ through
// the Impulse_Channel cap of task 3.9 (`interact::kick`): its change over the
// frame's interactions is at most `decay_products::recoil_cap(M′)`, and the
// excess kinetic energy, with its momentum, goes to the ledger's `medium`
// (`CXF_CAPPED`). One 6.8 MeV γ gives ¹²⁸I 195 eV, of which it keeps 20.7 eV
// (2000 kJ/mol), still far above any bond, so the atom leaves its molecule.
//
// Compound_Nucleus outcomes. A bound product keeps the neutron; a
// radioactive one (¹²⁸I) decays through the Decay_Engine from the next
// boundary (Req 31.6). An unbound product (⁴He + n → ⁵He; no table row with
// σ_th > 0 makes one, so only a test reaches it) emits no γ: its breakup
// runs at this boundary (`breakup::run_with`), from the step count the slot
// already has in this frame (`breakup::steps_taken`, so no breakup key is
// reused), and owes the deficit −E*, which the outside lends here and the
// breakup repays (`Ledger::supplied`), so the shed neutron takes the
// capture's centre-of-mass energy (the breakup's 1 keV floor applies).
//
// Ledger (Component 6). `apply_op` books dE = −S_n into `rest_mass` (the
// neutron's rest energy, counted there while it flew, joins the atom); the
// neutron's T_n leaves `particle_ke`, the photons' energy enters it, an
// unspawned photon goes to `escaped`, the cap to `medium`, and the atom's
// kinetic energy is read from the atoms, so the sum is unchanged to the
// rounding of the solve. The PE jump of the composition change (none for an
// (n,γ): the element and the charge stay) joins the transport stage's.
//
// Proton capture (task 3.24, Req 32.1, 32.2, 32.5; Property 26). A proton is
// a charged particle, so its walk also runs the ionisation encounters of
// task 3.9 (`interact::segment`). Order in a segment (decision): the capture
// test first, on the kinetic energy the proton brings into the segment, then,
// if it was not captured, the segment's ionisation encounters; a capture ends
// the walk. With no capture the walk is task 3.9's bit for bit. At the c-th
// candidate the proton's centre-of-mass kinetic energy relative to the atom
// is the invariant E_cm = √s − m_p c² − M c² (`cm_kev`, the proton
// relativistic, the atom Newtonian with its MD mass M), and the
// Coulomb_Barrier of the two nuclei is
//
//   V_C = 1.44 MeV·fm·Z₁Z₂/R,  R = r₀(A₁^⅓ + A₂^⅓),  r₀ = 1.2 fm
//
// (`barrier_kev`; Z₁ = A₁ = 1: 10.553 MeV for ¹²⁷I, 0.600 MeV for ¹H). The
// cross section is the sharp-cutoff classical fusion one times the
// illustrative radiative share f_γ = 10⁻² (OD15):
//
//   σ_pγ(E_cm) = f_γ·πR²·(1 − V_C/E_cm) for E_cm > V_C, and 0 otherwise,
//
// (`sigma_pg_b`, in barns, 1 b = 100 fm²) and p = 1 − exp(−σ_pγ·k/(π r_int²))
// with the same Cross_Section_Scale k. At or below the barrier nothing is
// drawn and the encounter is counted (`CaptureStats::below_barrier`), so no
// thermal proton is ever captured, at any k (Req 32.5; tunnelling is
// deferred, Future Work 5). Above it the draw is uniform(seed, Capture,
// frame, `SUB_PROTON`, proton id, `K_CANDIDATE` + c), and a capture merges
// the proton through `apply_op(.., AddP, Cause::NucleonCapture)` into
// (Z + 1, N) with the electrons unchanged, so the atom's charge rises by
// one. E* = S_p + the merge's lost kinetic energy, S_p = (M(Z, N) + m_p −
// M(Z + 1, N))·c² from the composition masses, leaves through the same
// cascade, or the breakup when (Z + 1, N) is unbound (p + ¹H → ²He). The
// count and split draws take sub `SUB_PROTON` with a neutron's k, and the
// photon directions sub `SUB_PROTON_PHOTON`. E* − S_p is the merge's lost
// kinetic energy in the simulation's mechanics, which closes the energy; it
// differs from E_cm by the Newtonian merge at order T²/Mc² (53 keV below it
// for a 20 MeV proton on ²H), which moves no decision.
//
// The PE jump of a proton capture (the new element and charge) is booked by
// the transport stage's `ionization` target (`pe_jump`, task 3.9), as the
// kernel-born H⁺ of a stopped proton is: either way the proton's charge
// enters the force field there.
//
// Log and counters. Each capture writes one Capture_Event (`CX_*`,
// `MAX_CAPTURE_LOG` per frame, more counted): the CLI `NC` lines under
// `--events`, `wasm_capture_log`, the worker's `captureLog` read. The
// counters (`CaptureStats`, with the last event) are the capture part of the
// Observables, read through `wasm_capture_stats` and the CLI `[capture]`
// line, outside `st.obs`, so the layer-off Observables (`OBS_LEN` 12) are
// unchanged. With the Subatomic_Layer off nothing here runs; nothing here
// allocates.
use super::breakup;
use super::composition;
use super::composition_api::{self as api, Cause, Op, U_C2_KJ_MOL};
use super::decay::{self, GammaKeys, KJ_PER_KEV};
use super::decay_products::{p_of, Recoil, Tally, MAX_GAMMAS};
use super::interact;
use super::ledger::Col;
use super::particles::{self, Kind, C_PM_PER_FS, FRAME_FS};
use super::qeq::KJ_PER_EV;
use super::rng::{self, Stream};
use super::types::*;

include!("../tables/capture.inc");

/// e²/4πε₀ as the design's 1.44 MeV·fm, in keV·fm (task 3.24).
pub const E2_KEV_FM: f64 = 1440.0;
/// r₀ (fm) of the touching radius R = r₀(A₁^⅓ + A₂^⅓).
pub const R0_FM: f64 = 1.2;
/// f_γ: the illustrative radiative share of the geometric cross section (OD15).
pub const F_GAMMA: f64 = 1e-2;
/// fm² per barn.
pub const FM2_PER_BARN: f64 = 100.0;
/// Sub key of a proton's decision, γ count and split draws (a neutron's are sub 0).
pub const SUB_PROTON: u32 = 2;
/// Sub key of a proton capture's photon directions (a neutron's are `SUB_PHOTON`).
pub const SUB_PROTON_PHOTON: u32 = 3;

/// Interaction radius r_int (pm): the largest impact parameter of a capture.
pub const R_INT_PM: f64 = interact::R_INT_PM;
/// E_th (eV): the kinetic energy of a 2200 m/s neutron, where σ_th is tabulated.
pub const E_TH_EV: f64 = 0.0253;
/// One barn in pm² (10⁻²⁸ m²).
pub const BARN_PM2: f64 = 1e-4;
/// Sub 0 draw k of the γ count (1–3).
pub const K_COUNT: u32 = 1;
/// Sub 0 draw k of the γ energy split (k and k + 1).
pub const K_SHARE: u32 = 2;
/// Sub 0 draw k of the decision at candidate c: `K_CANDIDATE` + c.
pub const K_CANDIDATE: u32 = 4;
/// Sub key of the photon directions (k = 2j, 2j + 1 for photon j).
pub const SUB_PHOTON: u32 = 1;
/// Photons a capture's cascade emits at most (OD15).
pub const MAX_CAPTURE_GAMMAS: usize = 3;
/// A product of mass number at most this has no bound excited state: one photon.
pub const NO_EXCITED_A: u32 = 4;
/// Capture_Events kept per frame; more are counted.
pub const MAX_CAPTURE_LOG: usize = 256;
/// f64 per Capture_Event: `[frame, particle, kind, slot, z0, n0, z1, n1,
/// b_pm, e_rel_ev, sigma_b, p, s_kev, e_star_kev, n_gamma, first_photon,
/// e1_kev, e2_kev, e3_kev, recoil_kev, medium_kev, flags]`.
pub const CX_STRIDE: usize = 22;
pub const CX_FRAME: usize = 0;
/// The captured nucleon's per-run id and kind code.
pub const CX_PARTICLE: usize = 1;
pub const CX_KIND: usize = 2;
/// The atom and its (Z, N) before and after.
pub const CX_SLOT: usize = 3;
pub const CX_Z0: usize = 4;
pub const CX_N0: usize = 5;
pub const CX_Z1: usize = 6;
pub const CX_N1: usize = 7;
/// Impact parameter (pm).
pub const CX_B_PM: usize = 8;
/// A neutron's kinetic energy in the atom's frame, or a proton's
/// centre-of-mass kinetic energy E_cm (eV).
pub const CX_E_REL_EV: usize = 9;
/// The Capture_Table σ_th or a proton's σ_pγ(E_cm) (b, without k), and the
/// probability the draw fell below.
pub const CX_SIGMA_B: usize = 10;
pub const CX_P: usize = 11;
/// The Separation_Energy S_n or S_p and the excitation E* (keV).
pub const CX_S_KEV: usize = 12;
pub const CX_E_STAR_KEV: usize = 13;
/// Photons emitted, the id of the first (−1 for none) and their energies (keV).
pub const CX_N_GAMMA: usize = 14;
pub const CX_FIRST_PHOTON: usize = 15;
pub const CX_E_GAMMA: usize = 16;
/// ½M′|Δv|² of the atom after the cap, and the cap's deposit (keV).
pub const CX_RECOIL_KEV: usize = 19;
pub const CX_MEDIUM_KEV: usize = 20;
/// `CXF_*` bits.
pub const CX_FLAGS: usize = 21;
/// The atom's velocity change hit the cap; the excess went to `medium`.
pub const CXF_CAPPED: u32 = 1;
/// A photon found no room in the buffer and left as escaped energy.
pub const CXF_UNSPAWNED: u32 = 2;
/// The product was unbound: its Unbound_Breakup followed, with no γ.
pub const CXF_BREAKUP: u32 = 4;
/// Two or three photons split E* by the illustrative draws (OD15).
pub const CXF_SPLIT: u32 = 8;
/// The Cross_Section_Scale is not 1: the probability is illustrative (Req 31.7).
pub const CXF_SCALED: u32 = 16;
/// σ_th comes from a mono-isotopic element row of the table.
pub const CXF_ELEMENT_ROW: u32 = 32;

/// Counters since the load: the capture part of the Observables.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CaptureStats {
    /// Atoms within r_int of a neutron's or a proton's segment (every candidate).
    pub encounters: u64,
    /// Captures of both kinds.
    pub captured: u64,
    /// Encounters with an `np`, `na` or `nf` row (absorbed by a channel v1 does not model).
    pub other_channel: u64,
    /// Encounters with a `LIMIT` row (not captured).
    pub limit: u64,
    /// Captures whose product was unbound and broke up.
    pub breakups: u64,
    /// Captures whose recoil hit the cap.
    pub capped: u64,
    /// Capture photons booked as escaped for want of room.
    pub unspawned: u64,
    /// Capture_Events not logged (the frame's log was full).
    pub overflow: u64,
    /// Proton captures (task 3.24), counted in `captured` too.
    pub protons: u64,
    /// Proton encounters at or below the Coulomb_Barrier: no draw, no capture.
    pub below_barrier: u64,
}

/// Capture state (`State::capture`), preallocated by `State::new`.
#[derive(Clone, Debug, PartialEq)]
pub struct Capture {
    /// This frame's Capture_Events.
    pub log: Vec<f64>,
    pub n_log: usize,
    pub stats: CaptureStats,
    /// The last Capture_Event since the load (zeros before the first).
    pub last: [f64; CX_STRIDE],
}

impl Default for Capture {
    fn default() -> Self { Self::new() }
}

impl Capture {
    pub fn new() -> Self {
        Capture { log: vec![0.0; MAX_CAPTURE_LOG * CX_STRIDE], n_log: 0, stats: CaptureStats::default(),
                  last: [0.0; CX_STRIDE] }
    }
}

/// What the Capture_Table says of a (Z, N).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Lookup {
    /// No row: no capture.
    NoRow,
    /// An `np`, `na` or `nf` row (`CAPTURE_*` code): not captured in v1.
    Channel(u8),
    /// A `LIMIT` row: σ_th below this bound (b); not captured.
    Limit(f64),
    /// A radiative-capture row: σ_th (b) and its `CAPTURE_FLAG_*` bits.
    Sigma(f64, u8),
}

/// The Capture_Table row of (Z, N), read in place.
pub fn row(z: u8, n: u16) -> Option<&'static (u8, u8, f64, u8, u8)> {
    let n = u8::try_from(n).ok()?;
    CAPTURE.binary_search_by_key(&(z, n), |r| (r.0, r.1)).ok().map(|k| &CAPTURE[k])
}

/// The capture rule of (Z, N) (see the module comment).
pub fn lookup(z: u8, n: u16) -> Lookup {
    match row(z, n) {
        None => Lookup::NoRow,
        Some(r) if r.3 != CAPTURE_NG => Lookup::Channel(r.3),
        Some(r) if r.4 & CAPTURE_FLAG_LIMIT != 0 => Lookup::Limit(r.2),
        Some(r) => Lookup::Sigma(r.2, r.4),
    }
}

/// p = 1 − exp(−σ(E)·k/(π r_int²)) with σ(E) = σ_th·√(E_th/E) (Req 31.4):
/// `sigma_b` the thermal σ_th in barns, `e_ev` the relative kinetic energy,
/// `k` the Cross_Section_Scale. 1 for E = 0 (σ grows without bound).
pub fn probability(sigma_b: f64, e_ev: f64, k: f64) -> f64 {
    let sigma_pm2 = sigma_b * libm::sqrt(E_TH_EV / e_ev) * BARN_PM2;
    p_area(sigma_pm2, k)
}

/// 1 − exp(−σ·k/(π r_int²)) for σ in pm².
fn p_area(sigma_pm2: f64, k: f64) -> f64 {
    -libm::expm1(-sigma_pm2 * k / (core::f64::consts::PI * R_INT_PM * R_INT_PM))
}

/// R = r₀(A₁^⅓ + A₂^⅓) (fm): the distance at which two nuclei touch.
pub fn radius_fm(a1: u32, a2: u32) -> f64 { R0_FM * (libm::cbrt(a1 as f64) + libm::cbrt(a2 as f64)) }

/// The Coulomb_Barrier V_C = 1.44 MeV·fm·Z₁Z₂/R (keV) of two nuclei (Req 32.1).
pub fn barrier_kev(z1: u32, a1: u32, z2: u32, a2: u32) -> f64 {
    E2_KEV_FM * (z1 * z2) as f64 / radius_fm(a1, a2)
}

/// V_C (keV) of a proton on the nucleus (Z, A): 10 553 keV for ¹²⁷I, 600 keV for ¹H.
pub fn proton_barrier_kev(z: u8, a: u32) -> f64 { barrier_kev(1, 1, z as u32, a) }

/// σ_pγ(E_cm) = f_γ·πR²·(1 − V_C/E_cm) in barns for a proton of
/// centre-of-mass kinetic energy `e_cm_kev` on (Z, A), and 0 at or below the
/// barrier (Req 32.2, 32.5; without the Cross_Section_Scale).
pub fn sigma_pg_b(z: u8, a: u32, e_cm_kev: f64) -> f64 {
    let v_c = proton_barrier_kev(z, a);
    if !(e_cm_kev > v_c) { return 0.0; }
    let r = radius_fm(1, a);
    F_GAMMA * core::f64::consts::PI * r * r * (1.0 - v_c / e_cm_kev) / FM2_PER_BARN
}

/// p = 1 − exp(−σ_pγ·k/(π r_int²)) of a proton encounter, σ_pγ in barns.
pub fn proton_probability(sigma_b: f64, k: f64) -> f64 { p_area(sigma_b * BARN_PM2, k) }

/// Set the Cross_Section_Scale (finite, ≥ 0); false, changing nothing,
/// otherwise. 1 (the tabulated cross sections) after every load, unless the
/// scene sets its own (`scenes::SCENE_LAYERS`, task 3.33); 0 turns capture off.
pub fn set_scale(st: &mut State, k: f64) -> bool {
    if !(k >= 0.0) || !k.is_finite() { return false; }
    st.xs_scale = k;
    true
}

/// This frame's Capture_Events, `CX_STRIDE` f64 each.
pub fn events(st: &State) -> &[f64] { &st.capture.log[..st.capture.n_log * CX_STRIDE] }

/// The start of the Subatomic_Layer's frame boundary: clear the frame's log.
pub fn begin_frame(st: &mut State) { st.capture.n_log = 0; }

/// A neutron lives.
pub fn neutron_live(st: &State) -> bool {
    let p = &st.particles;
    (0..p.n).any(|i| p.kind[i] == Kind::Neutron as u8)
}

/// `kind` is captured here: a neutron or a proton (task 3.24).
pub fn captures(kind: Kind) -> bool { matches!(kind, Kind::Neutron | Kind::Proton) }

/// A neutron or a proton lives.
pub fn nucleon_live(st: &State) -> bool {
    let p = &st.particles;
    (0..p.n).any(|i| Kind::from_code(p.kind[i]).is_some_and(captures))
}

/// The transport may capture this frame: a neutron or a proton lives and
/// k > 0. Asked before a potential-energy probe (`pe_jump`), so it costs
/// nothing otherwise.
pub fn may_change(st: &State) -> bool { st.xs_scale > 0.0 && nucleon_live(st) }

/// The start of a transport pass: true when nucleons may be captured, after
/// rebuilding the cell list from the current positions unless the
/// interactions already did (`rebuilt`; a proton is charged, so they did).
pub fn begin(st: &mut State, rebuilt: bool) -> bool {
    let on = may_change(st);
    if on && !rebuilt { interact::rebuild_cells(st); }
    on
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn axpy(a: [f64; 3], k: f64, b: [f64; 3]) -> [f64; 3] { [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]] }
fn vel(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }

/// The kinetic energy (eV) of live record `i` (a neutron moving along `u`)
/// in the rest frame of `slot`: ½m_n|v_n − v_atom|².
pub fn relative_ev(st: &State, i: usize, slot: usize, u: [f64; 3]) -> f64 {
    let speed = particles::frame_reach_pm(Kind::Neutron, st.particles.ke[i]) / FRAME_FS;
    let dv = axpy([speed * u[0], speed * u[1], speed * u[2]], -1.0, vel(st, slot));
    0.5 * Kind::Neutron.rest_u() * dot(dv, dv) / KJ_PER_EV
}

/// The centre-of-mass kinetic energy (keV) of live record `i` (a proton
/// moving along `u`) and the atom `slot`: the invariant E_cm = √s − (m + M)
/// with m the proton's rest energy (relativistic, its kinetic energy T and
/// momentum p along `u`) and M the atom's MD mass (Newtonian, kinetic energy
/// K and momentum P). In the stable form E_cm = D/(√((m + M)² + D) + m + M),
/// D = s − (m + M)² = 2MT + 2mK + K² + 2TK − 2(p·P)c², so E_cm ≈ MT/(m + M)
/// for an atom at rest and ½μ|v_p − v_atom|² for slow bodies.
pub fn cm_kev(st: &State, i: usize, slot: usize, u: [f64; 3]) -> f64 {
    let b = slot * ATOM_STRIDE;
    let (m_u, v) = (st.atoms[b + 9], vel(st, slot));
    let (m, big) = (Kind::Proton.rest_kj(), m_u * U_C2_KJ_MOL);
    let t = st.particles.ke[i] * KJ_PER_KEV;
    let k = 0.5 * m_u * dot(v, v);
    let pp = p_of(m, t) * dot(u, v) * m_u * C_PM_PER_FS * C_PM_PER_FS;
    let d = 2.0 * big * t + 2.0 * m * k + k * k + 2.0 * t * k - 2.0 * pp;
    let sum = m + big;
    d / (libm::sqrt(sum * sum + d) + sum) / KJ_PER_KEV
}

/// One encounter that captures: the impact parameter (pm), the collision
/// energy (eV; a neutron's in the atom's frame, a proton's E_cm), σ (b; the
/// table's σ_th with its flags, or σ_pγ(E_cm) with none), and the
/// probability the draw fell below.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Encounter { pub b_pm: f64, pub e_rel_ev: f64, pub sigma_b: f64, pub row_flags: u8, pub p: f64 }

/// The draw subs of a nucleon `kind`: (decision, γ count and split; photon
/// directions). A neutron's are task 3.23's (0, `SUB_PHOTON`), a proton's
/// (`SUB_PROTON`, `SUB_PROTON_PHOTON`).
pub fn subs(kind: Kind) -> (u32, u32) {
    if kind == Kind::Proton { (SUB_PROTON, SUB_PROTON_PHOTON) } else { (0, SUB_PHOTON) }
}

/// The capture tests of live record `i` (a neutron or a proton) on its
/// segment [s_a, s_b) of the track p0 + u·s (see the module comment);
/// `cand` counts the candidates of this frame's walk. True when it was
/// captured.
#[allow(clippy::too_many_arguments)]
pub fn segment(st: &mut State, i: usize, p0: [f64; 3], u: [f64; 3], s_a: f64, s_b: f64, first: bool,
               cand: &mut u32) -> bool {
    let (k, id) = (st.xs_scale, st.particles.id[i]);
    let proton = st.particles.kind[i] == Kind::Proton as u8;
    let sub = if proton { SUB_PROTON } else { 0 };
    let mut caught = false;
    interact::each_candidate(st, p0, u, s_a, s_b, first, |st, slot, b_pm, _| {
        let c = *cand;
        *cand = c.wrapping_add(1);
        st.capture.stats.encounters += 1;
        let enc = if proton { proton_encounter(st, i, slot, u, b_pm, k) } else { neutron_encounter(st, i, slot, u, b_pm, k) };
        let Some(enc) = enc else { return false };
        let draw = rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, sub, id, K_CANDIDATE.wrapping_add(c));
        if !(draw < enc.p) { return false; }
        caught = absorb(st, i, slot, &enc);
        caught
    });
    caught
}

/// The neutron rule at a candidate (task 3.23): its Encounter when the
/// Capture_Table says it may capture, else None (counted by channel or limit).
fn neutron_encounter(st: &mut State, i: usize, slot: usize, u: [f64; 3], b_pm: f64, k: f64) -> Option<Encounter> {
    let (sigma_b, row_flags) = match lookup(st.comp.z[slot], composition::neutrons(st, slot)) {
        Lookup::Sigma(s, f) if s > 0.0 => (s, f),
        Lookup::Channel(_) => { st.capture.stats.other_channel += 1; return None; }
        Lookup::Limit(_) => { st.capture.stats.limit += 1; return None; }
        _ => return None,
    };
    let e_rel_ev = relative_ev(st, i, slot, u);
    Some(Encounter { b_pm, e_rel_ev, sigma_b, row_flags, p: probability(sigma_b, e_rel_ev, k) })
}

/// The proton rule at a candidate (task 3.24; see the module comment): its
/// Encounter when E_cm exceeds the Coulomb_Barrier, else None, counted in
/// `below_barrier` with no draw.
pub fn proton_encounter(st: &mut State, i: usize, slot: usize, u: [f64; 3], b_pm: f64, k: f64) -> Option<Encounter> {
    let z = st.comp.z[slot];
    let a = z as u32 + composition::neutrons(st, slot) as u32;
    let e_cm = cm_kev(st, i, slot, u);
    let sigma_b = sigma_pg_b(z, a, e_cm);
    if !(sigma_b > 0.0) {
        st.capture.stats.below_barrier += 1;
        return None;
    }
    Some(Encounter { b_pm, e_rel_ev: e_cm * 1e3, sigma_b, row_flags: 0, p: proton_probability(sigma_b, k) })
}

/// The number of capture photons of a product of mass number `a`, drawn on
/// sub `sub` (see the module comment).
pub fn gamma_count(st: &State, sub: u32, id: u32, a: u32) -> usize {
    if a <= NO_EXCITED_A { return 1; }
    let u = rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, sub, id, K_COUNT);
    1 + ((3.0 * u) as usize).min(MAX_CAPTURE_GAMMAS - 1)
}

/// The transition energies (kJ/mol) of all but the last of `n` capture
/// photons sharing `e_star`, drawn on sub `sub` (see the module comment).
fn shares(st: &State, sub: u32, id: u32, n: usize, e_star: f64) -> [f64; MAX_CAPTURE_GAMMAS - 1] {
    let u = |k: u32| rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, sub, id, k);
    match n {
        2 => [u(K_SHARE) * e_star, 0.0],
        3 => {
            let (a, b) = (u(K_SHARE), u(K_SHARE + 1));
            let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
            [lo * e_star, (hi - lo) * e_star]
        }
        _ => [0.0; MAX_CAPTURE_GAMMAS - 1],
    }
}

/// Capture live record `i` (a neutron or a proton moving along its
/// direction) on `slot` (see the module comment): the merge into (Z, N + 1)
/// or (Z + 1, N), the γ cascade or the breakup, the bookings and the
/// Capture_Event. The caller removes the nucleon's record
/// (`particles::Fate::Absorbed`). False, changing nothing, for another kind,
/// when the merge is refused (Z = 118 + p) or a value is not finite.
pub fn absorb(st: &mut State, i: usize, slot: usize, enc: &Encounter) -> bool {
    let b = slot * ATOM_STRIDE;
    let (z0, n0) = (st.comp.z[slot], composition::neutrons(st, slot));
    let (m_old, v_old) = (st.atoms[b + 9], vel(st, slot));
    let p = &st.particles;
    let (id, kind) = (p.id[i], p.kind[i]);
    let (nucleon, op) = match Kind::from_code(kind) {
        Some(Kind::Neutron) => (Kind::Neutron, Op::AddN),
        Some(Kind::Proton) => (Kind::Proton, Op::AddP),
        _ => return false,
    };
    let (sub, sub_photon) = subs(nucleon);
    let u = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    let t_n = p.ke[i] * KJ_PER_KEV;
    let pa = axpy([m_old * v_old[0], m_old * v_old[1], m_old * v_old[2]], p_of(nucleon.rest_kj(), t_n), u);
    if !(pa.iter().all(|x| x.is_finite()) && t_n.is_finite()) { return false; }
    let Ok(ev) = api::apply_op(st, slot, op, Cause::NucleonCapture) else { return false };
    let m_new = st.atoms[b + 9];
    let s_n = 0.0 - ev.de_kj;
    let ke_merged = dot(pa, pa) / (2.0 * m_new);
    let e_star = s_n + (0.5 * m_old * dot(v_old, v_old) + t_n - ke_merged);
    st.ledger.add(Col::ParticleKe, 0.0 - t_n);
    st.capture.stats.captured += 1;
    if nucleon == Kind::Proton { st.capture.stats.protons += 1; }
    let (z1, n1) = (ev.after.0, ev.after.1);
    let pos = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
    let mut flags = if st.xs_scale != 1.0 { CXF_SCALED } else { 0 }
        | if enc.row_flags & CAPTURE_FLAG_ELEMENT_ROW != 0 { CXF_ELEMENT_ROW } else { 0 };
    let (mut n_gamma, mut first, mut energies) = (0usize, -1i64, [0.0; MAX_GAMMAS]);
    let (v, medium) = if breakup::sheds(z1, n1).is_some() {
        // An unbound Compound_Nucleus: no γ; its breakup owes −E*.
        flags |= CXF_BREAKUP;
        st.capture.stats.breakups += 1;
        let kicked = interact::kick(st, slot, [pa[0] / m_new, pa[1] / m_new, pa[2] / m_new], m_new);
        st.ledger.supplied(Col::RestMass, 0.0 - e_star);
        let from = breakup::steps_taken(st, slot);
        breakup::run_with(st, slot, from, 0.0 - e_star);
        kicked
    } else {
        n_gamma = gamma_count(st, sub, id, z1 as u32 + n1 as u32);
        if n_gamma > 1 { flags |= CXF_SPLIT; }
        let lines = shares(st, sub, id, n_gamma, e_star);
        let mut atom = Recoil { m: m_new, p: pa, ke: ke_merged };
        let mut t = Tally::new();
        let keys = GammaKeys { stream: Stream::Capture, sub: sub_photon, slot: id, k: 0 };
        energies = decay::gamma_cascade(st, &mut t, &mut atom, &lines[..n_gamma - 1], pos, e_star, keys);
        st.ledger.add(Col::ParticleKe, t.live_ke);
        st.ledger.add(Col::Escaped, t.escaped);
        st.ledger.rest_leaves(t.rest_out);
        first = t.e.first_particle;
        if t.e.unspawned > 0 { flags |= CXF_UNSPAWNED; }
        st.capture.stats.unspawned += t.e.unspawned as u64;
        interact::kick(st, slot, [atom.p[0] / m_new, atom.p[1] / m_new, atom.p[2] / m_new], m_new)
    };
    if medium != 0.0 {
        flags |= CXF_CAPPED;
        st.capture.stats.capped += 1;
    }
    let dv = axpy(v, -1.0, v_old);
    let row = [st.frame_count as f64, id as f64, kind as f64, slot as f64, z0 as f64, n0 as f64, z1 as f64,
               n1 as f64, enc.b_pm, enc.e_rel_ev, enc.sigma_b, enc.p, s_n / KJ_PER_KEV, e_star / KJ_PER_KEV,
               n_gamma as f64, first as f64, energies[0], energies[1], energies[2],
               0.5 * m_new * dot(dv, dv) / KJ_PER_KEV, medium / KJ_PER_KEV, flags as f64];
    log(st, &row);
    true
}

fn log(st: &mut State, row: &[f64; CX_STRIDE]) {
    let x = &mut st.capture;
    x.last = *row;
    if x.n_log >= MAX_CAPTURE_LOG { x.stats.overflow += 1; return; }
    x.log[x.n_log * CX_STRIDE..(x.n_log + 1) * CX_STRIDE].copy_from_slice(row);
    x.n_log += 1;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_table_rule_and_the_probability() {
        assert_eq!(lookup(1, 0), Lookup::Sigma(0.3326, CAPTURE_FLAG_NO_UNC));
        assert!(matches!(lookup(53, 74), Lookup::Sigma(s, f) if s == 6.15 && f & CAPTURE_FLAG_ELEMENT_ROW != 0));
        assert_eq!([lookup(2, 1), lookup(3, 3), lookup(5, 5), lookup(7, 7), lookup(8, 9), lookup(92, 143)],
                   [Lookup::Channel(CAPTURE_NP), Lookup::Channel(CAPTURE_NA), Lookup::Channel(CAPTURE_NA),
                    Lookup::Channel(CAPTURE_NP), Lookup::Channel(CAPTURE_NA), Lookup::Channel(CAPTURE_NF)]);
        assert_eq!([lookup(54, 74), lookup(53, 75), lookup(1, 300)], [Lookup::Limit(8.0), Lookup::NoRow, Lookup::NoRow]);
        assert_eq!(lookup(1, 2), Lookup::Sigma(0.0, CAPTURE_FLAG_NO_UNC));
        // At E_th, σ = σ_th; 1/v: four times the energy halves σ.
        let x = 6.15 * BARN_PM2 / (core::f64::consts::PI * 1e4);
        assert!((probability(6.15, E_TH_EV, 1.0) - x).abs() < 1e-7 * x, "{}", probability(6.15, E_TH_EV, 1.0));
        let (a, b) = (probability(6.15, E_TH_EV, 1e6), probability(6.15, 4.0 * E_TH_EV, 2e6));
        assert!((a - b).abs() < 1e-15, "{a} {b}");
        assert_eq!((probability(6.15, 0.0, 1.0), probability(6.15, 1.0, 0.0)), (1.0, 0.0));
        assert!(probability(0.3326, E_TH_EV, 1e300) == 1.0);
        assert_eq!((CX_FLAGS + 1, CX_E_GAMMA + 3, K_CANDIDATE, MAX_CAPTURE_GAMMAS), (CX_STRIDE, CX_RECOIL_KEV, 4, 3));
    }

    #[test]
    fn the_coulomb_barrier_and_the_proton_cross_section() {
        // V_C = 1440 keV·fm × Z / (1.2 fm × (1 + A^⅓)), by hand.
        for (z, a, want) in [(53u8, 127u32, 10_553.34), (1, 1, 600.0), (1, 3, 491.35), (17, 35, 4776.32), (11, 23, 3434.04)] {
            let r = 1.2 * (1.0 + (a as f64).cbrt());
            let v = proton_barrier_kev(z, a);
            assert!((v - 1440.0 * z as f64 / r).abs() < 1e-9 * v && (v - want).abs() < 0.01, "({z}, {a}): {v}");
        }
        assert_eq!(barrier_kev(1, 1, 53, 127), proton_barrier_kev(53, 127));
        assert!((barrier_kev(1, 2, 1, 3) - 1440.0 / (1.2 * (2f64.cbrt() + 3f64.cbrt()))).abs() < 1e-9, "D + T");
        // Zero at and below the barrier, f_γ·πR² far above it, (1 − V_C/E) between.
        let v = proton_barrier_kev(53, 127);
        assert_eq!([sigma_pg_b(53, 127, 0.0), sigma_pg_b(53, 127, v), sigma_pg_b(53, 127, f64::NAN)], [0.0; 3]);
        let geo = F_GAMMA * core::f64::consts::PI * radius_fm(1, 127).powi(2) / FM2_PER_BARN;
        assert!((geo - 0.016_43).abs() < 1e-5, "f_γ·πR² {geo} b");
        assert!((sigma_pg_b(53, 127, 2.0 * v) - 0.5 * geo).abs() < 1e-15);
        assert!(sigma_pg_b(53, 127, v * (1.0 + 1e-12)) > 0.0);
        let x = 0.5 * geo * BARN_PM2 * 1e9 / (core::f64::consts::PI * 1e4);
        assert!((proton_probability(0.5 * geo, 1e9) + libm::expm1(-x)).abs() < 1e-18);
        assert_eq!((proton_probability(geo, 0.0), proton_probability(geo, 1e300)), (0.0, 1.0));
        assert_eq!((subs(Kind::Neutron), subs(Kind::Proton)), ((0, SUB_PHOTON), (SUB_PROTON, SUB_PROTON_PHOTON)));
        assert!(captures(Kind::Neutron) && captures(Kind::Proton) && !captures(Kind::Alpha) && !captures(Kind::Photon));
    }
}
