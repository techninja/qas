// Decays of free Radiation_Particles: the free neutron (subatomic-expansion
// task 3.21; design Component 4 "Free neutrons", Component 5 "Nucleons";
// Req 31.2, 8.3, 10.1–10.5).
//
// Rate. A neutron Radiation_Particle β⁻-decays, n → p + e⁻ + ν̄, with
// λ = ln 2 / t½ from the Full_Tier's NUBASE2020 neutron row (t½ = 609.8 ±
// 0.6 s, `decay::lambda`), times the Decay_Clock factor s, divided by the
// particle's Lorentz factor γ = 1 + T/m_nc² (the half-life is the rest-frame
// one; γ − 1 is 2.7·10⁻¹⁴ for a thermal neutron and 4.3·10⁻³ at 4 MeV):
//
//   p = −expm1(−(λ/γ)·s·Δt_frame)   per frame, Δt_frame = 1.5 fs.
//
// Decision. `decay::step` calls `step` before the atoms' decays (pipeline
// step 8, before the transport), so a neutron an atom emits at this boundary
// is first decided at the next one, as a radioactive daughter is. Each live
// neutron, in record order, draws u = uniform(seed, Decay, frame,
// SUB_PARTICLE, id, K_DECIDE) and decays when u < p. The draw is taken
// whether or not it decays; a factor of 0 takes none (`decay::step` returns
// first).
//
// Keys. (seed, Decay, frame, sub = `SUB_PARTICLE` = 1, the particle's id,
// k), with k = 0 the decision, 5 the β energy, 6–7 the electron direction
// and 8–9 the antineutrino direction (the `decay_products::K_*` of an atom's
// β⁻). An atom's decay keys have sub = 0 and its slot (k 0–31 for the
// decision, channel, level and products; k ≥ 32 for task 3.19's
// Unbound_Breakup at 32 + 2·step), so no particle key can equal an atom key,
// whatever k either uses. The per-run id never repeats, so neither does a key.
//
// Kinematics: exact relativistic three-body decay. In the neutron's rest
// frame the electron takes T_e = x·T_max along its keyed direction, with
// T_max = Q(Q + 2m_pc²)/2Mc² its two-body endpoint (M = m_p + m_e + Q/c²) and
// x from the β spectrum CDF of the neutron's Full_Tier β⁻ step (the allowed
// shape with the Fermi function of the proton's charge, the β cache row,
// `decay::step_cdf`). The antineutrino takes, along its keyed direction, the
// energy E_ν = x_ν that closes
//
//   K − x_ν = T_p,   (K − x_ν)² + 2m_pc²(K − x_ν) = |p_e c + x_ν d_ν|²,
//   K = Q − T_e:   x_ν = (K² + 2m_pc²K − (p_ec)²) / 2(K + m_pc² + p_ec·d_e·d_ν),
//
// and the proton the rest, back to back with the leptons' momentum. A
// Lorentz boost along the neutron's motion (γ − 1 = T_n/m_nc²,
// γβ = p_nc/m_nc²) takes the three to the lab: T' = T + (γ − 1)(T + mc²) +
// γβ·p∥c and p'c = pc + ((γ − 1)·p∥c + γβ·E)·n̂. So the lab energies sum to
// T_n + Q and the momenta to p_n exactly, up to rounding, at any neutron
// energy (the proton stays relativistic; it is never an MD atom here).
// Q = (m_n − m_p − m_e)c² is from the masses the particles carry
// (`Kind::rest_u`: M(n) − M(¹H), 782.347 keV, the Full_Tier Q).
//
// Products. The neutron's record is removed first, then the proton and the
// electron are spawned at its position with consecutive ids (proton first);
// the antineutrino is booked as escaped energy and not rendered (OD5). A
// product the full buffer drops is booked as escaped, rest energy included,
// with `DF_UNSPAWNED`, as for an atom's decay (`decay_products::Tally`).
//
// Ledger (Component 6). `rest_mass` += (m_p + m_e − m_n)c² = −Q, summed in u
// first; `particle_ke` −= T_n and += the spawned products' kinetic energy;
// `escaped` += E_ν and any unspawned product's kinetic energy, its rest
// energy through `Ledger::rest_leaves`. The sum is unchanged to rounding.
//
// Decay_Event (the Decay_Log "names" the parent): slot −1 and
// `DE_PARENT_PARTICLE` the neutron's id (−1 marks an atom's decay); (Z, N)
// (0, 1) → (1, 0); parent and daughter the Full_Tier rows of n and ¹H; mode
// β⁻; Q the channel's (782.347 keV); flags the channel's (`DF_ILLUSTRATIVE`:
// the neutron has no Detailed_Tier entry, so its spectrum is the allowed
// shape); the particles; `nu_kev` the lab antineutrino energy; `recoil_kev`
// the proton's kinetic energy in the neutron's rest frame (at most 0.7512 keV);
// `medium_kev` 0. There is no Composition_Event: no atom changed.
//
// Nothing here allocates.
use super::composition::NO_NUCLIDE;
use super::composition_api::U_C2_KJ_MOL;
use super::decay::{self, DecayEvent, KJ_PER_KEV};
use super::decay_modes::{self as dm, Mode};
use super::decay_products::{self as dp, Body, Tally};
use super::ledger::Col;
use super::nuclides;
use super::particles::Kind;
use super::rng::{self, Stream};
use super::types::State;

/// The sub key of every free-particle decay draw (see the module comment).
pub const SUB_PARTICLE: u32 = 1;
/// Draw k of the decay decision.
pub const K_DECIDE: u32 = 0;

/// The products of one free neutron's β⁻ decay in the lab frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FreeBeta {
    /// Proton and electron kinetic energies (kJ/mol) and unit directions.
    pub t_p: f64,
    pub d_p: [f64; 3],
    pub t_e: f64,
    pub d_e: [f64; 3],
    /// Antineutrino energy (kJ/mol) and unit direction.
    pub e_nu: f64,
    pub d_nu: [f64; 3],
    /// The proton's kinetic energy in the neutron's rest frame (kJ/mol).
    pub recoil: f64,
    /// (m_p + m_e − m_n)·c² (kJ/mol), summed in u: −Q.
    pub net_kj: f64,
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn axpy(a: [f64; 3], k: f64, b: [f64; 3]) -> [f64; 3] { [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]] }
fn unit(v: [f64; 3], fallback: [f64; 3]) -> [f64; 3] {
    let n = libm::sqrt(dot(v, v));
    if n > 0.0 && n.is_finite() { [v[0] / n, v[1] / n, v[2] / n] } else { fallback }
}

/// (m_p + m_e − m_n)·c² in kJ/mol, from the particles' rest masses summed in u.
pub fn net_kj() -> f64 {
    (Kind::Proton.rest_u() + Kind::Electron.rest_u() - Kind::Neutron.rest_u()) * U_C2_KJ_MOL
}

/// The electron's kinetic endpoint (kJ/mol) in the neutron's rest frame:
/// Q(Q + 2m_pc²)/2Mc², the two-body share with no antineutrino energy.
pub fn endpoint_kj() -> f64 {
    let (q, mp, me) = (0.0 - net_kj(), Kind::Proton.rest_kj(), Kind::Electron.rest_kj());
    q * (q + 2.0 * mp) / (2.0 * (mp + me + q))
}

/// The decay of a neutron of kinetic energy `t_n` (kJ/mol) moving along unit
/// `d_n`, with the electron at fraction `x` of its endpoint along unit `d_e`
/// and the antineutrino along unit `d_nu` in the rest frame (see the module
/// comment).
pub fn kinematics(t_n: f64, d_n: [f64; 3], x: f64, d_e: [f64; 3], d_nu: [f64; 3]) -> FreeBeta {
    let net = net_kj();
    let q = 0.0 - net;
    let (mn, mp, me) = (Kind::Neutron.rest_kj(), Kind::Proton.rest_kj(), Kind::Electron.rest_kj());
    // Rest frame (momenta as p·c in kJ/mol).
    let t_e = x.clamp(0.0, 1.0) * endpoint_kj();
    let pe = libm::sqrt(t_e * (t_e + 2.0 * me));
    let k = q - t_e;
    let b = pe * dot(d_e, d_nu);
    let x_nu = ((k * k + 2.0 * mp * k - pe * pe) / (2.0 * (k + mp + b))).clamp(0.0, k);
    let t_p = k - x_nu;
    let (p_e, p_nu) = ([pe * d_e[0], pe * d_e[1], pe * d_e[2]], [x_nu * d_nu[0], x_nu * d_nu[1], x_nu * d_nu[2]]);
    let p_p = [-(p_e[0] + p_nu[0]), -(p_e[1] + p_nu[1]), -(p_e[2] + p_nu[2])];
    // Boost to the lab along the neutron's motion.
    let pn = libm::sqrt(t_n * (t_n + 2.0 * mn));
    let (g1, gb) = (t_n / mn, pn / mn);
    let boost = |t: f64, m: f64, p: [f64; 3]| {
        let par = dot(p, d_n);
        (t + g1 * (t + m) + gb * par, axpy(p, g1 * par + gb * (t + m), d_n))
    };
    let (tp, pp) = boost(t_p, mp, p_p);
    let (te, pe_lab) = boost(t_e, me, p_e);
    let (enu, pnu) = boost(x_nu, 0.0, p_nu);
    FreeBeta { t_p: tp, d_p: unit(pp, d_n), t_e: te, d_e: unit(pe_lab, d_e), e_nu: enu, d_nu: unit(pnu, d_nu),
               recoil: t_p, net_kj: net }
}

/// Decide and apply this frame's free-neutron decays (see the module
/// comment); called by `decay::step` before the atoms. Allocates nothing.
pub fn step(st: &mut State) {
    if st.particles.n == 0 { return; }
    let Some(kn) = nuclides::find(0, 1) else { return };
    let lambda = decay::lambda(kn);
    if lambda == 0.0 { return; }
    let m_n = Kind::Neutron.rest_kev();
    let mut i = 0;
    while i < st.particles.n {
        let p = &st.particles;
        if p.kind[i] != Kind::Neutron as u8 { i += 1; continue; }
        let gamma = 1.0 + p.ke[i] / m_n;
        let u = rng::uniform(st.rng_seed, Stream::Decay, st.frame_count, SUB_PARTICLE, p.id[i], K_DECIDE);
        // A decayed neutron's record is gone: record i is the next one.
        // Its products are protons and electrons, which this loop skips.
        if u < decay::frame_probability(lambda / gamma, st.decay_scale) && decay_neutron(st, i, kn) { continue; }
        i += 1;
    }
}

/// Decay live record `i`, a neutron of Full_Tier row `kn`; false, changing
/// nothing, when the row has no β⁻ channel.
fn decay_neutron(st: &mut State, i: usize, kn: u16) -> bool {
    let ch = dm::channels(&mut st.beta_cache, kn);
    let Some(c) = ch.list[..ch.n].iter().find(|c| c.steps[0].mode == Mode::BetaMinus).copied() else { return false };
    let s = c.steps[0];
    let cdf = decay::step_cdf(&st.beta_cache, &s, None, 1);
    let p = &st.particles;
    let (id, t_n) = (p.id[i], p.ke[i] * KJ_PER_KEV);
    let pos = [p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]];
    let d_n = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    let (seed, frame) = (st.rng_seed, st.frame_count);
    let u = rng::uniform(seed, Stream::Decay, frame, SUB_PARTICLE, id, dp::K_BETA_ENERGY);
    let d_e = rng::isotropic(seed, Stream::Decay, frame, SUB_PARTICLE, id, dp::K_BETA_DIR);
    let d_nu = rng::isotropic(seed, Stream::Decay, frame, SUB_PARTICLE, id, dp::K_NU_DIR);
    let x = cdf.as_ref().map_or(u, |c| dp::inverse_cdf(c, u));
    let f = kinematics(t_n, d_n, x, d_e, d_nu);
    st.particles.remove(i);
    let mut t = Tally::new();
    t.put(st, Body::Particle(Kind::Proton), pos, f.d_p, f.t_p);
    t.put(st, Body::Particle(Kind::Electron), pos, f.d_e, f.t_e);
    t.escaped += f.e_nu;
    st.ledger.add(Col::RestMass, f.net_kj);
    st.ledger.rest_leaves(t.rest_out);
    st.ledger.add(Col::ParticleKe, 0.0 - t_n);
    st.ledger.add(Col::ParticleKe, t.live_ke);
    st.ledger.add(Col::Escaped, t.escaped);
    let d = &mut st.decay_stats;
    (d.steps, d.free, d.unspawned) = (d.steps + 1, d.free + 1, d.unspawned + t.e.unspawned as u64);
    let ev = DecayEvent { frame: st.frame_count, slot: -1, parent_particle: id as i64, before: (0, 1), after: (1, 0),
                          parent: kn, daughter: nuclides::find(1, 0).unwrap_or(NO_NUCLIDE), mode: Mode::BetaMinus,
                          q_kev: s.q_kev, level_kev: 0.0, flags: (ch.flags | c.flags | t.e.flags) as u16,
                          n_particles: t.e.n_particles, first_particle: t.e.first_particle,
                          nu_kev: f.e_nu / KJ_PER_KEV, recoil_kev: f.recoil / KJ_PER_KEV, medium_kev: 0.0 };
    decay::log(st, &ev);
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn q_and_the_endpoints_follow_the_masses() {
        let q_kev = -net_kj() / KJ_PER_KEV;
        assert!((q_kev - 782.347).abs() < 1e-3, "Q {q_kev}");
        let te = endpoint_kj() / KJ_PER_KEV;
        // At the endpoint the proton recoils against the electron alone: 0.751 keV.
        assert!((q_kev - te - 0.7512).abs() < 1e-3, "the electron endpoint is Q less the proton's recoil: {te}");
        let (k, n) = (nuclides::find(0, 1).unwrap(), nuclides::find(0, 1).map(decay::lambda).unwrap());
        assert!((n - core::f64::consts::LN_2 / 609.8).abs() < 1e-7 * n, "t½ 609.8 s: λ {n} (row {k})");
    }

    #[test]
    fn the_decay_closes_energy_and_momentum_in_the_lab() {
        let (mn, mp, me) = (Kind::Neutron.rest_kj(), Kind::Proton.rest_kj(), Kind::Electron.rest_kj());
        let q = -net_kj();
        let big_m = mp + me + q;
        let t_p_max = ((big_m - mp) * (big_m - mp) - me * me) / (2.0 * big_m);
        assert!((t_p_max / KJ_PER_KEV - 0.7512).abs() < 1e-3, "the largest recoil, 751 eV: {}", t_p_max / KJ_PER_KEV);
        let p_of = |m: f64, t: f64| libm::sqrt(t * (t + 2.0 * m));
        let dirs = [[1.0, 0.0, 0.0], [0.0, 0.6, 0.8], [-0.48, 0.6, -0.64], [0.0, 0.0, -1.0]];
        for t_kev in [2.53e-5, 1.0, 1e3, 4e3, 2e4] {
            for (j, &x) in [0.0, 0.1, 0.5, 0.9, 1.0].iter().enumerate() {
                let (d_n, d_e, d_nu) = (dirs[j % 4], dirs[(j + 1) % 4], dirs[(j + 2) % 4]);
                let t_n = t_kev * KJ_PER_KEV;
                let f = kinematics(t_n, d_n, x, d_e, d_nu);
                let e_sum = f.t_p + f.t_e + f.e_nu;
                assert!((e_sum - (t_n + q)).abs() <= 1e-12 * (t_n + q) + 1e-9, "{t_kev} keV x {x}: {e_sum} vs {}", t_n + q);
                let pn = p_of(mn, t_n);
                let mut r = [pn * d_n[0], pn * d_n[1], pn * d_n[2]];
                for (m, t, d) in [(mp, f.t_p, f.d_p), (me, f.t_e, f.d_e), (0.0, f.e_nu, f.d_nu)] {
                    r = axpy(r, -p_of(m, t), d);
                }
                let scale = pn + p_of(mp, f.t_p) + p_of(me, f.t_e) + f.e_nu;
                assert!(libm::sqrt(dot(r, r)) <= 1e-9 * scale, "{t_kev} keV x {x}: momentum {r:?} of {scale}");
                assert!(f.recoil >= 0.0 && f.recoil <= t_p_max * (1.0 + 1e-9), "recoil {}", f.recoil / KJ_PER_KEV);
                assert!(f.t_p > 0.0 && f.e_nu >= 0.0 && f.t_e >= 0.0);
            }
        }
    }
}
