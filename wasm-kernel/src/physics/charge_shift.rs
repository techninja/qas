// Coulomb of a composition charge change across an excluded pair
// (subatomic-expansion task 3.2; checkpoint 37 finding; Req 3.2, 3.3, 8.3).
//
// The finding. Under `baseline` (no Charge_Model: fixed charges in
// `atoms[b+10]`, the DSF Electrostatics_Solver, the strict 1-2/1-3
// exclusion) a −e or +e on the Na⁺ or Cl⁻ of atom_builder left the motion
// unchanged. `derive` does move the op's charge into `atoms[b+10]` (and
// `formal`, which the Charge_Models read), but the two ions are bonded, so
// their pair is a 1-2 pair whose Coulomb term the force loop excludes (the
// Morse bond stands for it), and the other atoms are neutral: no Coulomb pair
// could feel the change. Only the PE readout moved, through the DSF self term
// −K(erfc(αR_c)/(2R_c) + α/√π)·Σqᵢ², an energy with no force (196.36 kJ/mol
// per unit of Σq²; Na⁺ → Na²⁺ raises Σq² by 3: −589.1 kJ/mol). Under the
// Charge_Model presets every pair counts (D8) and `formal` carries the op,
// so the ions already acted as ions there.
//
// The rule. A bonded term was built for the charges its atoms carried when
// their element was set. `Composition::shift` holds what composition changes
// added since (`derive`; an element change resets it). Under a fixed-charge
// preset an excluded pair (i, j) with a shift on either atom also counts the
// Coulomb energy of the difference
//
//   Δ = qᵢqⱼ − (qᵢ − δᵢ)(qⱼ − δⱼ),
//
// with the preset's kernel: the softened Legacy term, the DSF or bare
// kernel, or, under Ewald, the full K·Δ/r (the real-space erfc part plus the
// erf part the exclusion correction removed). So Na⁺ − e (δ = +1 on Na)
// adds one unit charge pair of attraction to the Na–Cl bond, and Na⁺ + e
// removes the ionic attraction the bond carried. A Charge_Model preset needs
// nothing here, and `leps-smooth`, whose smooth exclusion weight lives in its
// own pass, is left as it was (a limitation, noted in the design).
//
// Layer off. Nothing but an op or a decay sets a shift, so `n_shifted` stays
// 0 and `forces::accumulate_forces` never calls this: every existing run is
// unchanged. Allocates nothing.
use super::elec::Kernel;
use super::pair;
use super::scratch::PairGeom;
use super::types::*;

/// The Coulomb force and energy of the charge shifts on the excluded pairs
/// of `pairs` (exclusion bits `excl`, `MAX_ATOMS / 64` words per slot), added
/// to the atoms' forces. Returns (virial, PE) for `accumulate_forces`.
pub fn excluded_pairs(st: &mut State, pairs: &[(u16, u16)], geom: &[PairGeom], excl: &[u64],
                      elec_k: Option<Kernel>, ewald: bool) -> (f64, f64) {
    const WORDS: usize = MAX_ATOMS / 64;
    let (mut w_vir, mut pe) = (0.0, 0.0);
    for (p, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (si, sj) = (st.comp.shift[i] as f64, st.comp.shift[j] as f64);
        if si == 0.0 && sj == 0.0 { continue; }
        if excl[i * WORDS + j / 64] & (1u64 << (j & 63)) == 0 { continue; }
        let (qi, qj) = (st.atoms[i * ATOM_STRIDE + 10], st.atoms[j * ATOM_STRIDE + 10]);
        let dq = qi * qj - (qi - si) * (qj - sj);
        if dq == 0.0 { continue; }
        let PairGeom { dx, dy, dz, r2, r, .. } = geom[p];
        let (f_c, e) = match elec_k {
            None => (-pair::coulomb_force(r2, dq, 1.0), pair::coulomb_energy(r2, dq, 1.0)),
            Some(k) => {
                let g = super::qeq::pair_gamma(st, st.el_idx[i], st.el_idx[j]);
                let (mut fo, mut e) = k.pair(r, r2, dq, 1.0, g);
                if ewald {
                    let (fx, ex) = k.ewald_excluded(r, r2, dq, 1.0);
                    fo -= fx;
                    e -= ex;
                }
                (-(fo * r), e)
            }
        };
        let f_c = f_c.clamp(-F_MAX, F_MAX);
        let (nx, ny, nz) = (dx / r, dy / r, dz / r);
        st.atoms[i * ATOM_STRIDE + 6] += nx * f_c; st.atoms[i * ATOM_STRIDE + 7] += ny * f_c; st.atoms[i * ATOM_STRIDE + 8] += nz * f_c;
        st.atoms[j * ATOM_STRIDE + 6] -= nx * f_c; st.atoms[j * ATOM_STRIDE + 7] -= ny * f_c; st.atoms[j * ATOM_STRIDE + 8] -= nz * f_c;
        w_vir -= r * f_c;
        pe += e;
    }
    (w_vir, pe)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn under_ewald_the_shift_gets_the_whole_coulomb_term() {
        // The real-space erfc kernel minus the excluded-pair erf correction is
        // the bare K·Δ/r, energy and force.
        let k = Kernel::erfc_real(0.0035);
        for &(r, dq) in &[(96.0, 0.33), (236.08, -1.0), (400.0, 2.0)] {
            let (fo, e) = k.pair(r, r * r, dq, 1.0, 0.0);
            let (fx, ex) = k.ewald_excluded(r, r * r, dq, 1.0);
            let (want_e, want_f) = (K_COUL * dq / r, K_COUL * dq / (r * r));
            assert!(((e - ex) - want_e).abs() < 1e-9 * want_e.abs(), "r {r}: {} vs {want_e}", e - ex);
            assert!((((fo - fx) * r) - want_f).abs() < 1e-9 * want_f.abs(), "r {r}");
        }
    }
}
