//! X-ray-tube scene integration (subatomic task 7.6; Req 16.4, 16.5,
//! 18.2, 20.1, 20.3): the opted-in scene fires 100 keV electrons at a
//! copper target and emits both the bremsstrahlung continuum and sourced
//! characteristic lines as photon births.
use wasm_kernel::physics::beam::{self, SceneBeam, Spectrum};
use wasm_kernel::physics::particles::Kind;
use wasm_kernel::physics::tracks::{self, BIRTH_STRIDE};
use wasm_kernel::physics::xray;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded, scene_meta_json, XRAY_TUBE_BEAM};

const ID: &str = "xray_tube";

fn load(seed: u64) -> Box<State> {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, ID, Some(seed)));
    st
}

#[test]
fn the_scene_is_an_opted_in_copper_target_with_an_electron_beam() {
    let st = load(716);
    assert!(find_scene(ID).unwrap().subatomic && st.subatomic);
    assert_eq!(st.n_atoms, 25);
    assert!(st.slots.iter().all(|&slot| st.comp.z[slot] == 29));
    let SceneBeam {
        beam: b,
        every,
        radius_pm,
    } = XRAY_TUBE_BEAM;
    assert_eq!(
        (b.kind, b.spectrum, b.ke_kev, b.count),
        (Kind::Electron, Spectrum::Mono, 100.0, 1)
    );
    assert_eq!(st.range_scale, 5e8);
    assert_eq!(
        (every, radius_pm, st.scene_beam),
        (1, 60.0, Some(XRAY_TUBE_BEAM))
    );
    let meta = scene_meta_json(ID);
    assert!(meta.contains(r#""n_atoms":25,"#), "{meta}");
    assert!(
        meta.contains(r#""type":"beam""#) && meta.contains(r#""mode":"mono""#),
        "{meta}"
    );
    assert!(
        meta.contains(r#""el_a":1"#) && meta.contains(r#""energy_kj":100"#),
        "{meta}"
    );
}

#[test]
fn the_tube_emits_copper_lines_and_a_bremsstrahlung_continuum() {
    let mut st = load(716);
    let lines = xray::line_energies_kev(29).unwrap();
    let mut photons = Vec::new();
    for _ in 0..360 {
        step_frame_inner(&mut st);
        for row in tracks::births(&st).chunks_exact(BIRTH_STRIDE) {
            if row[1] as u8 == Kind::Photon as u8 {
                photons.push(row[2]);
            }
        }
    }
    assert!(st.xray.stats.characteristic >= 2, "{:?}", st.xray.stats);
    assert!(st.xray.stats.bremsstrahlung >= 5, "{:?}", st.xray.stats);
    for line in lines {
        assert!(
            photons.iter().any(|e| e.to_bits() == line.to_bits()),
            "missing Cu line {line} keV"
        );
    }
    assert!(
        photons
            .iter()
            .any(|e| lines.iter().all(|line| e.to_bits() != line.to_bits()) && *e < 100.0),
        "missing the continuum"
    );
    assert!(photons.iter().all(|e| *e > 0.0 && *e <= 100.0));

    let before = st.xray.stats.characteristic + st.xray.stats.bremsstrahlung;
    assert!(beam::set_scene_beam(&mut st, false));
    for _ in 0..12 {
        step_frame_inner(&mut st);
    }
    assert_eq!(
        st.xray.stats.characteristic + st.xray.stats.bremsstrahlung,
        before,
        "stopping the scene beam stops new X-rays after in-flight particles clear"
    );
}
