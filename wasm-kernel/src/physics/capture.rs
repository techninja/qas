// QAS physics — neutron capture (subatomic-expansion task 3.23; design
// Component 18, OD11, OD15; Req 31.4–31.7, 6.1, 6.2).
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
use super::composition_api::{self as api, Cause, Op};
use super::decay::{self, GammaKeys, KJ_PER_KEV};
use super::decay_products::{p_of, Recoil, Tally, MAX_GAMMAS};
use super::interact;
use super::ledger::Col;
use super::particles::{self, Kind, FRAME_FS};
use super::qeq::KJ_PER_EV;
use super::rng::{self, Stream};
use super::types::*;

include!("../tables/capture.inc");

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
/// The neutron's kinetic energy in the atom's frame (eV).
pub const CX_E_REL_EV: usize = 9;
/// The Capture_Table σ_th (b) and the probability the draw fell below.
pub const CX_SIGMA_B: usize = 10;
pub const CX_P: usize = 11;
/// The Separation_Energy S_n and the excitation E* (keV).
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
    /// Atoms within r_int of a neutron's segment (every candidate).
    pub encounters: u64,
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
    -libm::expm1(-sigma_pm2 * k / (core::f64::consts::PI * R_INT_PM * R_INT_PM))
}

/// Set the Cross_Section_Scale (finite, ≥ 0); false, changing nothing,
/// otherwise. 1 (the tabulated cross sections) after every load; 0 turns
/// capture off.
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

/// The transport may capture this frame: a neutron lives and k > 0. Asked
/// before a potential-energy probe (`pe_jump`), so it costs nothing otherwise.
pub fn may_change(st: &State) -> bool { st.xs_scale > 0.0 && neutron_live(st) }

/// The start of a transport pass: true when neutrons may be captured, after
/// rebuilding the cell list from the current positions unless the
/// interactions already did (`rebuilt`).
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

/// One encounter that captures: the impact parameter (pm), the relative
/// kinetic energy (eV), the table's σ_th (b) with its flags, and the
/// probability the draw fell below.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Encounter { pub b_pm: f64, pub e_rel_ev: f64, pub sigma_b: f64, pub row_flags: u8, pub p: f64 }

/// The capture tests of live record `i` (a neutron) on its segment
/// [s_a, s_b) of the track p0 + u·s (see the module comment); `cand` counts
/// the candidates of this frame's walk. True when it was captured.
#[allow(clippy::too_many_arguments)]
pub fn segment(st: &mut State, i: usize, p0: [f64; 3], u: [f64; 3], s_a: f64, s_b: f64, first: bool,
               cand: &mut u32) -> bool {
    let (k, id) = (st.xs_scale, st.particles.id[i]);
    let mut caught = false;
    interact::each_candidate(st, p0, u, s_a, s_b, first, |st, slot, b_pm, _| {
        let c = *cand;
        *cand = c.wrapping_add(1);
        st.capture.stats.encounters += 1;
        let (sigma_b, row_flags) = match lookup(st.comp.z[slot], composition::neutrons(st, slot)) {
            Lookup::Sigma(s, f) if s > 0.0 => (s, f),
            Lookup::Channel(_) => { st.capture.stats.other_channel += 1; return false; }
            Lookup::Limit(_) => { st.capture.stats.limit += 1; return false; }
            _ => return false,
        };
        let e_rel_ev = relative_ev(st, i, slot, u);
        let p = probability(sigma_b, e_rel_ev, k);
        let draw = rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, 0, id, K_CANDIDATE.wrapping_add(c));
        if !(draw < p) { return false; }
        caught = absorb(st, i, slot, &Encounter { b_pm, e_rel_ev, sigma_b, row_flags, p });
        caught
    });
    caught
}

/// The number of capture photons of a product of mass number `a` (see the
/// module comment).
pub fn gamma_count(st: &State, id: u32, a: u32) -> usize {
    if a <= NO_EXCITED_A { return 1; }
    let u = rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, 0, id, K_COUNT);
    1 + ((3.0 * u) as usize).min(MAX_CAPTURE_GAMMAS - 1)
}

/// The transition energies (kJ/mol) of all but the last of `n` capture
/// photons sharing `e_star` (see the module comment).
fn shares(st: &State, id: u32, n: usize, e_star: f64) -> [f64; MAX_CAPTURE_GAMMAS - 1] {
    let u = |k: u32| rng::uniform(st.rng_seed, Stream::Capture, st.frame_count, 0, id, k);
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

/// Capture live record `i` (a neutron moving along its direction) on `slot`
/// (see the module comment): the merge, the γ cascade or the breakup, the
/// bookings and the Capture_Event. The caller removes the neutron's record
/// (`particles::Fate::Absorbed`). False, changing nothing, when the merge is
/// refused or a value is not finite.
pub fn absorb(st: &mut State, i: usize, slot: usize, enc: &Encounter) -> bool {
    let b = slot * ATOM_STRIDE;
    let (z0, n0) = (st.comp.z[slot], composition::neutrons(st, slot));
    let (m_old, v_old) = (st.atoms[b + 9], vel(st, slot));
    let p = &st.particles;
    let (id, kind) = (p.id[i], p.kind[i]);
    let u = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    let t_n = p.ke[i] * KJ_PER_KEV;
    let pa = axpy([m_old * v_old[0], m_old * v_old[1], m_old * v_old[2]], p_of(Kind::Neutron.rest_kj(), t_n), u);
    if !(pa.iter().all(|x| x.is_finite()) && t_n.is_finite()) { return false; }
    let Ok(ev) = api::apply_op(st, slot, Op::AddN, Cause::NucleonCapture) else { return false };
    let m_new = st.atoms[b + 9];
    let s_n = 0.0 - ev.de_kj;
    let ke_merged = dot(pa, pa) / (2.0 * m_new);
    let e_star = s_n + (0.5 * m_old * dot(v_old, v_old) + t_n - ke_merged);
    st.ledger.add(Col::ParticleKe, 0.0 - t_n);
    st.capture.stats.captured += 1;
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
        n_gamma = gamma_count(st, id, z1 as u32 + n1 as u32);
        if n_gamma > 1 { flags |= CXF_SPLIT; }
        let lines = shares(st, id, n_gamma, e_star);
        let mut atom = Recoil { m: m_new, p: pa, ke: ke_merged };
        let mut t = Tally::new();
        let keys = GammaKeys { stream: Stream::Capture, sub: SUB_PHOTON, slot: id, k: 0 };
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
}
