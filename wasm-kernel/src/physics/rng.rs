//! rng.rs — counter-based Random_Streams (Req 5.1, 5.5; design D12).
//!
//! Every random number is a pure function of its key
//! (seed, stream, frame, substep, slot, k). No stream holds state, so the
//! streams cannot perturb each other or the legacy thermostat and
//! plasma-break generators, which do not use this module.
//!
//! Only integer operations and `libm` are used, so native and wasm builds
//! return bit-identical values. Nothing here allocates.
//!
//! The subatomic layer (subatomic-expansion Req 6.1, design Component 3)
//! reuses `Decay` and `Particle` and adds `Excite` and `Xray`; its draws are
//! keyed (seed, stream, frame, 0, slot, k) at the frame boundary.
//!
//! The `Particle` stream's keys (task 3.9, `interact`): the slot key is the
//! Radiation_Particle's per-run id, which never repeats. Sub 0, k 0–1: the
//! recombination photon of an electron capture (`interact::K_RECOMB_DIR`;
//! an electron is captured once). Sub 0, k 2–3: the direction of a stopped
//! positron's two annihilation photons (task 3.27,
//! `interact::K_ANNIHILATION_DIR`; a positron annihilates once). Sub 255,
//! k 0–1: an isotropic Photon_Source lamp direction, keyed by the next
//! particle id. Sub 256 + atom slot, k 0–1: a photon's Compton polar and
//! azimuth draws; it scatters at most once per frame. Sub 0, k 4–5
//! the energy and k 6–7 the isotropic direction of a nucleon a beam emits
//! (task 3.32, `beam::K_ENERGY`, `K_DIRECTION`; drawn once, at the frame it
//! is emitted), and k 8–9 the start point across a scene beam with a width
//! (task 15.14, `beam::K_OFFSET`; drawn with them). Sub 1 + the segment index, k 8–9: the multiple-scattering
//! angle at the end of each 25 pm segment of a frame's walk (task 3.27,
//! `stopping::K_SCATTER`; a particle walks once a frame). No two uses share
//! a key.
//!
//! The `Capture` stream's keys (task 3.23, `capture`): the slot key is the
//! captured nucleon's per-run particle id. A neutron's: sub 0, k 1 the γ
//! count, k 2–3 the γ energy split, k 4 + c the capture decision at the c-th
//! atom the particle meets within r_int in this frame's walk (k 0 is
//! unused); sub 1, k 2j and 2j + 1 the direction of the j-th capture γ. A
//! proton's (task 3.24) take the same k on sub 2 (`capture::SUB_PROTON`) and
//! sub 3 (`SUB_PROTON_PHOTON`), so the two kinds share no (sub, k) even if
//! an id were reused. A particle is captured at most once, so no key repeats.

/// Stream ids. The discriminant is part of the key, so an existing id must
/// never be renumbered.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Stream {
    Decay = 1, Transfer = 2, Tunnel = 3, Particle = 4, Ignition = 5,
    /// Thermal (collisional) excitation and spontaneous emission (subatomic Req 14, 15).
    Excite = 6,
    /// Characteristic and bremsstrahlung X-rays (subatomic Req 16).
    Xray = 7,
    /// Neutron and proton capture and the capture γ cascade (subatomic
    /// tasks 3.23 and 3.24, Req 31.4, 31.9, 32.5).
    Capture = 8,
}

/// SplitMix64 finaliser (Stafford variant 13).
#[inline]
fn mix_a(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// Second finaliser (Stafford variant 14), so consecutive rounds differ.
#[inline]
fn mix_b(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0x4be9_8134_a597_6fd3);
    z = (z ^ (z >> 29)).wrapping_mul(0x3bc0_993a_5ad1_9a13);
    z ^ (z >> 32)
}

// Distinct odd multipliers, one per key.
const K_SEED:   u64 = 0x9e37_79b9_7f4a_7c15;
const K_STREAM: u64 = 0xd1b5_4a32_d192_ed03;
const K_FRAME:  u64 = 0xaef1_7502_108e_f2d9;
const K_SUB:    u64 = 0xf135_7aea_2e62_a9c5;
const K_SLOT:   u64 = 0x8cb9_2ba7_2f3d_8dd7;
const K_INDEX:  u64 = 0xdb4f_0b91_75ae_2165;

/// Raw 64-bit draw for the key. Each key is multiplied by its own odd
/// constant and folded in through alternating finalisers; each round is a
/// bijection of the running hash for a fixed key, so changing any one key
/// changes the output.
#[inline]
pub fn draw(seed: u64, s: Stream, frame: u64, sub: u32, slot: u32, k: u32) -> u64 {
    let mut h = mix_a(seed.wrapping_mul(K_SEED) ^ K_STREAM);
    h = mix_b(h ^ (s as u64).wrapping_mul(K_STREAM));
    h = mix_a(h ^ frame.wrapping_mul(K_FRAME));
    h = mix_b(h ^ (sub as u64).wrapping_mul(K_SUB));
    h = mix_a(h ^ (slot as u64).wrapping_mul(K_SLOT));
    mix_b(h ^ (k as u64).wrapping_mul(K_INDEX))
}

/// Uniform in [0, 1): the top 53 bits of `draw` times 2⁻⁵³.
#[inline]
pub fn uniform(seed: u64, s: Stream, frame: u64, sub: u32, slot: u32, k: u32) -> f64 {
    (draw(seed, s, frame, sub, slot, k) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
}

/// Standard normal by Box–Muller from draws k and k+1 (libm `log`, `sqrt`,
/// `cos`). The first uniform is mapped to (0, 1] so the log is finite.
#[inline]
pub fn normal(seed: u64, s: Stream, frame: u64, sub: u32, slot: u32, k: u32) -> f64 {
    let u1 = 1.0 - uniform(seed, s, frame, sub, slot, k);
    let u2 = uniform(seed, s, frame, sub, slot, k.wrapping_add(1));
    libm::sqrt(-2.0 * libm::log(u1)) * libm::cos(2.0 * core::f64::consts::PI * u2)
}

/// Unit vector uniform on the sphere from draws k and k+1:
/// z = 2u₁ − 1, φ = 2πu₂.
#[inline]
pub fn isotropic(seed: u64, s: Stream, frame: u64, sub: u32, slot: u32, k: u32) -> [f64; 3] {
    let z = 2.0 * uniform(seed, s, frame, sub, slot, k) - 1.0;
    let phi = 2.0 * core::f64::consts::PI * uniform(seed, s, frame, sub, slot, k.wrapping_add(1));
    let r = libm::sqrt((1.0 - z * z).max(0.0));
    [r * libm::cos(phi), r * libm::sin(phi), z]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn draw_is_a_pure_function_of_the_key() {
        let a = draw(42, Stream::Decay, 1000, 3, 17, 5);
        // Interleave other draws; the value must not change.
        let _ = draw(42, Stream::Tunnel, 1000, 3, 17, 5);
        let _ = uniform(7, Stream::Decay, 1, 0, 0, 0);
        assert_eq!(draw(42, Stream::Decay, 1000, 3, 17, 5), a);
    }

    #[test]
    fn draw_has_fixed_reference_values() {
        // Pins the bit pattern so native and wasm builds can be compared
        // and any change to the mixing is caught.
        // Values computed independently with Python integer arithmetic.
        assert_eq!(draw(0, Stream::Decay, 0, 0, 0, 0), 0x60e8_594c_883a_b2f4);
        assert_eq!(draw(42, Stream::Tunnel, 1000, 3, 17, 5), 0xaf02_ee3f_1c98_c651);
        assert_eq!(mix_a(0), 0);
        assert_eq!(mix_a(1), 0x5692_161d_100b_05e5);
    }

    #[test]
    fn stream_ids_are_fixed() {
        // The id is part of the key: renumbering one changes every draw.
        let ids = [Stream::Decay, Stream::Transfer, Stream::Tunnel, Stream::Particle,
                   Stream::Ignition, Stream::Excite, Stream::Xray, Stream::Capture].map(|s| s as u32);
        assert_eq!(ids, [1, 2, 3, 4, 5, 6, 7, 8]);
    }

    #[test]
    fn capture_stream_has_fixed_reference_values() {
        // subatomic-expansion task 3.23. Values computed independently with a
        // BigInt reimplementation in Node (`.check/subatomic-3.23/rngRef.mjs`),
        // which first reproduces the Decay, Tunnel, Excite and Xray pins above.
        assert_eq!(draw(0, Stream::Capture, 0, 0, 0, 0), 0x6da6_6c7a_86b0_71b5);
        assert_eq!(draw(42, Stream::Capture, 1000, 0, 17, 5), 0x0588_6488_c916_5dd2);
        assert_eq!(draw(42, Stream::Capture, 1000, 0, 17, 6), 0xc9a0_198d_c13d_fa67);
        assert_eq!(draw(42, Stream::Capture, 1000, 1, 17, 0), 0x24a5_9797_8d8e_f723);
        assert_eq!(uniform(42, Stream::Capture, 1000, 0, 17, 5), 0.021612437624832892);
        // Task 3.24: a proton's decision (sub 2) and photon direction (sub 3)
        // keys, from `.check/subatomic-3.24/rngRef.mjs`, which first
        // reproduces the task 3.23 pins above.
        assert_eq!(draw(42, Stream::Capture, 1000, 2, 17, 5), 0x8796_519f_1192_4f5f);
        assert_eq!(draw(42, Stream::Capture, 1000, 3, 17, 0), 0x1765_5620_78f5_d60e);
        assert_eq!(uniform(42, Stream::Capture, 1000, 2, 17, 5), 0.5296374333716553);
    }

    #[test]
    fn subatomic_streams_have_fixed_reference_values() {
        // subatomic-expansion task 1.2. Frame-boundary keys (substep 0).
        // Values computed independently with Python integer arithmetic,
        // the same script that reproduces the Decay and Tunnel pins above.
        assert_eq!(draw(0, Stream::Excite, 0, 0, 0, 0), 0x2d58_b100_80c2_5796);
        assert_eq!(draw(42, Stream::Excite, 1000, 0, 17, 5), 0xd07a_cec6_5066_f02f);
        assert_eq!(draw(42, Stream::Excite, 1000, 0, 17, 6), 0x0545_2ff4_694c_d7cd);
        assert_eq!(uniform(42, Stream::Excite, 1000, 0, 17, 5), 0.8143738969960415);
        assert_eq!(draw(0, Stream::Xray, 0, 0, 0, 0), 0xfa31_0bd5_67f3_1a2a);
        assert_eq!(draw(42, Stream::Xray, 1000, 0, 17, 5), 0x89a3_59f3_0cab_fa25);
        assert_eq!(draw(42, Stream::Xray, 1000, 0, 17, 6), 0x1fe8_812b_beeb_6cdd);
        assert_eq!(uniform(42, Stream::Xray, 1000, 0, 17, 5), 0.5376487940199438);
    }

    #[test]
    fn scene_load_sets_rng_seed() {
        use crate::physics::types::State;
        use crate::scenes::{find_scene, layout_seed, load_scene_by_id_seeded};
        let mut st = State::new();
        assert_eq!(st.rng_seed, 0);
        assert!(load_scene_by_id_seeded(&mut st, "knallgas", None));
        assert_eq!(Some(st.rng_seed), layout_seed(find_scene("knallgas").unwrap()));
        assert!(load_scene_by_id_seeded(&mut st, "knallgas", Some(7)));
        assert_eq!(st.rng_seed, 7);
        // Explicit geometry has no layout seed: 0, unless overridden.
        assert!(load_scene_by_id_seeded(&mut st, "hf_water", None));
        assert_eq!(st.rng_seed, 0);
        assert!(load_scene_by_id_seeded(&mut st, "hf_water", Some(5)));
        assert_eq!(st.rng_seed, 5);
    }

    #[test]
    fn every_key_changes_the_draw() {
        let b = draw(1, Stream::Decay, 2, 3, 4, 5);
        assert_ne!(draw(2, Stream::Decay,    2, 3, 4, 5), b);
        assert_ne!(draw(1, Stream::Transfer, 2, 3, 4, 5), b);
        assert_ne!(draw(1, Stream::Decay,    3, 3, 4, 5), b);
        assert_ne!(draw(1, Stream::Decay,    2, 4, 4, 5), b);
        assert_ne!(draw(1, Stream::Decay,    2, 3, 5, 5), b);
        assert_ne!(draw(1, Stream::Decay,    2, 3, 4, 6), b);
        // Swapping keys between positions also changes it.
        assert_ne!(draw(1, Stream::Decay, 2, 4, 3, 5), b);
    }

    #[test]
    fn no_collisions_over_a_small_key_grid() {
        let mut v = Vec::new();
        for s in [Stream::Decay, Stream::Transfer, Stream::Tunnel, Stream::Particle,
                  Stream::Ignition, Stream::Excite, Stream::Xray, Stream::Capture] {
            for frame in 0..8u64 { for sub in 0..4 { for slot in 0..8 { for k in 0..4 {
                v.push(draw(0, s, frame, sub, slot, k));
            }}}}
        }
        let n = v.len();
        v.sort_unstable();
        v.dedup();
        assert_eq!(v.len(), n);
    }

    #[test]
    fn uniform_is_in_unit_interval_with_mean_one_half() {
        let n = 100_000u32;
        let mut sum = 0.0;
        for k in 0..n {
            let u = uniform(9, Stream::Particle, 5, 0, 0, k);
            assert!((0.0..1.0).contains(&u));
            sum += u;
        }
        let mean = sum / n as f64;
        assert!((mean - 0.5).abs() < 0.005, "mean {mean}");
    }

    #[test]
    fn normal_has_zero_mean_unit_variance() {
        let n = 100_000u32;
        let (mut s1, mut s2) = (0.0, 0.0);
        for i in 0..n {
            let x = normal(3, Stream::Tunnel, 0, 0, 0, 2 * i);
            assert!(x.is_finite());
            s1 += x; s2 += x * x;
        }
        let mean = s1 / n as f64;
        let var = s2 / n as f64 - mean * mean;
        assert!(mean.abs() < 0.02, "mean {mean}");
        assert!((var - 1.0).abs() < 0.02, "var {var}");
    }

    #[test]
    fn isotropic_is_unit_and_unbiased() {
        let n = 50_000u32;
        let mut m = [0.0; 3];
        for i in 0..n {
            let v = isotropic(11, Stream::Particle, 1, 0, 2, 2 * i);
            let len = libm::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
            assert!((len - 1.0).abs() < 1e-12);
            for d in 0..3 { m[d] += v[d]; }
        }
        for d in 0..3 { assert!((m[d] / n as f64).abs() < 0.02, "axis {d}: {}", m[d] / n as f64); }
    }
}
