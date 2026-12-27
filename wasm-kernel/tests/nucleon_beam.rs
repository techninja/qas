//! Subatomic-expansion task 3.32: nucleon beams (design Components 9 and
//! 18 "Neutron_Source"; Req 33.1–33.3).
//!
//! * A thermal burst's energies follow the bath's Maxwellian flux (mean 2kT;
//!   the 293.6 K reference at 0 K), an Am-Be burst's the illustrative
//!   histogram (mean 4.16 MeV, all in (0, 11] MeV), a mono burst's are
//!   exact; each energy and isotropic direction is the keyed draw (Particle,
//!   frame, sub 0, the nucleon's id, k 4–7), so the same state emits the same
//!   particles; a beam keeps its axis; a box without depth gets the x–y circle.
//! * A refused burst spawns nothing; a full buffer drops the rest and counts
//!   them; the ledger sum is unchanged by a burst.
//! * A scene with `Ignition::Beam` emits at its frames from the load, the
//!   Spark fires one burst more, and a scene without one emits nothing.
//! * On atom_builder at a large Cross_Section_Scale a 20 MeV proton beam on
//!   the Cl⁻ is captured (Z 17 → 18), a 1 MeV beam is not (below the 4.78 MeV
//!   barrier), and a thermal neutron beam makes ³⁶Cl.
//! * The CLI `--beam` and the Commands_File `emitNucleon` run the same, and
//!   its P lines are the library's particle rows bit for bit.
//!
//! Run with `cargo test --release --features cli --test nucleon_beam -- --nocapture`.
use std::process::Command;
use wasm_kernel::physics::beam::{self, Beam, SceneBeam, Spectrum, K_DIRECTION, K_ENERGY};
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::ledger;
use wasm_kernel::physics::particles::{self as pt, Kind, SpawnError, MAX_PARTICLES};
use wasm_kernel::physics::rng::{isotropic, uniform, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, load_scene_def_seeded, Geometry, Ignition, SceneDef, A};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
/// atom_builder's Cl⁻ (slot 6) and Na⁺ (slot 5).
const CL: usize = 6;

fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    st
}

fn burst(kind: Kind, pos: [f64; 3], dir: [f64; 3], spectrum: Spectrum, ke_kev: f64, count: u32) -> Beam {
    Beam { kind, pos, dir, spectrum, ke_kev, count }
}

/// The live records `(id, kind, [dx, dy, dz], ke)` in id order.
fn records(st: &State) -> Vec<(u32, u8, [f64; 3], f64)> {
    let p = &st.particles;
    (0..p.n).map(|i| (p.id[i], p.kind[i], [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]], p.ke[i])).collect()
}

fn mean(v: impl Iterator<Item = f64>) -> (f64, usize) {
    let (s, n) = v.fold((0.0, 0), |(s, n), x| (s + x, n + 1));
    (s / n as f64, n)
}

#[test]
fn thermal_bursts_follow_the_bath_maxwellian_and_the_keyed_draws() {
    let mut st = builder();
    st.frame_count = 17;
    let b = burst(Kind::Neutron, [700.0, 780.0, 0.0], [0.0; 3], Spectrum::Thermal, 0.0, 400);
    assert_eq!(beam::emit(&mut st, &b), Ok(400));
    let kt = R_GAS * 298.0 / decay::KJ_PER_KEV;
    assert!((beam::thermal_kt_kev(&st) - kt).abs() < 1e-18 && (kt * 1e6 - 25.68).abs() < 0.01, "kT {kt} keV");
    let rec = records(&st);
    let (m, n) = mean(rec.iter().map(|r| r.3));
    // Gamma(2, kT): σ of the mean is kT·√(2/n).
    let z = (m - 2.0 * kt) / (kt * (2.0 / n as f64).sqrt());
    println!("thermal: {n} neutrons, mean {:.3} meV against 2kT = {:.3} meV ({z:+.2} SE)", m * 1e6, 2e6 * kt);
    assert!(z.abs() < 4.0);
    let (mut sum, seed) = ([0.0; 3], st.rng_seed);
    for &(id, kind, d, ke) in &rec {
        assert_eq!(kind, Kind::Neutron as u8);
        let u = |k| uniform(seed, Stream::Particle, 17, 0, id, k);
        let want = -kt * (libm::log(1.0 - u(K_ENERGY)) + libm::log(1.0 - u(K_ENERGY + 1)));
        assert_eq!(ke.to_bits(), want.to_bits(), "id {id}: the keyed energy");
        let iso = isotropic(seed, Stream::Particle, 17, 0, id, K_DIRECTION);
        assert!((0..3).all(|a| (d[a] - iso[a]).abs() < 1e-15), "id {id}: the keyed direction {d:?} vs {iso:?}");
        for a in 0..3 { sum[a] += d[a] / n as f64; }
    }
    assert!(sum.iter().all(|s| s.abs() < 0.2), "isotropic: mean direction {sum:?}");
    // The same state emits the same particles; a 0 K bath uses the 293.6 K reference.
    let mut again = builder();
    again.frame_count = 17;
    beam::emit(&mut again, &b).unwrap();
    assert_eq!(records(&again), rec);
    again.bath_temp = 0.0;
    assert!((beam::thermal_kt_kev(&again) * 1e6 - 25.30).abs() < 0.005);
}

#[test]
fn ambe_and_mono_bursts_and_the_beam_axis() {
    let mut st = builder();
    assert_eq!(beam::emit(&mut st, &burst(Kind::Neutron, [1.0, 2.0, 0.0], [0.0, 2.0, 0.0], Spectrum::AmBe, 0.0, 500)), Ok(500));
    let rec = records(&st);
    let (m, n) = mean(rec.iter().map(|r| r.3));
    let var = rec.iter().map(|r| (r.3 - m).powi(2)).sum::<f64>() / n as f64;
    let z = (m - 4160.0) / (var / n as f64).sqrt();
    println!("Am-Be: {n} neutrons, mean {:.3} MeV against 4.16 ({z:+.2} SE), max {:.3} MeV", m / 1e3,
             rec.iter().map(|r| r.3).fold(0.0, f64::max) / 1e3);
    assert!(z.abs() < 4.0);
    assert!(rec.iter().all(|r| r.3 > 0.0 && r.3 <= 11_000.0 && r.2 == [0.0, 1.0, 0.0]), "a beam keeps its axis");
    for &(id, _, _, ke) in &rec {
        let u = |k| uniform(st.rng_seed, Stream::Particle, 0, 0, id, k);
        assert_eq!(ke, beam::ambe_kev(u(K_ENERGY), u(K_ENERGY + 1)));
    }
    let first = st.particles.n;
    assert_eq!(beam::emit(&mut st, &burst(Kind::Proton, [1.0, 2.0, 0.0], [3.0, 4.0, 0.0], Spectrum::Mono, 2e4, 5)), Ok(5));
    assert!(records(&st)[first..].iter().all(|r| r.1 == Kind::Proton as u8 && r.3 == 2e4 && r.2 == [0.6, 0.8, 0.0]));
    // A box with no depth: the isotropic directions lie on the x–y circle.
    let mut flat = builder();
    flat.depth_pm = 0.0;
    beam::emit(&mut flat, &burst(Kind::Neutron, [1.0, 2.0, 0.0], [0.0; 3], Spectrum::Thermal, 0.0, 50)).unwrap();
    assert!(records(&flat).iter().all(|r| r.2[2] == 0.0 && (r.2[0].hypot(r.2[1]) - 1.0).abs() < 1e-12));
}

#[test]
fn refusals_spawn_nothing_and_a_full_buffer_drops_the_rest() {
    let mut st = builder();
    let ok = burst(Kind::Neutron, [700.0, 780.0, 0.0], [0.0; 3], Spectrum::Thermal, 0.0, 3);
    let refused = [
        (Beam { kind: Kind::Alpha, ..ok }, SpawnError::BadKind),
        (Beam { pos: [f64::NAN, 0.0, 0.0], ..ok }, SpawnError::BadPosition),
        (Beam { dir: [f64::INFINITY, 0.0, 0.0], ..ok }, SpawnError::BadDirection),
        (Beam { spectrum: Spectrum::Mono, ke_kev: 0.0, ..ok }, SpawnError::BadEnergy),
        (Beam { spectrum: Spectrum::Mono, ke_kev: f64::INFINITY, ..ok }, SpawnError::BadEnergy),
    ];
    for (b, e) in refused { assert_eq!(beam::emit(&mut st, &b), Err(e), "{b:?}"); }
    assert_eq!(beam::emit_code(&mut st, 4, [0.0; 3], [0.0; 3], 3, 0.0, 2), -(SpawnError::BadEnergy as u8 as f64));
    assert_eq!(beam::emit_code(&mut st, 9, [0.0; 3], [0.0; 3], 1, 0.0, 2), -(SpawnError::BadKind as u8 as f64));
    assert_eq!(beam::emit(&mut st, &Beam { count: 0, ..ok }), Ok(0));
    assert_eq!((st.particles.n, st.particles.next_id), (0, 0));
    set_layer(&mut st, false);
    assert_eq!(beam::emit_code(&mut st, 4, [0.0; 3], [0.0; 3], 1, 0.0, 2), -(SpawnError::LayerOff as u8 as f64));
    set_layer(&mut st, true);
    // The ledger sum is unchanged by a burst (the rest and kinetic energy supplied from outside).
    let s0 = ledger::sum_now(&st);
    assert_eq!(beam::emit(&mut st, &Beam { count: MAX_PARTICLES as u32 - 2, ..ok }), Ok(MAX_PARTICLES as u32 - 2));
    assert!((ledger::sum_now(&st) - s0).abs() < 1e-6 * s0.abs().max(1.0), "{} vs {s0}", ledger::sum_now(&st));
    assert_eq!(beam::emit_code(&mut st, 4, [1.0; 3], [0.0; 3], 1, 0.0, 5), 2.0);
    assert_eq!(beam::emit(&mut st, &ok), Ok(0));
    assert_eq!((st.particles.n, st.particles.stats.dropped), (MAX_PARTICLES, 3 + 3));
    // At most MAX_PARTICLES are tried per burst.
    assert_eq!(beam::emit(&mut st, &Beam { count: u32::MAX, ..ok }), Ok(0));
    assert_eq!(st.particles.stats.dropped, 6 + MAX_PARTICLES as u64);
}

static ONE_CL: &[A] = &[A { x: 1000.0, y: 600.0, z: 0.0, mass: 35.45, charge: 0.0, el: 9 },
                        A { x: 400.0, y: 300.0, z: 0.0, mass: 35.45, charge: 0.0, el: 9 }];
const PULSE: Beam = Beam { kind: Kind::Neutron, pos: [300.0, 600.0, 0.0], dir: [1.0, 0.0, 0.0], spectrum: Spectrum::AmBe,
                           ke_kev: 0.0, count: 2 };
static BEAM_SCENE: SceneDef = SceneDef {
    id: "beam_test", bath_temp: 298.0, gamma: 0.05, morse_scale: 1.0, width_pm: 2000.0, height_pm: 1200.0,
    depth_pm: 400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
    ignition: Ignition::Beam(SceneBeam { beam: PULSE, every: 4, radius_pm: 0.0 }),
    geometry: Geometry::Explicit { atoms: ONE_CL, bonds: &[], angles: &[] },
};

#[test]
fn a_scene_beam_emits_at_its_frames_from_the_load() {
    let mut st = Box::new(State::new());
    load_scene_def_seeded(&mut st, &BEAM_SCENE, None);
    assert_eq!(st.scene_beam, Some(SceneBeam { beam: PULSE, every: 4, radius_pm: 0.0 }));
    let mut spawned = Vec::new();
    for _ in 0..10 {
        step_frame_inner(&mut st);
        spawned.push(st.particles.stats.spawned);
    }
    // Bursts of 2 at the boundaries of frames 0, 4 and 8.
    assert_eq!(spawned, [2, 2, 2, 2, 4, 4, 4, 4, 6, 6]);
    BEAM_SCENE.fire_ignition(&mut st, None);
    assert_eq!(st.particles.stats.spawned, 8, "the Spark fires one burst more");
    // With the layer off nothing is emitted; a scene without a beam has none.
    set_layer(&mut st, false);
    for _ in 0..4 { step_frame_inner(&mut st); }
    assert_eq!(st.particles.stats.spawned, 8);
    let st = builder();
    assert_eq!(st.scene_beam, None);
}

#[test]
fn beams_on_atom_builder_capture_above_the_barrier_only() {
    let run = |b: Beam, frames: usize| {
        let mut st = builder();
        capture::set_scale(&mut st, 1e12);
        beam::emit(&mut st, &b).unwrap();
        for _ in 0..frames { step_frame_inner(&mut st); }
        // The Cl⁻ loads in Natural_Mode (n = N_NATURAL); a capture makes it explicit.
        (st.comp.z[CL], st.comp.n[CL], st.capture.stats)
    };
    let p = burst(Kind::Proton, [760.0, 780.0, 0.0], [1.0, 0.0, 0.0], Spectrum::Mono, 2e4, 1);
    let (z, n, s) = run(p, 2);
    println!("20 MeV p: Z {z} N {n}, captured {}, protons {}, below barrier {}", s.captured, s.protons, s.below_barrier);
    assert_eq!((z, n, s.protons), (18, 18, 1), "³⁵Cl + p → ³⁶Ar above the 4.78 MeV barrier");
    let (z, _, s) = run(Beam { ke_kev: 1e3, ..p }, 2);
    println!("1 MeV p: Z {z}, captured {}, below barrier {}", s.captured, s.below_barrier);
    assert_eq!((z, s.captured), (17, 0));
    assert!(s.below_barrier >= 1, "the 1 MeV proton met the Cl⁻ below its barrier");
    let n = burst(Kind::Neutron, [825.0, 780.0, 0.0], [1.0, 0.0, 0.0], Spectrum::Thermal, 0.0, 1);
    let (z, n, s) = run(n, 120);
    println!("thermal n: Z {z} N {n}, captured {}", s.captured);
    assert_eq!((z, n, s.captured), (17, 19, 1), "³⁵Cl(n,γ)³⁶Cl");
}

/// The stderr of `qas_sim atom_builder 12` with `extra`.
fn cli(extra: &[&str]) -> String {
    let out = Command::new(BIN).args(["atom_builder", "12", "--state-hash", "--no-timing", "--particles"]).args(extra)
        .output().unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8(out.stderr).unwrap()
}

#[test]
fn the_cli_beam_option_and_the_commands_file_agree_with_the_library() {
    let beams = ["2:n:thermal:700,780,0:0,0,0:4", "2:p:2e4:760,780,0:1,0,0:1", "5:neutron:ambe:300,600,0:1,0.5,0:3",
                 "6:alpha:1e3:0,0,0:1,0,0:1"];
    let opts: Vec<&str> = beams.iter().flat_map(|b| ["--beam", *b]).collect();
    let with_beam = cli(&opts);
    let file = std::env::temp_dir().join(format!("qas-beam-{}.json", std::process::id()));
    std::fs::write(&file, r#"[{"atFrame":2,"type":"emitNucleon","kind":"neutron","x":700,"y":780,"z":0,"dx":0,"dy":0,"dz":0,"spectrum":"thermal","count":4},
        {"atFrame":2,"type":"emitNucleon","kind":"p","x":760,"y":780,"z":0,"dx":1,"dy":0,"dz":0,"spectrum":"mono","ke":2e4,"count":1},
        {"atFrame":5,"type":"emitNucleon","kind":"n","x":300,"y":600,"z":0,"dx":1,"dy":0.5,"dz":0,"spectrum":"ambe","count":3},
        {"atFrame":6,"type":"emitNucleon","kind":"alpha","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0,"spectrum":"mono","ke":1e3,"count":1}]"#).unwrap();
    let with_file = cli(&["--commands", file.to_str().unwrap()]);
    std::fs::remove_file(&file).ok();
    assert_eq!(with_beam, with_file);
    assert!(with_beam.contains("[beam] frame 6 alpha: badKind"));
    assert_ne!(cli(&[]).lines().last(), with_beam.lines().last(), "the beams change the state hash");
    // The P lines are the library's rows, bit for bit.
    let mut st = builder();
    let mut lib = Vec::new();
    for k in 0..12u64 {
        if k == 2 {
            beam::emit(&mut st, &burst(Kind::Neutron, [700.0, 780.0, 0.0], [0.0; 3], Spectrum::Thermal, 0.0, 4)).unwrap();
            beam::emit(&mut st, &burst(Kind::Proton, [760.0, 780.0, 0.0], [1.0, 0.0, 0.0], Spectrum::Mono, 2e4, 1)).unwrap();
        }
        if k == 5 { beam::emit(&mut st, &burst(Kind::Neutron, [300.0, 600.0, 0.0], [1.0, 0.5, 0.0], Spectrum::AmBe, 0.0, 3)).unwrap(); }
        step_frame_inner(&mut st);
        for r in pt::snapshot_rows(&st).chunks_exact(pt::PARTICLE_STRIDE) { lib.push((st.frame_count, r.to_vec())); }
    }
    let lines: Vec<(u64, Vec<f64>)> = with_beam.lines().filter(|l| l.starts_with("P\t")).map(|l| {
        let c: Vec<&str> = l.split('\t').collect();
        let kind = Kind::parse(c[3]).unwrap() as u8 as f64;
        let nums: Vec<f64> = c[4..].iter().map(|x| x.parse().unwrap()).collect();
        (c[1].parse().unwrap(), [vec![c[2].parse().unwrap(), kind], nums].concat())
    }).collect();
    assert!(lines.len() > 20, "{} P lines", lines.len());
    let bits = |v: &[(u64, Vec<f64>)]| v.iter().map(|(f, r)| (*f, r.iter().map(|x| x.to_bits()).collect::<Vec<_>>())).collect::<Vec<_>>();
    assert_eq!(bits(&lines), bits(&lib));
}
