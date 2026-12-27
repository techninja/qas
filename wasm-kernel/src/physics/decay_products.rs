// Decay products (subatomic-expansion task 3.6; design Components 4, 5, 6,
// OD5, D18, R10; Req 8.4–8.7, 10.1–10.5).
//
// `emit` gives one decay step its products: the Radiation_Particles, the
// (anti)neutrino, the γ cascade of the fed level and the daughter atom's
// recoil, and books the energy ledger. `decay::apply_step` calls it after the
// atom has taken the daughter's (Z, N, e) and mass (`composition::derive`).
//
// Products by mode (Req 8.4–8.7, OD5):
//   α              a ⁴He nucleus (`Kind::Alpha`)
//   β⁻ / β⁺        an electron / a positron, plus an (anti)neutrino that is
//                  booked as escaped energy and not rendered (OD5)
//   EC             a neutrino (escaped); the captured electron leaves an
//                  inner-shell vacancy, recorded as `DF_VACANCY`, whose X-ray
//                  or Auger emission is the Phase D Xray_Engine's
//   γ (IT)         photons of the level scheme
//   n … 4n, p … 3p neutrons, protons; p + α a proton and an α
//   d, t, ³He      light nuclei with no Radiation_Particle kind: their kinetic
//                  and rest energy are booked as escaped, with their recoil
//                  on the atom (`DF_UNSPAWNED`)
// A product the buffer cannot take (`MAX_PARTICLES`) is booked as escaped
// the same way. A Detailed_Tier level fed by the step then de-excites by its
// γ cascade (`DecayLevel::gammas_kev`).
//
// Energy. The step releases the kinetic energy
//
//   T = (M_before − M_after − Σ m_products)·c²   (composition masses, as the
//                                                 ledger books them)
//
// plus, on the second step of a β-delayed channel, the excitation the first
// step left (`carry_kj`). The first step of such a channel keeps only its
// Q-value (half of the channel's, the task 3.2 rule) and carries the rest.
// The γ cascade takes the fed level's energy E_level (an IT takes all of T)
// and the primary emission (α, β, EC, nucleons) takes T − E_level. In the
// cascade every photon but the last takes its tabulated energy plus its
// recoil E²/2Mc², and the last takes what is left, so the level ends at the
// ground state exactly. With no γ listed, one photon takes the level.
//
// Kinematics: exact conservation in the simulation's own mechanics, with
// relativistic particles (E² = (pc)² + (mc²)², `Kind::rest_kj`) and Newtonian
// atoms (KE = |P|²/2M with the MD mass, the value `total_ke` and the ledger
// read). Momenta are in u·pm/fs, energies in kJ/mol (1 u·pm²/fs² = 1 kJ/mol;
// p·c with c = 299 792.458 pm/fs). Everything is solved in the lab frame
// from the parent atom's momentum P and kinetic energy, so the parent's
// thermal motion is included exactly:
//
//   * Massive products (α, nucleons, clusters): along keyed isotropic
//     directions dᵢ with a common momentum s, solve
//       Σ Tᵢ(s) + |P − s·Σdᵢ|²/2M_d = T + KE_parent
//     by Newton's method from the right of the root (the left side is convex
//     in s and below the right at s = 0, so the iterates fall monotonically
//     to the one root). One product is the exact two-body decay, back to back
//     in the parent's frame; two or more nucleons share the energy equally
//     in momentum, an Illustrative_Marker split.
//   * β⁻, β⁺ (three bodies, Req 10.5): the lepton's kinetic endpoint along
//     its keyed direction is the two-body solution with the lepton alone; its
//     kinetic energy is x·endpoint with x drawn from the β spectrum CDF (the
//     Detailed_Tier level's row or the task 3.2 cache row, inverse by linear
//     interpolation); the neutrino along its keyed direction then takes the
//     rest, from the quadratic p·c + |P − p_e − p·d_ν|²/2M_d = T + KE − T_e.
//   * EC, γ: the same massless quadratic with no lepton.
// The daughter's momentum is P − Σ pᵢ (the neutrino's included, though it is
// not shown), so momentum closes by construction and energy to the rounding
// of the solve. A fully relativistic daughter would take about T_r²/2M_dc²
// less (T_r its recoil): 2.8·10⁻⁵ keV, 5·10⁻⁹ of Q, for ²¹⁰Po and
// 2.8·10⁻⁴ keV, 3·10⁻⁶ of Q, for ⁸Be → 2α, each far below the Q's
// tabulated uncertainty (0.071 and 0.035 keV).
//
// Recoil and the MD (decision, R10). A ²¹⁰Po α gives its ²⁰⁶Pb a recoil of
// about 100 keV, 310 pm/fs, over the integrator's 299.792 pm/fs clamp, and a
// recoil scan (task 3.6 notes) found the force field losing energy once a
// kicked atom carries more than about 2000 kJ/mol, where a head-on pair force
// reaches `F_MAX` = 150 kJ/mol/pm, or a light one moves faster than about
// 15 pm/fs (3.75 pm per substep). The recoil velocity Δv the step gives the
// daughter (relative to the velocity P/M_d it would keep with no product) is
// therefore capped at min(`RECOIL_SPEED_CAP`, √(2·`RECOIL_KE_CAP`/M_d)):
// above it the atom keeps the capped recoil along the same direction and the
// rest of its kinetic energy goes to the ledger's `medium` column, the recoil
// nucleus slowing in the implicit medium as the charged particles of task
// 3.27 do (`DF_RECOIL_MEDIUM`). Its momentum goes to the medium with it.
// Tritium's largest recoil, 3.4 eV at 14.84 pm/fs, and an IT's few eV stay in
// full; an α recoil keeps 20.7 eV, still far above any bond energy.
//
// Ledger (Component 6). `rest_mass` takes the atom's (M_after − M_before)·c²
// plus the products' rest energy, summed in u first (that is −T: the α's
// 3.6·10¹⁴ kJ/mol never reaches a column), since Component 6 counts a live
// particle's rest mass there; `particle_ke` the live products' kinetic
// energy; `escaped` the neutrino and every unspawned product's kinetic
// energy, with its rest energy moved there by `Ledger::rest_leaves`;
// `medium` the capped recoil; and the atom's kinetic energy change is read
// by `total_ke`. Over a channel the bookings cancel to the rounding of the
// solve. A product's later escape is booked by the transport.
//
// Draws: uniform / isotropic on (seed, Decay, frame, 0, slot, k), k below
// (`K_*`). Each role has its own k, and a channel has each role at most once,
// so no two draws of a decay share a key. An Unbound_Breakup step (task
// 3.19, `breakup`) emits one nucleon through `emit` with its own key
// k = 32 + 2·step (`StepIn::k_nucleus`). Nothing here allocates.
use super::beta_spectrum::{self as beta, CDF_POINTS};
use super::composition::M_E_U;
use super::composition_api::U_C2_KJ_MOL;
use super::decay::KJ_PER_KEV;
use super::decay_modes::{Mode, DF_RECOIL_MEDIUM, DF_UNSPAWNED, DF_VACANCY};
use super::ledger::Col;
use super::nuclides::{self, DecayLevel};
use super::particles::{self, Kind, C_PM_PER_FS};
use super::rng::{self, Stream};
use super::types::{State, ATOM_STRIDE};

/// Largest recoil speed (pm/fs) a decay step gives an atom; above it the
/// recoil energy goes to `medium` (see the module comment).
pub const RECOIL_SPEED_CAP: f64 = 15.0;
/// Largest recoil kinetic energy (kJ/mol, 20.7 eV) a decay step gives an atom.
pub const RECOIL_KE_CAP: f64 = 2000.0;

/// The recoil speed cap (pm/fs) of an atom of MD mass `m` (u).
pub fn recoil_cap(m: f64) -> f64 { RECOIL_SPEED_CAP.min(libm::sqrt(2.0 * RECOIL_KE_CAP / m)) }
/// Photons a step's γ cascade emits at most (draw keys up to 31).
pub const MAX_GAMMAS: usize = 8;
/// Draw k of the first emitted nucleus (α, n, p, d, t, ³He; p + α's proton): k, k + 1.
pub const K_NUCLEUS: u32 = 3;
/// Draw k of the β energy (the inverse-CDF uniform).
pub const K_BETA_ENERGY: u32 = 5;
/// Draw k of the β electron or positron direction: k, k + 1.
pub const K_BETA_DIR: u32 = 6;
/// Draw k of the (anti)neutrino direction (β⁻, β⁺, EC): k, k + 1.
pub const K_NU_DIR: u32 = 8;
/// Draw k of the second to fourth emitted nucleons (p + α's α first): k + 2(i − 1), i = 1 … 3.
pub const K_EXTRA_NUCLEON: u32 = 10;
/// Draw k of the j-th γ photon (an IT's at j = 0): k + 2j, j < `MAX_GAMMAS`.
pub const K_GAMMA: u32 = 16;

/// What one step's emission did, for its Decay_Event.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Emission {
    /// Radiation_Particles spawned, and the id of the first (−1 for none).
    pub n_particles: u32,
    pub first_particle: i64,
    /// (Anti)neutrino energy (keV), booked as escaped.
    pub nu_kev: f64,
    /// The daughter's recoil kinetic energy after the cap (keV), ½M_d|Δv|².
    pub recoil_kev: f64,
    /// Recoil energy deposited in the medium by the cap (keV).
    pub medium_kev: f64,
    /// `DF_VACANCY`, `DF_RECOIL_MEDIUM`, `DF_UNSPAWNED`.
    pub flags: u8,
    /// Kinetic energy (kJ/mol) the step leaves for the next step of its channel.
    pub carry_kj: f64,
    /// Products booked as escaped without a particle.
    pub unspawned: u32,
}

/// One step as `emit` needs it.
#[derive(Clone, Copy, Debug)]
pub struct StepIn {
    pub mode: Mode,
    /// The step's Q-value (keV): the kinetic energy a first step of a
    /// two-step channel keeps.
    pub q_kev: f64,
    /// The channel's last step: it takes all the energy it has.
    pub last: bool,
    /// M_after − M_before of the atom's composition masses (u).
    pub d_mass_u: f64,
    /// Excitation the previous step left (kJ/mol).
    pub carry_kj: f64,
    /// The atom's MD mass (u) and velocity (pm/fs) before the step.
    pub m_old: f64,
    pub v_old: [f64; 3],
    /// The β spectrum CDF of a β step (`BETA_CDF_POINTS` values).
    pub cdf: Option<[f64; CDF_POINTS]>,
    /// The Detailed_Tier level the step feeds.
    pub level: Option<&'static DecayLevel>,
    /// Draw k of the first emitted nucleus's direction (k, k + 1):
    /// `K_NUCLEUS` for a decay, `breakup::K_BREAKUP` + 2·step for an
    /// Unbound_Breakup step (task 3.19).
    pub k_nucleus: u32,
}

/// An emitted body: a Radiation_Particle kind, or a bare light nucleus
/// (Z, N) with no kind (d, t, ³He), which is booked as escaped.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Body { Particle(Kind), Cluster(u8, u16) }

impl Body {
    /// Rest mass (u): a cluster's is its atom mass less Z electrons, as
    /// `Kind::rest_u` takes the proton's and the α's.
    pub fn rest_u(self) -> f64 {
        match self {
            Body::Particle(k) => k.rest_u(),
            Body::Cluster(z, n) => nuclides::find(z, n).map_or(f64::NAN, nuclides::mass_u) - z as f64 * M_E_U,
        }
    }
    /// Rest energy (kJ/mol).
    pub fn rest_kj(self) -> f64 { self.rest_u() * U_C2_KJ_MOL }
    /// Charge (e) and nucleon count.
    pub fn charge(self) -> i32 {
        match self { Body::Particle(k) => k.charge() as i32, Body::Cluster(z, _) => z as i32 }
    }
    pub fn baryons(self) -> i32 {
        match self {
            Body::Particle(Kind::Alpha) => 4,
            Body::Particle(Kind::Neutron | Kind::Proton) => 1,
            Body::Particle(_) => 0,
            Body::Cluster(z, n) => z as i32 + n as i32,
        }
    }
}

/// The massive bodies a mode emits (the β lepton included) and their count.
pub fn bodies(mode: Mode) -> ([Body; 4], usize) {
    use Body::{Cluster, Particle};
    let (n, p, a) = (Particle(Kind::Neutron), Particle(Kind::Proton), Particle(Kind::Alpha));
    let none = Particle(Kind::Photon);
    match mode {
        Mode::Alpha => ([a, none, none, none], 1),
        Mode::BetaMinus => ([Particle(Kind::Electron), none, none, none], 1),
        Mode::BetaPlus => ([Particle(Kind::Positron), none, none, none], 1),
        Mode::EC | Mode::Gamma => ([none; 4], 0),
        Mode::Neutron => ([n, none, none, none], 1),
        Mode::TwoNeutron => ([n, n, none, none], 2),
        Mode::ThreeNeutron => ([n, n, n, none], 3),
        Mode::FourNeutron => ([n; 4], 4),
        Mode::Proton => ([p, none, none, none], 1),
        Mode::TwoProton => ([p, p, none, none], 2),
        Mode::ThreeProton => ([p, p, p, none], 3),
        Mode::Deuteron => ([Cluster(1, 1), none, none, none], 1),
        Mode::Triton => ([Cluster(1, 2), none, none, none], 1),
        Mode::Helion => ([Cluster(2, 1), none, none, none], 1),
        Mode::ProtonAlpha => ([p, a, none, none], 2),
    }
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn axpy(a: [f64; 3], k: f64, b: [f64; 3]) -> [f64; 3] { [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]] }

/// Kinetic energy (kJ/mol) of a body of rest energy `m` (kJ/mol) and momentum `p` (u·pm/fs).
pub fn ke_of(m: f64, p: f64) -> f64 {
    let pc = p * C_PM_PER_FS;
    if m == 0.0 { return pc; }
    pc * pc / (libm::sqrt(pc * pc + m * m) + m)
}

/// Momentum (u·pm/fs) of a body of rest energy `m` with kinetic energy `t` (kJ/mol).
pub fn p_of(m: f64, t: f64) -> f64 { libm::sqrt(t * (t + 2.0 * m)) / C_PM_PER_FS }

/// dT/dp (pm/fs): the body's speed.
fn speed(m: f64, p: f64) -> f64 {
    let pc = p * C_PM_PER_FS;
    if m == 0.0 { C_PM_PER_FS } else { pc * C_PM_PER_FS / libm::sqrt(pc * pc + m * m) }
}

/// Momentum p ≥ 0 of a massless body along unit `d` leaving an atom of mass
/// `m` (u) and momentum `pa` with the energy `k` (kJ/mol) to share:
/// p·c + |pa − p·d|²/2m = k. None when k does not exceed the atom's own
/// kinetic energy |pa|²/2m.
pub fn massless(pa: [f64; 3], m: f64, d: [f64; 3], k: f64) -> Option<f64> {
    let c0 = dot(pa, pa) / (2.0 * m) - k;
    if !(c0 < 0.0) { return None; }
    let (a, b) = (1.0 / (2.0 * m), C_PM_PER_FS - dot(pa, d) / m);
    Some(-2.0 * c0 / (b + libm::sqrt(b * b - 4.0 * a * c0)))
}

/// The common momentum s of massive bodies of rest energies `rest` along
/// unit directions `dirs` leaving an atom of mass `m` and momentum `pa` with
/// the energy `k` to share: Σ T(rest_i, s) + |pa − s·Σ dirs|²/2m = k (see the
/// module comment). None when k does not exceed |pa|²/2m.
pub fn massive(pa: [f64; 3], m: f64, rest: &[f64], dirs: &[[f64; 3]], k: f64) -> Option<f64> {
    if !(dot(pa, pa) / (2.0 * m) - k < 0.0) { return None; }
    let mut dsum = [0.0; 3];
    for d in dirs { dsum = axpy(dsum, 1.0, *d); }
    let f = |s: f64| {
        let r = axpy(pa, -s, dsum);
        rest.iter().map(|&mi| ke_of(mi, s)).sum::<f64>() + dot(r, r) / (2.0 * m) - k
    };
    // From the right of the root: each body alone with all of k.
    let mut s = rest.iter().map(|&mi| p_of(mi, k)).fold(0.0, f64::max);
    for _ in 0..64 {
        let fs = f(s);
        if !(fs > 0.0) { break; }
        let df = rest.iter().map(|&mi| speed(mi, s)).sum::<f64>() - dot(dsum, axpy(pa, -s, dsum)) / m;
        let next = s - fs / df;
        if !(next < s && next >= 0.0) { break; }
        s = next;
    }
    Some(s)
}

/// x in [0, 1] whose CDF value is `u`, for a CDF tabulated at x = k/(n − 1)
/// and linear between the points.
pub fn inverse_cdf(cdf: &[f64], u: f64) -> f64 {
    let n = cdf.len() - 1;
    let mut k = 0;
    while k + 1 < n && cdf[k + 1] <= u { k += 1; }
    let (a, b) = (cdf[k], cdf[k + 1]);
    let f = if b > a { ((u - a) / (b - a)).clamp(0.0, 1.0) } else { 0.0 };
    (k as f64 + f) / n as f64
}

/// A β step's CDF on the stack: the table or cache `row` when there is one,
/// else the allowed shape of endpoint `t0_kev`, daughter charge `z1` and
/// `sign` (+1 β⁻, −1 β⁺), as `BetaCache::row` computes it.
pub fn cdf_of(row: Option<&[f64]>, t0_kev: f64, z1: u8, sign: f64) -> [f64; CDF_POINTS] {
    let mut out = [0.0; CDF_POINTS];
    match row {
        Some(r) => out.copy_from_slice(r),
        None => { beta::cdf_into(t0_kev, z1, sign, &mut out); }
    }
    out
}

/// The atom as the emission changes it: the daughter's mass `m`, its
/// momentum, and the kinetic energy `ke` it holds in the ledger's account,
/// ½M_old|v_old|² until the first emission solves for the daughter (an
/// IT's first photon then also takes the momentum-kept mass change). A
/// neutron capture (task 3.23, `capture`) starts it at the merged
/// Compound_Nucleus: its mass, the summed momentum and |p|²/2m.
pub(super) struct Recoil { pub m: f64, pub p: [f64; 3], pub ke: f64 }
impl Recoil {
    /// After an emission: the daughter's kinetic energy |p|²/2m.
    fn settle(&mut self) { self.ke = dot(self.p, self.p) / (2.0 * self.m); }
}

/// Where photon j of a γ cascade draws its direction: `rng::isotropic` on
/// (seed, `stream`, frame, `sub`, `slot`, `k` + 2j), k and k + 1. A decay's
/// cascade is (Decay, 0, the atom's slot, `K_GAMMA`); a neutron capture's
/// (task 3.23) is (Capture, `capture::SUB_PHOTON`, the nucleon's id, 0) and
/// a proton capture's (task 3.24) (Capture, `capture::SUB_PROTON_PHOTON`, …).
#[derive(Clone, Copy, Debug)]
pub struct GammaKeys { pub stream: Stream, pub sub: u32, pub slot: u32, pub k: u32 }

/// Running totals of one emission: the live products' kinetic energy, the
/// escaped energy (neutrinos, unspawned products' kinetic energy) and the
/// rest energy of the unspawned products (`Ledger::rest_leaves`).
/// A free particle's decay (`free_decay`, task 3.21) uses the same tally.
#[derive(Default)]
pub(super) struct Tally { pub e: Emission, pub live_ke: f64, pub escaped: f64, pub rest_out: f64 }

impl Tally {
    /// An empty tally: no particle spawned yet (`first_particle` −1).
    pub fn new() -> Tally { Tally { e: Emission { first_particle: -1, ..Emission::default() }, ..Tally::default() } }
    /// Spawn `body` with kinetic energy `t_kj` along `d`, or book it as escaped.
    pub fn put(&mut self, st: &mut State, body: Body, pos: [f64; 3], d: [f64; 3], t_kj: f64) {
        let ke_kev = t_kj / KJ_PER_KEV;
        let id = match body { Body::Particle(k) => particles::spawn(st, k, pos, d, ke_kev).ok(), Body::Cluster(..) => None };
        match id {
            Some(id) => {
                if self.e.n_particles == 0 { self.e.first_particle = id as i64; }
                self.e.n_particles += 1;
                self.live_ke += ke_kev * KJ_PER_KEV;
            }
            None => {
                self.escaped += t_kj.max(0.0);
                self.rest_out += body.rest_kj();
                self.e.unspawned += 1;
                self.e.flags |= DF_UNSPAWNED;
            }
        }
    }
}

/// Give one decay step of `slot` its products (see the module comment).
/// The atom's mass is already the daughter's; its velocity becomes the
/// recoil's. Allocates nothing.
pub fn emit(st: &mut State, slot: usize, s: &StepIn) -> Emission {
    let b = slot * ATOM_STRIDE;
    let m = st.atoms[b + 9];
    let pos = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
    let draw = |st: &State, k: u32| rng::uniform(st.rng_seed, Stream::Decay, st.frame_count, 0, slot as u32, k);
    let dir = |st: &State, k: u32| rng::isotropic(st.rng_seed, Stream::Decay, st.frame_count, 0, slot as u32, k);
    let (list, nb) = bodies(s.mode);
    // The rest-mass change of atom and products, summed in u (the α's
    // 4 u cancel there, not at 3.6·10¹⁴ kJ/mol): minus the kinetic release.
    let net_kj = (s.d_mass_u + list[..nb].iter().map(|x| x.rest_u()).sum::<f64>()) * U_C2_KJ_MOL;
    let avail = s.carry_kj - net_kj;
    let kinetic = if s.last { avail } else { (s.q_kev * KJ_PER_KEV).min(avail).max(0.0) };
    let p0 = [s.m_old * s.v_old[0], s.m_old * s.v_old[1], s.m_old * s.v_old[2]];
    let ke_old = 0.5 * s.m_old * dot(s.v_old, s.v_old);
    let mut t = Tally { e: Emission { first_particle: -1, carry_kj: avail - kinetic, ..Emission::default() }, ..Tally::default() };
    let mut atom = Recoil { m, p: p0, ke: ke_old };
    // The γ cascade's share: all of an IT, the fed level otherwise.
    let level_kj = s.level.map_or(0.0, |l| l.e_kev * KJ_PER_KEV);
    let cascade = if s.mode == Mode::Gamma { kinetic } else { level_kj.min(kinetic).max(0.0) };
    let k = kinetic - cascade + ke_old;
    let ok = match s.mode {
        Mode::Gamma => true,
        Mode::BetaMinus | Mode::BetaPlus => {
            let (u, d_e, d_nu) = (draw(st, K_BETA_ENERGY), dir(st, K_BETA_DIR), dir(st, K_NU_DIR));
            beta_step(st, &mut t, &mut atom, list[0], s, pos, k, u, d_e, d_nu)
        }
        Mode::EC => {
            t.e.flags |= DF_VACANCY;
            let d_nu = dir(st, K_NU_DIR);
            match massless(atom.p, m, d_nu, k) {
                Some(p) => { neutrino(&mut t, &mut atom, d_nu, p); true }
                None => false,
            }
        }
        _ => {
            let mut dirs = [[0.0; 3]; 4];
            let mut rest = [0.0; 4];
            for i in 0..nb {
                dirs[i] = dir(st, if i == 0 { s.k_nucleus } else { K_EXTRA_NUCLEON + 2 * (i as u32 - 1) });
                rest[i] = list[i].rest_kj();
            }
            match massive(atom.p, m, &rest[..nb], &dirs[..nb], k) {
                Some(p) => {
                    for i in 0..nb {
                        atom.p = axpy(atom.p, -p, dirs[i]);
                        t.put(st, list[i], pos, dirs[i], ke_of(rest[i], p));
                    }
                    true
                }
                None => false,
            }
        }
    };
    if s.mode != Mode::Gamma {
        if !ok {
            // No room for the products (a pathological table entry): they
            // leave with no kinetic energy, the atom keeps its momentum and
            // the rest of the step's energy escapes.
            for &x in &list[..nb] { t.put(st, x, pos, [1.0, 0.0, 0.0], 0.0); }
            atom.settle();
            t.escaped += k - atom.ke;
        }
        atom.settle();
    }
    if cascade > 0.0 {
        gammas(st, &mut t, &mut atom, s.level, slot, pos, cascade);
    } else if s.mode == Mode::Gamma {
        // An IT with no energy to shed (a table inconsistency): it escapes.
        let held = atom.ke;
        atom.settle();
        t.escaped += cascade + held - atom.ke;
    }
    // The recoil cap (see the module comment).
    let v_c = [p0[0] / m, p0[1] / m, p0[2] / m];
    let v_d = [atom.p[0] / m, atom.p[1] / m, atom.p[2] / m];
    let dv = axpy(v_d, -1.0, v_c);
    let (speed, cap) = (libm::sqrt(dot(dv, dv)), recoil_cap(m));
    let mut v = v_d;
    if speed > cap {
        v = axpy(v_c, cap / speed, dv);
        let medium = 0.5 * m * (dot(v_d, v_d) - dot(v, v));
        st.ledger.add(Col::Medium, medium);
        t.e.medium_kev = medium / KJ_PER_KEV;
        t.e.flags |= DF_RECOIL_MEDIUM;
        st.decay_stats.recoil_capped += 1;
    }
    let dv = axpy(v, -1.0, v_c);
    t.e.recoil_kev = 0.5 * m * dot(dv, dv) / KJ_PER_KEV;
    for a in 0..3 { st.atoms[b + 3 + a] = v[a]; }
    st.ledger.add(Col::RestMass, net_kj);
    st.ledger.rest_leaves(t.rest_out);
    st.ledger.add(Col::ParticleKe, t.live_ke);
    st.ledger.add(Col::Escaped, t.escaped);
    st.decay_stats.unspawned += t.e.unspawned as u64;
    t.e
}

/// Book a neutrino of momentum `p` along `d` as escaped energy (OD5).
fn neutrino(t: &mut Tally, atom: &mut Recoil, d: [f64; 3], p: f64) {
    atom.p = axpy(atom.p, -p, d);
    let e = p * C_PM_PER_FS;
    t.escaped += e;
    t.e.nu_kev = e / KJ_PER_KEV;
}

/// The three-body β step: the lepton's energy from the spectrum, the
/// neutrino the rest (see the module comment). False when there is no room.
#[allow(clippy::too_many_arguments)]
fn beta_step(st: &mut State, t: &mut Tally, atom: &mut Recoil, lepton: Body, s: &StepIn, pos: [f64; 3], k: f64, u: f64,
             d_e: [f64; 3], d_nu: [f64; 3]) -> bool {
    let me = lepton.rest_kj();
    let Some(p_max) = massive(atom.p, atom.m, &[me], &[d_e], k) else { return false };
    let x = s.cdf.as_ref().map_or(u, |c| inverse_cdf(c, u));
    let t_e = x * ke_of(me, p_max);
    let p_e = p_of(me, t_e);
    atom.p = axpy(atom.p, -p_e, d_e);
    t.put(st, lepton, pos, d_e, t_e);
    // At the endpoint the neutrino's share rounds to nothing.
    let p_nu = massless(atom.p, atom.m, d_nu, k - t_e).unwrap_or(0.0);
    neutrino(t, atom, d_nu, p_nu);
    true
}

/// The γ cascade of `level` (one photon of the whole `cascade` energy when it
/// lists none), each photon with its exact two-body recoil: every listed
/// line but the last takes its energy plus its recoil E²/2Mc² as the
/// transition (`gamma_cascade`).
fn gammas(st: &mut State, t: &mut Tally, atom: &mut Recoil, level: Option<&'static DecayLevel>, slot: usize,
          pos: [f64; 3], cascade: f64) {
    let listed = level.map_or(&[][..], |l| l.gammas_kev());
    let n = listed.len().clamp(1, MAX_GAMMAS);
    let mut lines = [0.0; MAX_GAMMAS];
    for j in 0..n - 1 {
        let e = listed[j] * KJ_PER_KEV;
        lines[j] = e + e * e / (2.0 * atom.m * C_PM_PER_FS * C_PM_PER_FS);
    }
    let keys = GammaKeys { stream: Stream::Decay, sub: 0, slot: slot as u32, k: K_GAMMA };
    gamma_cascade(st, t, atom, &lines[..n - 1], pos, cascade, keys);
}

/// A γ cascade (task 3.23 extracted it from the γ decay, `gammas`, for the
/// capture's Compound_Nucleus; design Component 18, `decay::gamma_cascade`):
/// `lines.len() + 1` photons shed `cascade` (kJ/mol) from `atom`. Photon j
/// takes the transition energy `lines[j]` (at most what is left) and the
/// last photon what is left, so the excitation ends at 0 exactly. Each is a
/// two-body emission from the recoiling atom with exact energy and momentum
/// balance (`massless`) along its keyed isotropic direction (`keys`, k + 2j);
/// a transition with no room escapes. The photons are spawned through
/// `Tally::put`, which the caller books. Returns each photon's energy (keV;
/// 0 for none). At most `MAX_GAMMAS` photons; allocates nothing.
pub(super) fn gamma_cascade(st: &mut State, t: &mut Tally, atom: &mut Recoil, lines: &[f64], pos: [f64; 3],
                            cascade: f64, keys: GammaKeys) -> [f64; MAX_GAMMAS] {
    let n = (lines.len() + 1).min(MAX_GAMMAS);
    let mut out = [0.0; MAX_GAMMAS];
    let mut left = cascade;
    for j in 0..n {
        if !(left > 0.0) { break; }
        let de = if j + 1 < n { lines[j].min(left) } else { left };
        left -= de;
        let d = rng::isotropic(st.rng_seed, keys.stream, st.frame_count, keys.sub, keys.slot, keys.k + 2 * j as u32);
        match massless(atom.p, atom.m, d, de + atom.ke) {
            Some(p) => {
                atom.p = axpy(atom.p, -p, d);
                t.put(st, Body::Particle(Kind::Photon), pos, d, p * C_PM_PER_FS);
                out[j] = p * C_PM_PER_FS / KJ_PER_KEV;
                atom.settle();
            }
            None => {
                let held = atom.ke;
                atom.settle();
                t.escaped += de + held - atom.ke;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const C2: f64 = C_PM_PER_FS * C_PM_PER_FS;

    #[test]
    fn two_body_kinematics_match_the_relativistic_split() {
        // ²¹⁰Po α (Q_α 5407.5307 keV) from rest onto ²⁰⁶Pb: the fully
        // relativistic α energy is Q(Q + 2M_d c²)/2(m_α + M_d + Q)…; the
        // hybrid (Newtonian atom) split agrees to (Q/Mc²)².
        let (ma, md) = (Kind::Alpha.rest_kj(), 205.974465 * U_C2_KJ_MOL);
        let q = 5407.5307 * KJ_PER_KEV;
        let p = massive([0.0; 3], md / C2, &[ma], &[[0.0, 0.0, 1.0]], q).unwrap();
        let t_alpha = ke_of(ma, p);
        let big_m = ma + md + q;
        let t_rel = (big_m * big_m + ma * ma - md * md) / (2.0 * big_m) - ma;
        // The α gets less than the relativistic share by about the Newtonian
        // daughter's KE error T_r²/2M_dc² (2.8·10⁻⁵ keV, 5·10⁻⁹ of Q), far
        // below Q's 0.0713 keV uncertainty.
        let t_r = q - t_alpha;
        let err = t_r * t_r / (2.0 * md);
        let d = t_rel - t_alpha;
        assert!(d > 0.9 * err && d <= err, "{} vs {}: {d} vs {err}", t_alpha / KJ_PER_KEV, t_rel / KJ_PER_KEV);
        assert!(err / q < 1e-8 && err / KJ_PER_KEV < 3e-5, "{}", err / KJ_PER_KEV);
        assert!((t_alpha / KJ_PER_KEV - 5304.4).abs() < 0.2, "{}", t_alpha / KJ_PER_KEV);
        // Energy closes to rounding: T_α + p²/2M = Q.
        assert!((t_alpha + p * p / (2.0 * md / C2) - q).abs() < 1e-7 * q);
        // A photon of 472.2074 keV transition energy from ²⁴Na at rest: E = 472.2024.
        let m24 = 23.990963012;
        let k = 472.2074 * KJ_PER_KEV;
        let pg = massless([0.0; 3], m24, [1.0, 0.0, 0.0], k).unwrap();
        assert!((pg * C_PM_PER_FS / KJ_PER_KEV - 472.20240).abs() < 2e-5, "{}", pg * C_PM_PER_FS / KJ_PER_KEV);
        assert!((pg * C_PM_PER_FS + pg * pg / (2.0 * m24) - k).abs() < 1e-9 * k);
    }

    #[test]
    fn a_moving_parent_closes_energy_and_momentum_in_the_lab() {
        // A parent moving at 3 pm/fs: the solve includes P exactly.
        let (ma, m_old, md) = (Kind::Alpha.rest_kj(), 209.98, 205.98);
        let v = [3.0, -1.0, 0.5];
        let pa = [m_old * v[0], m_old * v[1], m_old * v[2]];
        let k = 5407.5307 * KJ_PER_KEV + 0.5 * m_old * dot(v, v);
        let d = [0.6, 0.0, 0.8];
        let s = massive(pa, md, &[ma], &[d], k).unwrap();
        let pd = axpy(pa, -s, d);
        assert!((ke_of(ma, s) + dot(pd, pd) / (2.0 * md) - k).abs() < 1e-7 * k);
        // Two equal-momentum neutrons in different directions.
        let mn = Kind::Neutron.rest_kj();
        let dirs = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
        let s2 = massive(pa, md, &[mn, mn], &dirs, 1000.0 * KJ_PER_KEV).unwrap();
        let pd2 = axpy(axpy(pa, -s2, dirs[0]), -s2, dirs[1]);
        assert!((2.0 * ke_of(mn, s2) + dot(pd2, pd2) / (2.0 * md) - 1000.0 * KJ_PER_KEV).abs() < 1e-6);
        // No room: the energy does not cover the atom's own kinetic energy.
        assert_eq!(massless(pa, md, d, 1.0), None);
        assert_eq!(massive(pa, md, &[ma], &[d], 1.0), None);
    }

    #[test]
    fn the_inverse_cdf_is_linear_between_points() {
        let cdf: Vec<f64> = (0..CDF_POINTS).map(|k| (k as f64 / 64.0).powi(2)).collect();
        assert_eq!(inverse_cdf(&cdf, 0.0), 0.0);
        assert_eq!(inverse_cdf(&cdf, 0.25), 0.5);
        assert!((inverse_cdf(&cdf, 1.0 - 1e-16) - 1.0).abs() < 1e-12);
        let x = inverse_cdf(&cdf, 0.3);
        let k = (x * 64.0).floor() as usize;
        assert!(cdf[k] <= 0.3 && 0.3 < cdf[k + 1]);
        // A flat start (β⁺ near zero) moves past the flat points.
        let mut flat = [1.0; CDF_POINTS];
        flat[0] = 0.0;
        flat[1] = 0.0;
        assert_eq!(inverse_cdf(&flat, 0.5), 1.5 / 64.0);
    }

    #[test]
    fn bodies_carry_the_mode_charge_and_nucleons() {
        // The emitted charge and nucleons are −Δ(Z − e) and −Δ(Z + N) of the
        // atom (`Mode::delta`), less the neutrino's nothing (Req 10.1, 10.2).
        for m in Mode::ALL {
            let (dz, dn, de) = m.delta();
            let (list, n) = bodies(m);
            assert_eq!(list[..n].iter().map(|&b| b.charge()).sum::<i32>(), -(dz - de), "{m:?} charge");
            assert_eq!(list[..n].iter().map(|&b| b.baryons()).sum::<i32>(), -(dz + dn), "{m:?} baryons");
            assert!(list[..n].iter().all(|b| b.rest_kj() > 0.0), "{m:?}");
        }
        // A deuteron's rest energy is M(²H) − m_e.
        let d = Body::Cluster(1, 1).rest_kj() / U_C2_KJ_MOL;
        assert!((d - (2.014101777844 - M_E_U)).abs() < 1e-12);
    }
}
