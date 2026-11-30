// QAS physics — UFF cosine angle terms: the seeded `st.angles` and, under
// `val-pi` (task 5.32, G42/G45), terms generated for BO_Graph fragments.
//
// Seeded terms come from the scene loaders (SMILES layout, explicit scenes,
// `wasm_set_angles`) and are fixed for a run. Bonds formed at runtime had no
// angle term (G28, G42: every O₃ of `ozone` is a 60° ring). Under
// `cfg.gen_angles` every `accumulate_forces` call builds, from that call's
// 1-2 bits (`excl12`, BO_σ > BO_ON with the table r0), one term per pair of
// 1-2 neighbours of each C, N and O centre that no seeded term covers. The
// list lives in the preallocated `scratch.gen_angles` (capacity
// `MAX_GEN_ANGLES`); terms beyond it are dropped and counted in
// `st.overflow`, so nothing allocates in the step loop.
//
// Generated term parameters (UFF, Rappé et al. 1992):
// - θ₀: the sp³ value (`cfg.theta0`, else the `layout::uff_angle` default:
//   O 104.5°, other centres 109.5°) blended towards the sp² value (UFF C_2
//   120°, N_2 111.2°, O_2 120°) by u = S((Π − 0.25)/0.25), Π the sum of BO_π
//   over the centre's 1-2 bonds (S the C² smoothstep): a centre with a
//   double-bond's worth of π (O₃ centre: 2 × 0.47) is sp², one with single
//   bonds only (H₂O₂: BO_π 0.08 at 148 pm) is sp³. Interpolated in cos θ₀.
// - kθ: ½ of element-table column 3, as the seeded SMILES terms.
// - The force gate is the seeded one, BO_σ(r_BA)·BO_σ(r_BC), and kθ is also
//   scaled by s(B_BA)·s(B_BC), s = S((B − BO_ON)/BO_ON), so a term fades in
//   from 0 at BO_ON and the energy has no step when a bond enters the graph.
//   As for seeded terms, the force ignores the derivatives of the gate, of s
//   and of θ₀(Π) (`pair::angle_forces`).
use super::types::*;
use super::pair;

/// Capacity of `scratch.gen_angles` (the seeded `MAX_ANGLES`).
pub const MAX_GEN_ANGLES: usize = MAX_ANGLES;
/// Most 1-2 neighbours per centre a generated term considers (as the
/// 1-3 pass and `manybody`); further neighbours are counted in `st.overflow`.
const MAX_NB: usize = 8;
const EL_C: usize = 1;
const EL_N: usize = 2;
const EL_O: usize = 3;
/// Generic `layout::uff_angle` θ₀ (degrees) and the O value.
const THETA_DEFAULT: f64 = 109.5;
const THETA_O: f64 = 104.5;
/// UFF sp² natural angles (degrees): C_2 120, N_2 111.2, O_2 120.
const THETA_SP2: [f64; 3] = [120.0, 111.2, 120.0];
/// Π window of the sp³ → sp² blend: u = S((Π − PI_LO)/PI_W).
const PI_LO: f64 = 0.25;
const PI_W: f64 = 0.25;

/// One generated angle term: centre `c`, arms `j`, `k`, and its parameters.
#[derive(Debug, Clone, Copy)]
pub struct GenAngle {
    pub c: u16,
    pub j: u16,
    pub k: u16,
    pub p: pair::AngleParams,
}

/// `cfg.theta0` entry of element `el` (degrees), if any.
#[inline]
pub fn theta0_of(cfg: &super::config::KernelConfig, el: usize) -> Option<f64> {
    cfg.theta0.iter().find(|&&(e, _)| e == el).map(|&(_, t)| t)
}

/// cos θ₀ of the `layout::uff_angle` 109.5° default, bit for bit as the
/// layout computes it, and that angle's sin²θ₀.
#[inline]
pub fn default_cos() -> f64 { libm::cos(THETA_DEFAULT.to_radians()) }

/// Seeded-term θ₀ override (G45): `Some((cos θ₀, sin²θ₀))` of the centre
/// element's `cfg.theta0` when the term carries the generic 109.5° default
/// (`cos0 == default_cos()`), else None. `dflt` is `default_cos()`.
#[inline]
pub fn seeded_override(cfg: &super::config::KernelConfig, el: usize, cos0: f64, dflt: f64) -> Option<(f64, f64)> {
    if cos0 != dflt { return None; }
    let t = theta0_of(cfg, el)?;
    let c = libm::cos(t.to_radians());
    Some((c, 1.0 - c * c))
}

/// Build `scratch.gen_angles` from the 1-2 bits `excl12` and the CSR
/// adjacency (`scratch.pair_start`/`pair_nbr`) of the current
/// `accumulate_forces` call. Returns the number of terms dropped (buffer
/// capacity or more than `MAX_NB` neighbours), which the caller adds to
/// `st.overflow`. Allocation-free.
pub fn generate(st: &mut State, excl12: &[u64]) -> u64 {
    let mut out = std::mem::take(&mut st.scratch.gen_angles);
    let mut seeded = std::mem::take(&mut st.scratch.ang_seeded);
    out.clear();
    for &k in &st.slots { seeded[k] = false; }
    for a in 0..st.n_angles {
        let c = st.angles[a * ANGLE_STRIDE] as usize;
        if c < MAX_ATOMS { seeded[c] = true; }
    }
    // cos θ₀ of the sp³ and sp² values for C, N, O.
    let mut c3 = [0.0f64; 3];
    let mut c2 = [0.0f64; 3];
    for (x, el) in [EL_C, EL_N, EL_O].into_iter().enumerate() {
        let t3 = theta0_of(st.cfg, el).unwrap_or(if el == EL_O { THETA_O } else { THETA_DEFAULT });
        c3[x] = libm::cos(t3.to_radians());
        c2[x] = libm::cos(THETA_SP2[x].to_radians());
    }
    let mut dropped = 0u64;
    let bit = |a: usize, b: usize| excl12[a * PAIR_WORDS + b / 64] & (1u64 << (b & 63)) != 0;
    for si in 0..st.n_atoms {
        let c = st.slots[si];
        let ec = st.el_idx[c];
        let x = match ec { EL_C => 0, EL_N => 1, EL_O => 2, _ => continue };
        // (slot, table r0, s(B)) of each 1-2 neighbour, and Π = Σ BO_π.
        let mut nb = [(0usize, 0.0f64, 0.0f64); MAX_NB];
        let mut nn = 0usize;
        let mut pi_sum = 0.0;
        let (s0, s1) = (st.scratch.pair_start[c] as usize, st.scratch.pair_start[c + 1] as usize);
        for q in s0..s1 {
            let j = st.scratch.pair_nbr[q] as usize;
            if !bit(c, j) { continue; }
            if nn >= MAX_NB { dropped += 1; continue; }
            let (dx, dy, dz) = mic(st.atoms[j*ATOM_STRIDE  ] - st.atoms[c*ATOM_STRIDE  ],
                                   st.atoms[j*ATOM_STRIDE+1] - st.atoms[c*ATOM_STRIDE+1],
                                   st.atoms[j*ATOM_STRIDE+2] - st.atoms[c*ATOM_STRIDE+2],
                                   st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx*dx + dy*dy + dz*dz).max(1.0).sqrt();
            let (_, r0, _, _, r_pi, p3, p4) = pair_params(st, ec, st.el_idx[j]);
            let s = pair::smoothstep01((bond_order_sigma(r, r0) - BO_ON) / BO_ON).0;
            pi_sum += bond_order_pi(r, r_pi, p3, p4);
            nb[nn] = (j, r0, s);
            nn += 1;
        }
        if nn < 2 { continue; }
        let u = pair::smoothstep01((pi_sum - PI_LO) / PI_W).0;
        let cos0 = (1.0 - u) * c3[x] + u * c2[x];
        let sin2 = 1.0 - cos0 * cos0;
        let kt = st.el_table[ec * EL_STRIDE + 3] * 0.5;
        for a in 0..nn {
            for b in (a + 1)..nn {
                let (ja, r0a, sa) = nb[a];
                let (jb, r0b, sb) = nb[b];
                if sa * sb == 0.0 { continue; }
                if seeded[c] && covered(st, c, ja, jb) { continue; }
                if out.len() >= MAX_GEN_ANGLES { dropped += 1; continue; }
                out.push(GenAngle { c: c as u16, j: ja as u16, k: jb as u16,
                                    p: pair::AngleParams { cos0, sin2, kth: kt * sa * sb, r0_ba: r0a, r0_bc: r0b } });
            }
        }
    }
    st.scratch.gen_angles = out;
    st.scratch.ang_seeded = seeded;
    dropped
}

/// True when a seeded term has centre `c` and arms {a, b}.
fn covered(st: &State, c: usize, a: usize, b: usize) -> bool {
    (0..st.n_angles).any(|t| {
        let s = &st.angles[t * ANGLE_STRIDE..t * ANGLE_STRIDE + 3];
        let (sc, sj, sk) = (s[0] as usize, s[1] as usize, s[2] as usize);
        sc == c && ((sj == a && sk == b) || (sj == b && sk == a))
    })
}

/// Apply one angle term with centre `ci` and arms `ji`, `ki`: forces, and
/// returns (virial, PE), or None when an atom is inactive or the gate is off. The arithmetic is the force loop's seeded-term body.
#[inline]
pub fn apply(st: &mut State, ci: usize, ji: usize, ki: usize, p: &pair::AngleParams, pe_on: bool) -> Option<(f64, f64)> {
    if !st.active[ci] || !st.active[ji] || !st.active[ki] { return None; }
    let (jx, jy, jz) = mic(
        st.atoms[ji*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ],
        st.atoms[ji*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1],
        st.atoms[ji*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2],
        st.width_pm, st.height_pm, st.depth_pm,
    );
    let (kx, ky, kz) = mic(
        st.atoms[ki*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ],
        st.atoms[ki*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1],
        st.atoms[ki*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2],
        st.width_pm, st.height_pm, st.depth_pm,
    );
    // Gate by bond order — angle force vanishes as bonds break (None)
    let Some([fj, fc, fk]) = pair::angle_forces([jx, jy, jz], [0.0; 3], [kx, ky, kz], p)
        else { return None; };
    st.atoms[ji*ATOM_STRIDE+6] += fj[0]; st.atoms[ji*ATOM_STRIDE+7] += fj[1]; st.atoms[ji*ATOM_STRIDE+8] += fj[2];
    st.atoms[ki*ATOM_STRIDE+6] += fk[0]; st.atoms[ki*ATOM_STRIDE+7] += fk[1]; st.atoms[ki*ATOM_STRIDE+8] += fk[2];
    st.atoms[ci*ATOM_STRIDE+6] += fc[0];
    st.atoms[ci*ATOM_STRIDE+7] += fc[1];
    st.atoms[ci*ATOM_STRIDE+8] += fc[2];
    // Σ_k (r_k − r_B)·F_k with B = centre: j and k are already minimum-imaged.
    let w = jx*fj[0] + jy*fj[1] + jz*fj[2] + kx*fk[0] + ky*fk[1] + kz*fk[2];
    let e = if pe_on { pair::angle_energy([jx, jy, jz], [0.0; 3], [kx, ky, kz], p) } else { 0.0 };
    Some((w, e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::config::find_config;
    #[test]
    fn default_cos_is_the_layout_value() {
        let c = libm::cos(109.5_f64.to_radians());
        assert_eq!(default_cos(), c);
        let v = find_config("val-pi").unwrap();
        let b = find_config("baseline-pre-val").unwrap();
        // Only N at the default angle is replaced, and only under `val-pi` (and the folded `baseline`).
        let (c0, s2) = seeded_override(v, EL_N, c, c).unwrap();
        assert!((c0.acos().to_degrees() - 106.7).abs() < 1e-9 && (s2 - (1.0 - c0 * c0)).abs() < 1e-15);
        assert!(seeded_override(v, EL_O, c, c).is_none());
        assert!(seeded_override(v, EL_N, libm::cos(104.5_f64.to_radians()), c).is_none());
        assert!(seeded_override(b, EL_N, c, c).is_none());
    }
}
