//! Subatomic-expansion task 15.5: the Scene_Beam_Switch (design Component
//! 28, D30, OD30; Req 52.1–52.3, 52.7).
//!
//! * Every load turns the scene beam on; the switch off stops its bursts
//!   from the next boundary, on restarts them at the next `every`-th frame,
//!   and the Spark still fires its one burst while the beam is off.
//! * A beam switched off is the same scene with no beam from that boundary
//!   on: neutron_activation's atoms, compositions, particles and decays
//!   match bit for bit, so nothing else is changed; left on, they differ.
//! * The CLI takes the switch from a Commands_File `sceneBeam` entry and from
//!   `--scene-beam`, alike, prints a `[beam] frame=… on=…` line per switch,
//!   and a switch that changes nothing leaves the run's other output as is.
//!
//! Run with `cargo test --release --features cli --test scene_beam -- --nocapture`.
use std::process::Command;
use wasm_kernel::physics::beam::{self, Beam, SceneBeam, Spectrum};
use wasm_kernel::physics::particles::{self as pt, Kind};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, load_scene_def_seeded, Geometry, Ignition, SceneDef, A};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
static ONE_CL: &[A] = &[A { x: 1000.0, y: 600.0, z: 0.0, mass: 35.45, charge: 0.0, el: 9 }];
const PULSE: Beam = Beam { kind: Kind::Neutron, pos: [300.0, 600.0, 0.0], dir: [1.0, 0.0, 0.0], spectrum: Spectrum::AmBe,
                           ke_kev: 0.0, count: 2 };
static BEAM_SCENE: SceneDef = SceneDef {
    id: "beam_switch_test", bath_temp: 298.0, gamma: 0.05, morse_scale: 1.0, width_pm: 2000.0, height_pm: 1200.0,
    depth_pm: 400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
    ignition: Ignition::Beam(SceneBeam { beam: PULSE, every: 4, radius_pm: 0.0 }),
    geometry: Geometry::Explicit { atoms: ONE_CL, bonds: &[], angles: &[] },
};

#[test]
fn the_switch_stops_and_restarts_the_scene_beam() {
    let mut st = Box::new(State::new());
    load_scene_def_seeded(&mut st, &BEAM_SCENE, None);
    assert!(st.scene_beam_on, "on at the load");
    let mut spawned = Vec::new();
    for k in 0..14u64 {
        if k == 1 { assert!(beam::set_scene_beam(&mut st, false), "the scene has a beam"); }
        if k == 6 { BEAM_SCENE.fire_ignition(&mut st, None); }
        if k == 9 { beam::set_scene_beam(&mut st, true); }
        step_frame_inner(&mut st);
        spawned.push(st.particles.stats.spawned);
    }
    // Bursts of 2 at frame 0, the Spark's after 6 frames, then frame 12; none at 4 and 8.
    assert_eq!(spawned, [2, 2, 2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 6, 6]);
    beam::set_scene_beam(&mut st, false);
    load_scene_def_seeded(&mut st, &BEAM_SCENE, None);
    assert!(st.scene_beam_on, "a reload turns it on again");
    let mut cl = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut cl, "atom_builder", None));
    assert!(!beam::set_scene_beam(&mut cl, false), "atom_builder has no beam");
}

/// neutron_activation after `frames` frames, the beam switched off (`Some(true)`),
/// removed (`Some(false)`) or left on (`None`) after the first frame, and the
/// frames at whose end a neutron was born.
fn activation(frames: usize, stop: Option<bool>) -> (Box<State>, Vec<u64>) {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, "neutron_activation", None));
    let mut born = Vec::new();
    for k in 0..frames {
        if k == 1 {
            match stop {
                Some(true) => { beam::set_scene_beam(&mut st, false); }
                Some(false) => st.scene_beam = None,
                None => {}
            }
        }
        step_frame_inner(&mut st);
        let n = tracks::births(&st).chunks_exact(tracks::BIRTH_STRIDE).filter(|b| b[1] == Kind::Neutron as u8 as f64).count();
        born.extend(std::iter::repeat_n(st.frame_count, n));
    }
    (st, born)
}

#[test]
fn a_stopped_beam_is_the_scene_without_one() {
    let bits = |v: &[f64]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
    let view = |st: &State| (bits(&st.atoms), bits(&pt::snapshot_rows(st)), st.comp.z.clone(), st.comp.n.clone(),
                              st.comp.ne.clone(), st.particles.stats.spawned, st.particles.next_id, st.decay_stats.steps,
                              st.capture.stats.captured, st.n_atoms);
    let ((off, off_n), (none, none_n), (on, on_n)) =
        (activation(400, Some(true)), activation(400, Some(false)), activation(400, None));
    println!("neutrons born: off {off_n:?}, on {on_n:?}; spawned: off {} on {}; captured: off {} on {}",
             off.particles.stats.spawned, on.particles.stats.spawned, off.capture.stats.captured, on.capture.stats.captured);
    assert!(view(&off) == view(&none) && off_n == none_n, "a stopped beam changes nothing else");
    assert_eq!(off_n, [1], "only the frame-0 neutron");
    assert_eq!(on_n, (0..9).map(|k| 45 * k + 1).collect::<Vec<u64>>(), "frames 0, 45, …, 360");
    assert!(view(&off) != view(&on));
}

/// The stderr of `qas_sim neutron_activation 100` with `extra`.
fn cli(extra: &[&str]) -> String {
    let out = Command::new(BIN).args(["neutron_activation", "100", "--state-hash", "--no-timing", "--particles", "--births"])
        .args(extra).output().unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8(out.stderr).unwrap()
}

#[test]
fn the_cli_takes_the_switch_from_a_file_and_the_option() {
    let with_opts = cli(&["--scene-beam", "1:off", "--scene-beam", "60:on"]);
    let file = std::env::temp_dir().join(format!("qas-scene-beam-{}.json", std::process::id()));
    let write = |json: &str| { std::fs::write(&file, json).unwrap(); file.to_str().unwrap().to_string() };
    let path = write(r#"[{"atFrame":60,"type":"sceneBeam","on":true},{"atFrame":1,"type":"sceneBeam","on":false}]"#);
    let with_file = cli(&["--commands", &path]);
    assert_eq!(with_opts, with_file);
    let lines: Vec<&str> = with_opts.lines().filter(|l| l.starts_with("[beam]")).collect();
    assert_eq!(lines, ["[beam] frame=1 on=false", "[beam] frame=60 on=true"]);
    let plain = cli(&[]);
    // The neutrons born: frames 0, 45 and 90 without the switch, 0 and 90 with it.
    let neutrons = |e: &str| e.lines().filter(|l| l.starts_with("PB\t") && l.split('\t').nth(3) == Some("neutron"))
        .map(|l| l.split('\t').nth(1).unwrap().to_string()).collect::<Vec<_>>();
    assert_eq!((neutrons(&plain), neutrons(&with_opts)), (vec!["1".into(), "46".into(), "91".into()], vec!["1".into(), "91".into()]));
    // (The state hash covers the atoms only, so it moves only once a missing neutron would have been captured.)
    // A switch that changes nothing (on while on) leaves every other line as is.
    let noop = cli(&["--commands", &write(r#"[{"atFrame":0,"type":"sceneBeam","on":true}]"#)]);
    std::fs::remove_file(&file).ok();
    let rest: String = noop.lines().filter(|l| *l != "[beam] frame=0 on=true").map(|l| format!("{l}\n")).collect();
    assert_eq!(rest, plain);
}
