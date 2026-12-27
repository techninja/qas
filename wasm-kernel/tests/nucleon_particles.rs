//! Subatomic-expansion task 3.21: nucleon particles (design Components 4
//! "Free neutrons" and 5 "Nucleons"; Req 31.1, 31.2, 11.1).
//!
//! * A neutron goes straight with constant kinetic energy and moves no atom,
//!   also when its path crosses one (no slowing, scattering or ionisation).
//! * A free neutron β⁻-decays at the first boundary whose keyed draw on
//!   (Decay, frame, sub 1, its id, k 0) falls below p = −expm1(−(λ/γ)·s·Δt),
//!   with λ from the 609.8 s Full_Tier half-life; the survivors follow the
//!   binomial band and the electrons the β spectrum.
//! * Each free decay conserves baryons, charge, momentum and energy, writes
//!   a Decay_Event that names the particle, and keeps the ledger sum.
//! * A thermal proton becomes an H⁺ atom and a thermal α a He²⁺ atom at the
//!   frame boundary, in the lowest free slot, with the particle's rest mass,
//!   charge, position and kinetic energy; the ledger sum is that of the run
//!   without the particle through the conversion frame. A 1 eV proton does
//!   not stop, and a full atom table keeps the particle until a slot frees.
//! * With the layer off nothing of this runs.
//!
//! Run with `cargo test --release --features cli --test nucleon_particles -- --nocapture`.
use wasm_kernel::physics::atom_add::{self, NewAtom, NOT_BORN};
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::{self, Mode};
use wasm_kernel::physics::free_decay::{self as fd, K_DECIDE, SUB_PARTICLE};
use wasm_kernel::physics::ledger::{self, Col, LG_SUM};
use wasm_kernel::physics::particles::{self as pt, Bounds, Kind, Spawn};
use wasm_kernel::physics::rng::{uniform, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

const THERMAL_KEV: f64 = 2.53e-5;

fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    st
}

fn spawn(kind: Kind, pos: [f64; 3], dir: [f64; 3], ke_kev: f64) -> Spawn { Spawn { kind, pos, dir, ke_kev } }

fn neutron_row() -> u16 { nuclides::find(0, 1).unwrap() }

/// The record index of particle `id`, if it is live.
fn find(st: &State, id: u32) -> Option<usize> { (0..st.particles.n).find(|&i| st.particles.id[i] == id) }

fn rows(st: &State) -> Vec<Vec<f64>> { decay::events(st).chunks_exact(DECAY_EVENT_STRIDE).map(|r| r.to_vec()).collect() }

/// The Decay_Clock factor that gives a thermal neutron decay probability `p` per frame.
fn scale_for(p: f64) -> f64 { -libm::log(1.0 - p) / (decay::lambda(neutron_row()) * FRAME_S) }

#[test]
fn a_neutron_goes_straight_with_constant_energy() {
    let neutrons = [spawn(Kind::Neutron, [400.0, 1000.0, 0.0], [1.0, 0.2, 0.0], THERMAL_KEV),
                    // Through the Cl⁻ at (836.08, 780) and the Na⁺ at (600, 780).
                    spawn(Kind::Neutron, [700.0, 780.0, 0.0], [1.0, 0.0, 0.0], 1e-3),
                    spawn(Kind::Neutron, [600.0, 1000.0, 0.0], [0.0, -1.0, 0.0], 0.1)];
    let run = |with: bool| {
        let mut st = builder();
        if with { for s in &neutrons { pt::inject(&mut st, s).unwrap(); } }
        let mut track = Vec::new();
        for _ in 0..40 {
            let before: Vec<(u32, [f64; 3])> = (0..st.particles.n)
                .map(|i| (st.particles.id[i], [st.particles.pos[3 * i], st.particles.pos[3 * i + 1], st.particles.pos[3 * i + 2]]))
                .collect();
            step_frame_inner(&mut st);
            track.push(before);
        }
        (st, track)
    };
    let ((plain, _), (st, track)) = (run(false), run(true));
    assert_eq!(plain.atoms, st.atoms, "the neutrons moved no atom");
    let b = Bounds::of(&st);
    let mut checked = 0;
    for (f, before) in track.iter().enumerate().skip(1) {
        for &(id, p0) in &track[f - 1] {
            let Some(&(_, p1)) = before.iter().find(|x| x.0 == id) else { continue };
            let s = &neutrons[id as usize];
            let reach = pt::frame_reach_pm(Kind::Neutron, s.ke_kev);
            let n = (s.dir[0] * s.dir[0] + s.dir[1] * s.dir[1] + s.dir[2] * s.dir[2]).sqrt();
            let (dx, dy, dz) = mic(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2], b.ext[0], b.ext[1], b.ext[2]);
            for (a, d) in [dx, dy, dz].into_iter().enumerate() {
                assert!((d - s.dir[a] / n * reach).abs() < 1e-9, "neutron {id} frame {f} axis {a}: {d}");
            }
            checked += 1;
        }
    }
    for i in 0..st.particles.n {
        let s = &neutrons[st.particles.id[i] as usize];
        assert_eq!(st.particles.ke[i].to_bits(), s.ke_kev.to_bits(), "no slowing");
        let n = (s.dir[0] * s.dir[0] + s.dir[1] * s.dir[1] + s.dir[2] * s.dir[2]).sqrt();
        assert_eq!(&st.particles.dir[3 * i..3 * i + 3], &s.dir.map(|d| d / n), "no scattering");
    }
    // The 100 eV neutron crossed the Na⁺ and escaped at one diagonal; the slow ones still drift.
    assert_eq!((st.particles.n, st.particles.stats.escaped, st.decay_stats.free, st.n_atoms), (2, 1, 0, 7));
    assert!(checked > 70, "{checked} neutron moves checked");
}

#[test]
fn free_neutron_decay_follows_the_half_life_under_the_decay_clock() {
    let mut st = builder();
    let p = 0.02;
    assert!(decay::set_scale(&mut st, scale_for(p)));
    let (n0, frames) = (400u32, 60u64);
    for k in 0..n0 {
        let pos = [100.0 + 4.5 * k as f64, 150.0 + 2.0 * (k % 400) as f64, -100.0 + 0.5 * k as f64];
        pt::inject(&mut st, &spawn(Kind::Neutron, pos, [1.0, 0.0, 0.0], THERMAL_KEV)).unwrap();
    }
    let lambda = decay::lambda(neutron_row());
    let gamma = 1.0 + THERMAL_KEV / Kind::Neutron.rest_kev();
    let pr = decay::frame_probability(lambda / gamma, st.decay_scale);
    assert!((pr - p).abs() < 1e-12, "p {pr}");
    let mut events = Vec::new();
    for _ in 0..frames {
        step_frame_inner(&mut st);
        events.extend(rows(&st));
    }
    // Each neutron decayed exactly at the first frame whose keyed draw fell below p.
    let first = |id: u32| (0..frames).find(|&f| uniform(st.rng_seed, Stream::Decay, f, SUB_PARTICLE, id, K_DECIDE) < pr);
    let mut survivors = 0;
    for id in 0..n0 {
        let ev: Vec<&Vec<f64>> = events.iter().filter(|r| r[DE_PARENT_PARTICLE] == id as f64).collect();
        match first(id) {
            Some(f) => {
                assert_eq!(ev.len(), 1, "neutron {id}");
                let r = ev[0];
                assert_eq!((r[DE_FRAME], r[DE_SLOT], r[DE_SUB]), (f as f64, -1.0, 0.0), "neutron {id}");
                assert!(find(&st, id).is_none());
            }
            None => {
                assert!(ev.is_empty() && find(&st, id).is_some(), "neutron {id} survives");
                survivors += 1;
            }
        }
    }
    let q = (1.0 - p).powi(frames as i32);
    let (want, sigma) = (n0 as f64 * q, (n0 as f64 * q * (1.0 - q)).sqrt());
    let z = (survivors as f64 - want) / sigma;
    eprintln!("free neutrons at s = {:e} (apparent t½ {:.3e} s): {survivors} of {n0} survive {frames} frames, \
               expected {want:.1} ± {sigma:.1} ({z:+.2}σ)", st.decay_scale, 609.8 / st.decay_scale);
    assert!(z.abs() < 3.0, "{z}σ");
    assert_eq!((st.decay_stats.free, st.decay_stats.unspawned), ((n0 - survivors) as u64, 0));
    // No neutron decays at a factor of 0, and none at real half-lives.
    for s in [0.0, 1.0] {
        let mut st = builder();
        decay::set_scale(&mut st, s);
        pt::inject(&mut st, &spawn(Kind::Neutron, [400.0, 1000.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV)).unwrap();
        for _ in 0..30 { step_frame_inner(&mut st); }
        assert_eq!((st.decay_stats.free, st.particles.n), (0, 1), "s = {s}");
    }
}

#[test]
fn a_fast_neutron_decays_at_its_dilated_rate() {
    // 5 boundaries of 400 neutrons of 20 MeV (γ = 1.0213) at p ≈ 0.5: each
    // decision is the keyed rule with λ/γ, not λ.
    let mut st = Box::new(State::new());
    st.subatomic = true;
    decay::set_scale(&mut st, scale_for(0.5));
    let gamma = 1.0 + 2e4 / Kind::Neutron.rest_kev();
    let lambda = decay::lambda(neutron_row());
    let (pr, p_rest) = (decay::frame_probability(lambda / gamma, st.decay_scale), decay::frame_probability(lambda, st.decay_scale));
    let (mut between, mut decayed) = (0, 0);
    for f in 0..5u64 {
        st.particles.n = 0;
        let ids: Vec<u32> = (0..400u32)
            .map(|k| pt::inject(&mut st, &spawn(Kind::Neutron, [5.0 * k as f64, 600.0, 0.0], [0.0, 1.0, 0.0], 2e4)).unwrap())
            .collect();
        st.frame_count = 17 + f;
        decay::step(&mut st);
        for &id in &ids {
            let u = uniform(st.rng_seed, Stream::Decay, 17 + f, SUB_PARTICLE, id, K_DECIDE);
            assert_eq!(find(&st, id).is_none(), u < pr, "neutron {id}: u {u}, p {pr}");
            between += (u >= pr && u < p_rest) as u32;
            decayed += (u < pr) as u32;
        }
    }
    eprintln!("20 MeV: p {pr:.5} against {p_rest:.5} at rest; {decayed} of 2000 decayed, {between} draws fall between");
    assert!(between > 0 && decayed as u64 == st.decay_stats.free, "the dilation decides some draws");
}

#[test]
fn a_free_decay_conserves_baryons_charge_momentum_and_energy() {
    let mut st = Box::new(State::new());
    st.subatomic = true;
    let kes = [THERMAL_KEV, 1e-3, 1.0, 100.0, 1e3, 4e3, 2e4];
    let dirs = [[1.0, 0.0, 0.0], [0.0, 0.6, 0.8], [-0.48, 0.6, -0.64], [0.0, 0.0, -1.0]];
    for (k, &e) in kes.iter().enumerate() {
        pt::inject(&mut st, &spawn(Kind::Neutron, [300.0 * k as f64, 600.0, 0.0], dirs[k % 4], e)).unwrap();
    }
    let s0 = ledger::sum_now(&st);
    decay::set_scale(&mut st, 1e30);
    decay::step(&mut st);
    let s1 = ledger::sum_now(&st);
    let ev = rows(&st);
    assert_eq!((ev.len(), st.decay_stats.free, st.particles.n), (kes.len(), kes.len() as u64, 2 * kes.len()));
    let (q, (mn, mp, me)) = (-fd::net_kj(), (Kind::Neutron.rest_kj(), Kind::Proton.rest_kj(), Kind::Electron.rest_kj()));
    let pc = |m: f64, t: f64| (t * (t + 2.0 * m)).sqrt();
    let (mut e_worst, mut p_worst, mut recoil_max) = (0.0f64, 0.0f64, 0.0f64);
    for (k, r) in ev.iter().enumerate() {
        let (h1, n) = (nuclides::find(1, 0).unwrap(), neutron_row());
        assert_eq!((r[DE_SLOT], r[DE_PARENT_PARTICLE], r[DE_Z0], r[DE_N0], r[DE_Z1], r[DE_N1]), (-1.0, k as f64, 0.0, 1.0, 1.0, 0.0));
        assert_eq!((r[DE_PARENT], r[DE_DAUGHTER], r[DE_MODE], r[DE_N_PARTICLES], r[DE_MEDIUM_KEV]),
                   (n as f64, h1 as f64, Mode::BetaMinus as u8 as f64, 2.0, 0.0));
        assert!((r[DE_Q_KEV] - 782.347).abs() < 1e-3 && r[DE_FLAGS] as u8 & DF_ILLUSTRATIVE != 0, "{r:?}");
        let (ip, ie) = (find(&st, r[DE_FIRST_PARTICLE] as u32).unwrap(), find(&st, r[DE_FIRST_PARTICLE] as u32 + 1).unwrap());
        let pp = &st.particles;
        // Baryons and charge: n → p + e⁻ (+ ν̄).
        assert_eq!((pp.kind[ip], pp.kind[ie]), (Kind::Proton as u8, Kind::Electron as u8));
        assert_eq!(Kind::Neutron.charge(), Kind::Proton.charge() + Kind::Electron.charge());
        assert_eq!(&pp.pos[3 * ip..3 * ip + 3], &[300.0 * k as f64, 600.0, 0.0], "born at the neutron");
        let t_n = kes[k] * KJ_PER_KEV;
        let (t_p, t_e, e_nu) = (pp.ke[ip] * KJ_PER_KEV, pp.ke[ie] * KJ_PER_KEV, r[DE_NU_KEV] * KJ_PER_KEV);
        let e_err = ((t_p + t_e + e_nu) - (t_n + q)).abs() / (t_n + q);
        let d = dirs[k % 4];
        let mut miss = [0.0; 3];
        for a in 0..3 {
            miss[a] = pc(mn, t_n) * d[a] - pc(mp, t_p) * pp.dir[3 * ip + a] - pc(me, t_e) * pp.dir[3 * ie + a];
        }
        // The antineutrino carries the missing momentum: |p_ν|c = E_ν.
        let p_err = ((miss[0] * miss[0] + miss[1] * miss[1] + miss[2] * miss[2]).sqrt() - e_nu).abs()
            / (pc(mn, t_n) + pc(mp, t_p) + pc(me, t_e) + e_nu);
        (e_worst, p_worst, recoil_max) = (e_worst.max(e_err), p_worst.max(p_err), recoil_max.max(r[DE_RECOIL_KEV]));
        assert!(e_err < 1e-12 && p_err < 1e-9, "{} keV: energy {e_err:e}, momentum {p_err:e}", kes[k]);
    }
    eprintln!("free decays at {kes:?} keV: worst relative energy {e_worst:e}, momentum {p_worst:e}; \
               largest rest-frame recoil {recoil_max:.4} keV; ledger sum moved {:e} kJ/mol", s1 - s0);
    assert!(recoil_max < 0.7513);
    // The rest-mass column holds the seven neutrons' 6.3·10¹¹ kJ/mol: its rounding.
    assert!((s1 - s0).abs() < 1e-3, "ledger sum {s0} → {s1}");
    let nu: f64 = ev.iter().map(|r| r[DE_NU_KEV] * KJ_PER_KEV).sum();
    assert!((st.ledger.col(Col::Escaped) - nu).abs() < 1e-12 * nu, "the antineutrinos are escaped");
}

#[test]
fn a_neutron_an_atom_emits_is_decided_at_the_next_boundary() {
    // ⁵He → ⁴He + n at p = 1: the neutron is born live and decays one boundary later.
    let mut st = builder();
    let s = 4;
    (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (2, 3, 2, nuclides::find(2, 3).unwrap());
    composition::derive(&mut st, s);
    decay::set_scale(&mut st, 1e30);
    decay::step(&mut st);
    let ev = rows(&st);
    assert_eq!((ev.len(), ev[0][DE_MODE], ev[0][DE_PARENT_PARTICLE]), (1, Mode::Neutron as u8 as f64, -1.0));
    let id = ev[0][DE_FIRST_PARTICLE] as u32;
    assert!(find(&st, id).is_some() && st.decay_stats.free == 0, "not decided at its birth boundary");
    st.frame_count += 1;
    decay::step(&mut st);
    let ev = rows(&st);
    assert_eq!((ev.len(), ev[0][DE_PARENT_PARTICLE], ev[0][DE_SLOT], st.decay_stats.free), (1, id as f64, -1.0, 1));
    assert!(find(&st, id).is_none());
}

#[test]
fn free_decay_electrons_follow_the_beta_spectrum() {
    let mut st = Box::new(State::new());
    st.subatomic = true;
    decay::set_scale(&mut st, 1e30);
    // 10 boundaries of 50 thermal neutrons, so every product finds room.
    let mut te = Vec::new();
    for f in 0..10u64 {
        st.particles.n = 0;
        for k in 0..50 { pt::inject(&mut st, &spawn(Kind::Neutron, [40.0 * k as f64, 600.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV)).unwrap(); }
        st.frame_count = f;
        decay::step(&mut st);
        te.extend((0..st.particles.n).filter(|&i| st.particles.kind[i] == Kind::Electron as u8).map(|i| st.particles.ke[i]));
    }
    assert_eq!((te.len(), st.decay_stats.free, st.decay_stats.unspawned), (500, 500, 0));
    let ch = decay_modes::channels(&mut st.beta_cache, neutron_row());
    let cdf = decay::beta_cdf(&st.beta_cache, &ch.list[0].steps[0], None).unwrap().to_vec();
    let m = cdf.len() - 1;
    let mean_x: f64 = (0..m).map(|k| (cdf[k + 1] - cdf[k]) * (k as f64 + 0.5) / m as f64).sum();
    let want = mean_x * fd::endpoint_kj() / KJ_PER_KEV;
    te.retain(|&x| x > 0.0);
    let mean = te.iter().sum::<f64>() / te.len() as f64;
    let sd = (te.iter().map(|x| (x - mean) * (x - mean)).sum::<f64>() / te.len() as f64).sqrt();
    let z = (mean - want) / (sd / (te.len() as f64).sqrt());
    eprintln!("{} free-decay electrons: mean {mean:.2} keV against the CDF's {want:.2} keV ({z:+.2} SE)", te.len());
    assert!(z.abs() < 3.0 && te.len() > 200);
    assert!(te.iter().all(|&x| x <= fd::endpoint_kj() / KJ_PER_KEV * (1.0 + 1e-9)));
}

/// atom_builder for `frames` frames with `s` injected before frame 2's step; the ledger rows.
fn convert(s: Option<Spawn>, frames: u64) -> (Box<State>, Vec<[f64; ledger::LEDGER_LEN]>) { convert_at(s, frames, None) }

/// `convert` at Range_Scale `rs` (task 3.27; None keeps the load's default).
fn convert_at(s: Option<Spawn>, frames: u64, rs: Option<f64>) -> (Box<State>, Vec<[f64; ledger::LEDGER_LEN]>) {
    let mut st = builder();
    if let Some(r) = rs { st.range_scale = r; }
    let mut rows = Vec::new();
    for f in 0..frames {
        if f == 2 { if let Some(s) = s { pt::inject(&mut st, &s).unwrap(); } }
        step_frame_inner(&mut st);
        rows.push(*ledger::row(&st).unwrap());
    }
    (st, rows)
}

#[test]
fn a_thermal_proton_becomes_an_h_plus_atom_and_the_ledger_stays_closed() {
    let (pos, dir) = ([1700.0, 200.0, 0.0], [0.6, 0.8, 0.0]);
    let (plain, base) = convert(None, 4);
    let (st, rows) = convert(Some(spawn(Kind::Proton, pos, dir, THERMAL_KEV)), 3);
    assert_eq!((st.particles.n, st.n_atoms, st.particles.stats.settled), (0, 8, 1), "it stopped at its first boundary");
    let s = 7;
    let b = s * ATOM_STRIDE;
    assert_eq!((st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.el_idx[s], st.born[s]), (1, 0, 0, 0, 0));
    assert_eq!(st.atoms[b + 9].to_bits(), Kind::Proton.rest_u().to_bits(), "M(¹H) − m_e");
    assert_eq!((st.atoms[b + 10], composition::net_charge(&st, s)), (1.0, 1), "H⁺");
    assert_eq!(&st.atoms[b..b + 3], &pos, "where it stopped");
    let v = (2.0 * THERMAL_KEV * KJ_PER_KEV / Kind::Proton.rest_u()).sqrt();
    let n = (dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]).sqrt();
    assert_eq!(&st.atoms[b + 3..b + 6], &dir.map(|d| d / n * v), "its direction, √(2T/m)");
    assert_eq!(atom_add::born_rows(&st), [7.0, 0.0]);
    // The conversion books KE only: particle_ke back to 0, the rest energy kept.
    assert_eq!((st.ledger.col(Col::ParticleKe), st.ledger.col(Col::RestMass)), (0.0, Kind::Proton.rest_kj()));
    for (f, (p, q)) in base.iter().zip(&rows).enumerate() {
        assert!((p[LG_SUM] - q[LG_SUM]).abs() < 1e-3, "frame {f}: ledger sum {} vs {}", q[LG_SUM], p[LG_SUM]);
    }
    // At the boundary itself (no force call between): the sum moves by rounding only.
    let mut st = builder();
    for _ in 0..3 { step_frame_inner(&mut st); }
    pt::inject(&mut st, &spawn(Kind::Proton, pos, dir, THERMAL_KEV)).unwrap();
    let s0 = ledger::sum_now(&st);
    pt::transport(&mut st);
    let s1 = ledger::sum_now(&st);
    assert!(st.particles.n == 0 && (s1 - s0).abs() < 1e-9, "{s0} → {s1}");
    // The next force call adds the H⁺'s pair and self-energy terms (unbooked until task 3.9).
    let (st4, rows4) = convert(Some(spawn(Kind::Proton, pos, dir, THERMAL_KEV)), 4);
    let jump = (rows4[3][LG_SUM] - rows4[2][LG_SUM]) - (base[3][LG_SUM] - base[2][LG_SUM]);
    eprintln!("H⁺ born in slot 7 at frame 3: the next frame's PE change {jump:+.3} kJ/mol (the task 3.1 force-field gap)");
    assert!(jump.is_finite() && st4.n_atoms == 8 && plain.n_atoms == 7);
}

#[test]
fn a_thermal_alpha_becomes_he2_and_a_1ev_proton_stops_in_the_medium() {
    let alpha = spawn(Kind::Alpha, [1700.0, 200.0, 0.0], [0.0, 0.0, 1.0], THERMAL_KEV);
    let (st, _) = convert(Some(alpha), 3);
    let (s, b) = (7, 7 * ATOM_STRIDE);
    assert_eq!((st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.el_idx[s]), (2, 2, 0, 16), "bare ⁴He");
    assert_eq!((st.atoms[b + 9].to_bits(), st.atoms[b + 10]), (Kind::Alpha.rest_u().to_bits(), 2.0), "He²⁺");
    // 1 eV is far above 3/2 kT: with the medium off (Range_Scale 0, task
    // 3.27) the proton stays a particle and drifts. The medium stops it
    // within its first segment (its air range is far below a pm at the
    // default Range_Scale), and it becomes H⁺.
    let p1 = spawn(Kind::Proton, [1700.0, 200.0, 0.0], [1.0, 0.0, 0.0], 1e-3);
    let (st, _) = convert_at(Some(p1), 10, Some(0.0));
    assert_eq!((st.particles.n, st.n_atoms, st.particles.stats.settled), (1, 7, 0));
    let (st, _) = convert(Some(p1), 10);
    assert_eq!((st.particles.n, st.n_atoms, st.particles.stats.settled), (0, 8, 1));
    // With the medium off the neutron, electron and positron never stop by
    // this rule; with it only the neutron flies on (an electron at rest is
    // captured or joins the medium, a positron annihilates; task 3.27).
    for kind in [Kind::Neutron, Kind::Electron, Kind::Positron] {
        let s = spawn(kind, [1700.0, 200.0, 0.0], [1.0, 0.0, 0.0], 1e-9);
        let (st, _) = convert_at(Some(s), 4, Some(0.0));
        assert_eq!((st.particles.n, st.n_atoms), (1, 7), "{kind:?}");
        let (st, _) = convert(Some(s), 4);
        assert_eq!((st.particles.n, st.n_atoms), (usize::from(kind == Kind::Neutron), 7), "{kind:?} in the medium");
    }
}

#[test]
fn a_full_atom_table_keeps_the_stopped_particle_until_a_slot_frees() {
    let mut st = builder();
    step_frame_inner(&mut st);
    let h = NewAtom { pos: [0.0; 3], vel: [0.0; 3], mass: 1.008, charge: 0.0, el: 0, t_eff: 298.0 };
    while let Some(s) = atom_add::free_slot(&st) { atom_add::place(&mut st, s, &NewAtom { pos: [s as f64, 50.0, 0.0], ..h }); }
    assert_eq!(st.n_atoms, MAX_ATOMS);
    pt::inject(&mut st, &spawn(Kind::Proton, [1700.0, 200.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV)).unwrap();
    for _ in 0..3 { pt::transport(&mut st); }
    assert_eq!((st.particles.n, st.particles.stats.no_slot, st.particles.pos[0]), (1, 3, 1700.0), "kept, unmoved");
    st.active[100] = false;
    st.rebuild_slots();
    pt::transport(&mut st);
    assert_eq!((st.particles.n, st.n_atoms, st.comp.z[100], st.comp.ne[100], st.born[100]), (0, MAX_ATOMS, 1, 0, 0));
}

#[test]
fn layer_off_runs_are_unchanged() {
    for scene in ["atom_builder", "water_cluster"] {
        let run = |spawns: bool| {
            let mut st = Box::new(State::new());
            assert!(load_scene_by_id_seeded(&mut st, scene, None));
            set_layer(&mut st, false);
            for f in 0..30 {
                if spawns && f == 2 {
                    for kind in [Kind::Proton, Kind::Alpha, Kind::Neutron] {
                        let s = spawn(kind, [500.0, 500.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV);
                        assert_eq!(pt::inject(&mut st, &s), Err(pt::SpawnError::LayerOff));
                    }
                }
                step_frame_inner(&mut st);
            }
            st
        };
        let (a, b) = (run(false), run(true));
        assert_eq!(a.atoms, b.atoms, "{scene}");
        assert!(b.born.iter().all(|&x| x == NOT_BORN) && b.particles.stats == pt::ParticleStats::default());
        assert_eq!((b.decay_stats, b.n_decay), (decay::DecayStats::default(), 0));
    }
}
