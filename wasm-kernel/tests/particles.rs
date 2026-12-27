//! Subatomic-expansion task 3.5: the Particle_System (design Component 5, D6;
//! Req 11.1–11.6, 31.1, 34.1). The capped SoA drops and counts at capacity
//! and the run goes on; the ids are per run and the records stay in
//! ascending id; the motion is ballistic and exact to rounding, wraps
//! through the periodic faces, and ends at one box diagonal (a photon at the
//! first face, a 2-D domain at its z slab); an escape moves the particle's
//! energy to the ledger's `escaped` column and keeps the ledger sum; the
//! layer off refuses spawns and a switch-off drops the particles; and
//! particles that meet no atom change none (their interactions, task 3.9,
//! are `tests/particle_interact.rs`).
//!
//! Run with `cargo test --release --features cli --test particles`.
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::ledger::{self, Col, LG_PARTICLE_OVERFLOW, LG_SUM};
use wasm_kernel::physics::particles::{self as pt, Bounds, Kind, SpawnError, Spawn, MAX_PARTICLES, SEGMENT_PM};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

const THERMAL_KEV: f64 = 2.53e-5;

/// An empty State with the layer on (the transport needs no atoms).
fn bare() -> Box<State> {
    let mut st = Box::new(State::new());
    st.subatomic = true;
    st
}

fn spawn(kind: Kind, pos: [f64; 3], dir: [f64; 3], ke_kev: f64) -> Spawn { Spawn { kind, pos, dir, ke_kev } }

fn pos(st: &State, i: usize) -> [f64; 3] { [st.particles.pos[3 * i], st.particles.pos[3 * i + 1], st.particles.pos[3 * i + 2]] }

#[test]
fn spawn_drops_and_counts_at_capacity_and_the_run_goes_on() {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    let n = spawn(Kind::Neutron, [500.0, 600.0, 0.0], [0.0, 1.0, 0.0], THERMAL_KEV);
    for k in 0..MAX_PARTICLES as u32 { assert_eq!(pt::inject(&mut st, &n), Ok(k)); }
    let sum = ledger::sum_now(&st);
    assert_eq!(pt::inject(&mut st, &n), Err(SpawnError::Full));
    assert_eq!(pt::inject(&mut st, &spawn(Kind::Photon, [0.0; 3], [1.0, 0.0, 0.0], 1.0)), Err(SpawnError::Full));
    assert_eq!(ledger::sum_now(&st).to_bits(), sum.to_bits(), "a dropped particle books nothing");
    assert_eq!((st.particles.n, st.particles.next_id, st.particles.stats.dropped), (MAX_PARTICLES, 512, 2));
    for _ in 0..3 { step_frame_inner(&mut st); }
    assert_eq!(ledger::row(&st).unwrap()[LG_PARTICLE_OVERFLOW], 2.0, "particle_overflow");
    assert_eq!((st.particles.n, st.frame_count), (MAX_PARTICLES, 3));
    // Invalid inputs are refused before the capacity check and not counted.
    for (s, e) in [(spawn(Kind::Alpha, [f64::NAN, 0.0, 0.0], [1.0, 0.0, 0.0], 1.0), SpawnError::BadPosition),
                   (spawn(Kind::Alpha, [0.0; 3], [0.0; 3], 1.0), SpawnError::BadDirection),
                   (spawn(Kind::Alpha, [0.0; 3], [1.0, 0.0, 0.0], 0.0), SpawnError::BadEnergy),
                   (spawn(Kind::Alpha, [0.0; 3], [1.0, 0.0, f64::INFINITY], 1.0), SpawnError::BadDirection)] {
        assert_eq!(pt::inject(&mut st, &s), Err(e));
    }
    assert_eq!(st.particles.stats.dropped, 2);
    assert_eq!(pt::inject_code(&mut st, 9, [0.0; 3], [1.0, 0.0, 0.0], 1.0), -1.0, "bad kind");
}

#[test]
fn ids_are_per_run_and_records_stay_in_ascending_id() {
    let mut st = bare();
    // Photons leave in their first frame, neutrons drift: escapes compact the records in order.
    for k in 0..12u32 {
        let kind = if k % 3 == 1 { Kind::Photon } else { Kind::Neutron };
        assert_eq!(pt::inject(&mut st, &spawn(kind, [100.0 * k as f64, 600.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV)), Ok(k));
    }
    pt::transport(&mut st);
    let ids: Vec<u32> = st.particles.id[..st.particles.n].to_vec();
    assert_eq!(ids, [0, 2, 3, 5, 6, 8, 9, 11]);
    assert_eq!(st.particles.stats.escaped, 4);
    let rows = pt::snapshot_rows(&st);
    assert_eq!(rows.len(), 8 * pt::PARTICLE_STRIDE);
    assert_eq!(rows.chunks_exact(6).map(|r| (r[0], r[1])).collect::<Vec<_>>(),
               ids.iter().map(|&i| (i as f64, Kind::Neutron as u8 as f64)).collect::<Vec<_>>());
    // A switch-off drops them and keeps the counter; the next id follows on.
    set_layer(&mut st, false);
    assert_eq!((st.particles.n, pt::snapshot_rows(&st).len()), (0, 0));
    assert_eq!(pt::inject(&mut st, &spawn(Kind::Alpha, [0.0; 3], [1.0, 0.0, 0.0], 1.0)), Err(SpawnError::LayerOff));
    set_layer(&mut st, true);
    assert_eq!(pt::inject(&mut st, &spawn(Kind::Alpha, [0.0; 3], [1.0, 0.0, 0.0], 1.0)), Ok(12));
    // A new State (a scene load, `wasm_init`) starts the ids again.
    assert_eq!(pt::inject(&mut bare(), &spawn(Kind::Alpha, [0.0; 3], [1.0, 0.0, 0.0], 1.0)), Ok(0));
}

#[test]
fn ballistic_motion_is_exact() {
    let mut st = bare();
    st.range_scale = 0.0; // the medium off (task 3.27): the task 3.5 walk, bit for bit
    let dir = [1.0, 2.0, 0.5];
    let norm = (1.0f64 + 4.0 + 0.25).sqrt();
    let slow = [(Kind::Neutron, THERMAL_KEV), (Kind::Proton, 1e-3), (Kind::Alpha, 1e-2), (Kind::Electron, 1e-6)];
    for (k, &(kind, ke)) in slow.iter().enumerate() {
        pt::inject(&mut st, &spawn(kind, [300.0 + 50.0 * k as f64, 100.0, -50.0], dir, ke)).unwrap();
    }
    let u: Vec<f64> = st.particles.dir[..3].to_vec();
    assert_eq!(u, [1.0 / norm, 2.0 / norm, 0.5 / norm], "the direction is normalised once");
    let p0: Vec<[f64; 3]> = (0..4).map(|i| pos(&st, i)).collect();
    let b = Bounds::of(&st);
    let (dirs, kes) = (st.particles.dir.clone(), st.particles.ke.clone());
    for frame in 1..=40u32 {
        let before: Vec<[f64; 3]> = (0..4).map(|i| pos(&st, i)).collect();
        pt::transport(&mut st);
        assert_eq!(st.particles.n, 4);
        assert_eq!((&st.particles.dir, &st.particles.ke), (&dirs, &kes), "no field, no slowing (OD2)");
        for (i, &(kind, ke)) in slow.iter().enumerate() {
            let reach = pt::frame_reach_pm(kind, ke);
            let now = pos(&st, i);
            let (dx, dy, dz) = mic(now[0] - before[i][0], now[1] - before[i][1], now[2] - before[i][2],
                                   b.ext[0], b.ext[1], b.ext[2]);
            for (a, d) in [dx, dy, dz].into_iter().enumerate() {
                assert!((d - u[a] * reach).abs() < 1e-9, "{kind:?} frame {frame} axis {a}: {d} vs {}", u[a] * reach);
                // The neutron and the proton never reach a face: the closed form holds.
                if i < 2 {
                    let want = p0[i][a] + u[a] * reach * frame as f64;
                    assert!((now[a] - want).abs() < 1e-9, "{kind:?} frame {frame}: {} vs {want}", now[a]);
                }
            }
            assert!((st.particles.len[i] - reach * frame as f64).abs() < 1e-9 * frame as f64);
        }
    }
    // One partial segment a frame for the neutron (3.3 pm), more for the faster ones.
    let segs: u64 = slow.iter().map(|&(k, e)| (pt::frame_reach_pm(k, e) / SEGMENT_PM).ceil() as u64 * 40).sum();
    assert_eq!(st.particles.stats.segments, segs);
}

#[test]
fn particles_wrap_and_escape_at_one_box_diagonal() {
    let mut st = bare();
    st.range_scale = 0.0; // the medium off (task 3.27): nothing slows before the diagonal
    (st.width_pm, st.height_pm, st.depth_pm) = (2000.0, 1200.0, 400.0);
    let b = Bounds::of(&st);
    let reach = pt::frame_reach_pm(Kind::Proton, 1e-3);
    let id = pt::inject(&mut st, &spawn(Kind::Proton, [1990.0, 600.0, 0.0], [1.0, 0.0, 0.0], 1e-3)).unwrap();
    pt::transport(&mut st);
    assert!((pos(&st, 0)[0] - (1990.0 + reach - 2000.0)).abs() < 1e-9, "wrapped through x = 2000");
    assert_eq!(st.particles.stats.wraps, 1);
    let last = (b.max_path / reach).ceil() as u64;
    for frame in 2..last { pt::transport(&mut st); assert_eq!(st.particles.n, 1, "frame {frame}"); }
    let (ke_kj, rest_kj) = (1e-3 * decay::KJ_PER_KEV, Kind::Proton.rest_kj());
    assert_eq!(st.ledger.col(Col::ParticleKe), ke_kj);
    pt::transport(&mut st);
    assert_eq!((st.particles.n, st.particles.stats.escaped, id), (0, 1, 0), "spent at frame {last}");
    assert!((st.particles.len[0] - b.max_path).abs() < 1e-9, "it walked exactly one diagonal");
    assert_eq!((st.ledger.col(Col::ParticleKe), st.ledger.col(Col::RestMass)), (0.0, 0.0));
    assert_eq!(st.ledger.col(Col::Escaped), ke_kj + rest_kj);
    // A fast α wraps through the box and is spent within the frame it is born.
    pt::inject(&mut st, &spawn(Kind::Alpha, [1000.0, 600.0, 0.0], [0.3, 0.9, 0.2], 5000.0)).unwrap();
    let w0 = st.particles.stats.wraps;
    pt::transport(&mut st);
    assert_eq!((st.particles.n, st.particles.stats.escaped), (0, 2));
    assert!(st.particles.stats.wraps > w0);
    assert!((st.particles.len[0] - b.max_path).abs() < 1e-9);
}

#[test]
fn a_photon_leaves_at_the_first_face_and_a_2d_domain_at_its_slab() {
    let mut st = bare();
    (st.width_pm, st.height_pm, st.depth_pm) = (2000.0, 1200.0, 400.0);
    let e = 661.657;
    pt::inject(&mut st, &spawn(Kind::Photon, [1000.0, 600.0, 0.0], [0.0, 1.0, 0.0], e)).unwrap();
    pt::transport(&mut st);
    assert_eq!((st.particles.n, st.particles.stats.wraps, st.particles.stats.segments), (0, 0, 24), "600 pm to y = 1200");
    assert_eq!(st.particles.len[0], 600.0);
    assert_eq!(st.particles.pos[1], 1200.0, "the photon ends on the face it leaves by");
    assert_eq!(st.ledger.col(Col::Escaped), e * decay::KJ_PER_KEV);
    // Depth 0: z has no period, so a neutron leaves the |z| < 400 pm slab.
    st.depth_pm = 0.0;
    let reach = pt::frame_reach_pm(Kind::Neutron, 1e-3);
    pt::inject(&mut st, &spawn(Kind::Neutron, [500.0, 600.0, 0.0], [0.0, 0.0, 1.0], 1e-3)).unwrap();
    let frames = (pt::SLAB_HALF_PM / reach).ceil() as u32;
    for _ in 1..frames { pt::transport(&mut st); }
    assert_eq!(st.particles.n, 1);
    pt::transport(&mut st);
    assert_eq!((st.particles.n, st.particles.len[0]), (0, pt::SLAB_HALF_PM));
}

/// Through the pipeline: particles that pass no atom closer than an
/// interaction impact parameter change no atom, every escape is booked to
/// `escaped`, and the ledger sum stays that of the same run
/// without them to the rounding of the rest-mass column (an α is
/// 3.6·10¹¹ kJ/mol). The α starts at y = 1000 pm: from task 3.5's (700, 450)
/// it passed the H₂ molecule at 24 pm and, since task 3.9, ionises it
/// (`tests/particle_interact.rs`). The medium is off (task 3.27), so every
/// charged particle reaches its diagonal; `tests/stopping.rs` books the
/// slowing. The photon runs along y = 1100 pm, z = 180 pm, outside both
/// the 100 pm Compton and 20 pm photoelectric radii added in Phase C.
#[test]
fn escapes_are_booked_and_the_ledger_sum_stays_closed() {
    let run = |with: bool| {
        let mut st = Box::new(State::new());
        assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
        st.range_scale = 0.0;
        let mut rows = Vec::new();
        for f in 0..30u64 {
            if with && f == 2 {
                for s in [spawn(Kind::Photon, [700.0, 1100.0, 180.0], [1.0, 0.0, 0.0], 661.657),
                          spawn(Kind::Alpha, [700.0, 1000.0, 0.0], [0.2, 0.1, 1.0], 5000.0),
                          spawn(Kind::Electron, [1500.0, 300.0, 50.0], [-1.0, 0.4, 0.0], 100.0),
                          spawn(Kind::Positron, [10.0, 10.0, 10.0], [1.0, 1.0, 1.0], 250.0),
                          spawn(Kind::Proton, [1200.0, 900.0, -100.0], [0.0, -1.0, 0.0], 2000.0),
                          spawn(Kind::Neutron, [400.0, 1000.0, 0.0], [1.0, 0.0, 0.0], THERMAL_KEV)] {
                    pt::inject(&mut st, &s).unwrap();
                }
            }
            step_frame_inner(&mut st);
            rows.push(*ledger::row(&st).unwrap());
        }
        (rows, st)
    };
    let ((plain, a), (rows, b)) = (run(false), run(true));
    assert_eq!(a.atoms, b.atoms, "the particles moved no atom");
    assert_eq!((b.particles.n, b.particles.stats.escaped), (1, 5), "the thermal neutron is still drifting");
    let gone: f64 = [(Kind::Photon, 661.657), (Kind::Alpha, 5000.0), (Kind::Electron, 100.0), (Kind::Positron, 250.0),
                     (Kind::Proton, 2000.0)].iter().map(|&(k, e)| k.rest_kj() + e * decay::KJ_PER_KEV).sum();
    let (esc, ke, rest) = (b.ledger.col(Col::Escaped), b.ledger.col(Col::ParticleKe), b.ledger.col(Col::RestMass));
    assert!((esc - gone).abs() < 1e-3, "escaped {esc} vs {gone}");
    // The column carried 7.7·10⁸ kJ/mol of KE before the escapes: its rounding.
    assert!((ke - THERMAL_KEV * decay::KJ_PER_KEV).abs() < 1e-5, "the live neutron's KE: {ke}");
    assert!((rest - Kind::Neutron.rest_kj()).abs() < 1e-3, "the live neutron's rest energy: {rest}");
    for (f, (p, q)) in plain.iter().zip(&rows).enumerate() {
        assert!((p[LG_SUM] - q[LG_SUM]).abs() < 1e-3, "frame {f}: ledger sum {} vs {}", q[LG_SUM], p[LG_SUM]);
    }
}
