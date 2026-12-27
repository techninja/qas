//! Sodium flame scene (subatomic-expansion task 5.10; Req 15.2, 15.3).
use wasm_kernel::physics::{excitation, particles::Kind, step_frame_inner, tracks, State};
use wasm_kernel::scenes::load_scene_by_id;

#[test]
fn flame_sodium_is_hot_neutral_sodium_and_emits_only_the_d_doublet() {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, "flame_sodium"));
    assert!(st.subatomic);
    assert_eq!((st.n_atoms, st.bath_temp), (64, 3000.0));
    for &slot in &st.slots {
        assert_eq!(
            (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]),
            (11, 12, 11)
        );
    }

    let mut wavelengths = Vec::new();
    for _ in 0..1200 {
        step_frame_inner(&mut st);
        for row in tracks::births(&st).chunks(tracks::BIRTH_STRIDE) {
            if row[1] as u8 == Kind::Photon as u8 {
                wavelengths.push(excitation::HC_EV_NM / (row[2] * 1e3));
            }
        }
    }
    assert!(
        wavelengths.len() > 40,
        "only {} sodium photons",
        wavelengths.len()
    );
    for nm in wavelengths {
        assert!(
            (nm - 588.9950).abs() < 1e-6 || (nm - 589.5924).abs() < 1e-6,
            "{nm}"
        );
    }
}
