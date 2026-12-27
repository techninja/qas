//! The Photolysis_Record (subatomic-expansion task 15.8; design Component
//! 29, D28, OD33; Req 56.1, 56.2, 56.6): the kernel and CLI halves of
//! Properties 44 and 7 (the four JS legs are in
//! `scripts/parity/photolysisCase.test.js`).
//!
//! * `the_record_lists_exactly_the_kicked_pairs_in_kick_order` (Property
//!   44): on every photon-kick scene (a photolysis in ozone, knallgas_3d_ign
//!   and h2_cl2; a photon-mode Spark in knallgas, knallgas_3d and h2_f2) the
//!   ignition fired at its catalog frame, with the layer off, records one row
//!   per kicked pair. Re-kicking a twin state with the recorded pairs, in
//!   record order and with the recorded energy, gives the fired state's
//!   velocities bit for bit; the atoms whose velocity changed are the
//!   recorded ones; the source, energy and firing frame are the scene's, and
//!   the positions and the reported bonds are untouched (Property 43's
//!   kernel half: the record is a side buffer).
//! * `a_kick_between_frames_is_the_next_frames_record`: the births' seal
//!   rule (task 13.1) with the layer off: the ignition at frame 10, and a
//!   Spark between frames 3 and 4, each on the next frame's record and gone
//!   from the one after; two kicks between the same frames share one record;
//!   a layer switch-off between a kick and the step keeps it; with the layer
//!   on the record is the same.
//! * `the_cli_prints_the_record_twice_alike` (Property 7's extension): two
//!   `qas_sim --photolysis` runs of ozone (`--spark-at 10`) and of
//!   knallgas_3d (a Commands_File `spark` at frame 3) are byte-identical,
//!   and their PH lines are the in-process run's record.
//!
//! Run: `cargo test --release --features cli --test photolysis_record`
#![cfg(feature = "cli")]

use std::process::Command;
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::tracks::{photolysis, photolysis_source_name, PHOTOLYSIS_STRIDE, PH_PHOTOLYSIS, PH_PHOTON};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, SceneDef};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
const S: usize = ATOM_STRIDE;

fn loaded(id: &str) -> (Box<State>, &'static SceneDef) {
    let def = find_scene(id).expect("catalog scene");
    let mut st = Box::new(State::new());
    load_scene_def(&mut st, def);
    (st, def)
}

/// `bonds::kick_pair`'s kick of (i, j) with `e_kj` along the minimum-image
/// axis, as `inject_photon` and `inject_photolysis` call it.
fn rekick(st: &mut State, i: usize, j: usize, e_kj: f64) {
    let d = |k: usize| st.atoms[j * S + k] - st.atoms[i * S + k];
    let (dx, dy, dz) = mic(d(0), d(1), d(2), st.width_pm, st.height_pm, st.depth_pm);
    let r = (dx * dx + dy * dy + dz * dz).sqrt().max(1.0);
    let (mi, mj) = (st.atoms[i * S + 9].max(1.0), st.atoms[j * S + 9].max(1.0));
    let v_rel = (2.0 * e_kj / (mi * mj / (mi + mj))).sqrt();
    let (vi, vj) = (v_rel * mj / (mi + mj), v_rel * mi / (mi + mj));
    for (k, n) in [dx / r, dy / r, dz / r].into_iter().enumerate() {
        st.atoms[i * S + 3 + k] -= n * vi;
        st.atoms[j * S + 3 + k] += n * vj;
    }
}

fn bits(st: &State, off: usize) -> Vec<u64> {
    st.slots.iter().flat_map(|&i| (0..3).map(move |k| st.atoms[i * S + off + k].to_bits())).collect()
}

/// Property 44: the record lists exactly the kicked pairs, in kick order.
#[test]
fn the_record_lists_exactly_the_kicked_pairs_in_kick_order() {
    let scenes = [("ozone", PH_PHOTOLYSIS, Some(8)), ("knallgas_3d_ign", PH_PHOTOLYSIS, Some(4)),
                  ("h2_cl2", PH_PHOTOLYSIS, Some(8)), ("knallgas", PH_PHOTON, None), ("knallgas_3d", PH_PHOTON, None),
                  ("h2_f2", PH_PHOTON, None)];
    for (id, source, count) in scenes {
        let ((mut a, def), (mut b, _)) = (loaded(id), loaded(id));
        let (at, _, el_a, el_b, e_kj) = def.ignition_spec();
        assert!(!a.subatomic, "{id} loads with the layer off");
        for _ in 0..at { step_frame_inner(&mut a); step_frame_inner(&mut b); }
        assert!(photolysis(&a).is_empty(), "{id}: no kick before the ignition");
        let (pos, vel, bonds) = (bits(&a, 0), bits(&a, 3), a.n_bonds);
        def.fire_ignition(&mut a, None);
        let rows: Vec<&[f64]> = photolysis(&a).chunks_exact(PHOTOLYSIS_STRIDE).collect();
        assert!(!rows.is_empty() && count.map_or(true, |n| rows.len() == n), "{id}: {} hits", rows.len());
        for r in &rows {
            assert_eq!((r[2], r[3], r[4]), (e_kj, source as f64, at as f64), "{id}: energy, source, frame");
            let (ei, ej) = (b.el_idx[r[0] as usize], b.el_idx[r[1] as usize]);
            assert!((ei, ej) == (el_a, el_b) || (ei, ej) == (el_b, el_a), "{id}: an {el_a}–{el_b} pair, {r:?}");
            rekick(&mut b, r[0] as usize, r[1] as usize, r[2]);
        }
        assert_eq!(bits(&a, 3), bits(&b, 3), "{id}: the recorded kicks reproduce the velocities");
        assert_eq!((bits(&a, 0), a.n_bonds), (pos, bonds), "{id}: positions and bonds untouched");
        let after = bits(&a, 3);
        let mut moved: Vec<usize> = a.slots.iter().enumerate()
            .filter(|&(k, _)| (0..3).any(|d| vel[3 * k + d] != after[3 * k + d])).map(|(_, &i)| i).collect();
        let mut hit: Vec<usize> = rows.iter().flat_map(|r| [r[0] as usize, r[1] as usize]).collect();
        (moved.sort_unstable(), hit.sort_unstable(), hit.dedup());
        assert_eq!(moved, hit, "{id}: the atoms kicked are the recorded ones");
        assert_eq!(a.tracks.photolysis_stats.hits, rows.len() as u64, "{id}");
    }
}

/// The record read after each of `frames` steps of `st`, firing `fire` before step `k` when it says so.
fn records(st: &mut State, frames: u64, mut fire: impl FnMut(u64, &mut State)) -> Vec<Vec<u64>> {
    (0..frames).map(|k| {
        fire(k, st);
        step_frame_inner(st);
        photolysis(st).iter().map(|x| x.to_bits()).collect()
    }).collect()
}

/// The seal rule of the births, with the layer off and on.
#[test]
fn a_kick_between_frames_is_the_next_frames_record() {
    // The ignition at frame 10 (`--spark-at 10`, the worker's `sparkAt`): frame 11's record only.
    let (mut st, def) = loaded("ozone");
    let rec = records(&mut st, 13, |k, st| if k == 10 { def.fire_ignition(st, None) });
    let full: Vec<usize> = (0..13).filter(|&k| !rec[k].is_empty()).collect();
    assert_eq!((full, rec[10].len()), (vec![10], 8 * PHOTOLYSIS_STRIDE), "the firing frame's step reads it");
    // The same with the layer on, and with a switch-off between the kick and the step.
    for on in [true, false] {
        let (mut s2, _) = loaded("ozone");
        set_layer(&mut s2, true);
        let r2 = records(&mut s2, 12, |k, st| if k == 10 { def.fire_ignition(st, None); if !on { set_layer(st, false); } });
        assert_eq!(r2[10], rec[10], "layer on: {on}");
    }
    // A Spark between frames 3 and 4 of knallgas_3d, two more before frame 6: frames 4 and 6.
    let (mut st, def) = loaded("knallgas_3d");
    let rec = records(&mut st, 8, |k, st| for _ in 0..[0, 0, 0, 1, 0, 2, 0, 0][k as usize] { def.fire_ignition(st, None) });
    let full: Vec<usize> = (0..8).filter(|&k| !rec[k].is_empty()).collect();
    assert_eq!(full, vec![3, 5], "each kick on the next frame's record only");
    // Two Sparks between the same frames share a record: the second kicks the same pairs.
    let (first, second) = rec[5].split_at(rec[5].len() / 2);
    assert!(rec[5].len() % (2 * PHOTOLYSIS_STRIDE) == 0 && first == second, "two Sparks, one record");
    let fired: Vec<u64> = rec[5].chunks_exact(PHOTOLYSIS_STRIDE).map(|h| f64::from_bits(h[4]) as u64).collect();
    assert!(fired.iter().all(|&f| f == 5) && f64::from_bits(rec[3][3]) == PH_PHOTON as f64, "{fired:?}");
}

/// The PH lines of `qas_sim` stderr.
fn ph_lines(err: &str) -> Vec<String> {
    err.lines().filter(|l| l.starts_with("PH\t")).map(String::from).collect()
}

/// Property 7's extension: two CLI runs alike, and their PH lines the in-process record.
#[test]
fn the_cli_prints_the_record_twice_alike() {
    let file = std::env::temp_dir().join(format!("qas-ph-{}.json", std::process::id()));
    std::fs::write(&file, r#"[{"atFrame":3,"type":"spark"}]"#).expect("write the Commands_File");
    let cases: [(&str, &[&str], u64, u64); 2] = [("ozone", &["--spark-at", "10"], 12, 10),
                                                  ("knallgas_3d", &["--commands", file.to_str().unwrap()], 5, 3)];
    for (id, extra, frames, at) in cases {
        let run = || Command::new(BIN).args([id, &frames.to_string(), "--photolysis", "--state-hash", "--no-timing"])
            .args(extra).output().expect("run qas_sim");
        let (x, y) = (run(), run());
        assert!(x.status.success(), "{id}: {}", String::from_utf8_lossy(&x.stderr));
        assert_eq!((&x.stdout, &x.stderr), (&y.stdout, &y.stderr), "{id}: two runs alike");
        let (mut st, def) = loaded(id);
        for _ in 0..at { step_frame_inner(&mut st); }
        def.fire_ignition(&mut st, None);
        step_frame_inner(&mut st);
        let want: Vec<String> = photolysis(&st).chunks_exact(PHOTOLYSIS_STRIDE).map(|h| format!("PH\t{}\t{}\t{}\t{:e}\t{}\t{}",
            st.frame_count, h[0] as u64, h[1] as u64, h[2], photolysis_source_name(h[3] as u8), h[4] as u64)).collect();
        assert!(!want.is_empty());
        assert_eq!(ph_lines(&String::from_utf8_lossy(&x.stderr)), want, "{id}: the PH lines are the record");
    }
    let _ = std::fs::remove_file(&file);
}
