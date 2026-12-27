// QAS physics — thermodynamic Observables (design "physics/observables.rs", Req 11).
//
// Units: m in amu and v in pm/fs give KE in kJ/mol directly; the virial is in
// kJ/mol; volume in pm³. Nothing here allocates.
use super::types::*;
use super::integrator::total_ke;

/// 1 kJ/mol/pm³ in bar: 1e3 J / 6.02214076e23 / 1e-36 m³ / 1e5 Pa.
pub const BAR_PER_KJ_MOL_PM3: f64 = 1.66054e10;

/// Instantaneous temperature (K) from KE with 3N − 3 degrees of freedom.
/// 0 when N ≤ 1 (no degrees of freedom left after removing the centre of mass).
#[inline]
pub fn temperature(ke: f64, n: usize) -> f64 {
    if n <= 1 { return 0.0; }
    2.0 * ke / ((3 * n - 3) as f64 * R_GAS)
}

/// Virial pressure (bar): (2·KE + W) / (3V), V = width·height·depth.
/// NaN when `depth_pm` is not positive (no z periodicity, so no volume).
#[inline]
pub fn pressure(ke: f64, virial: f64, width_pm: f64, height_pm: f64, depth_pm: f64) -> f64 {
    if !(depth_pm > 0.0) { return f64::NAN; }
    let v = width_pm * height_pm * depth_pm;
    (2.0 * ke + virial) / (3.0 * v) * BAR_PER_KJ_MOL_PM3
}

/// Write `st.obs` from the current velocities, `st.virial`, and `st.pe`
/// (computed by the last `accumulate_forces` calls of the frame).
pub fn update_obs(st: &mut State) {
    let ke = total_ke(st);
    let n = st.n_atoms;
    st.obs[OBS_FRAME]    = st.frame_count as f64;
    st.obs[OBS_T]        = temperature(ke, n);
    st.obs[OBS_P]        = pressure(ke, st.virial, st.width_pm, st.height_pm, st.depth_pm);
    st.obs[OBS_KE]       = ke;
    st.obs[OBS_PE]       = st.pe;
    st.obs[OBS_ETOT]     = ke + st.pe;
    st.obs[OBS_NTRANS]   = st.n_transitions as f64;
    st.obs[OBS_NBONDS]   = st.n_bonds as f64;
    st.obs[OBS_OVERFLOW] = st.overflow as f64;
    st.obs[OBS_QEQ_FAIL] = st.qeq.fail_frame as f64;
    st.obs[OBS_FRAG_CHANGES] = st.qeq.frag_changes_frame as f64;
    st.obs[OBS_EXT_WORK] = st.ext_work;
}

/// Recompute the virial and PE at the current positions and refresh `st.obs`
/// without stepping (e.g. frame 0, or after an energy injection). Only the
/// force accumulators and scratch buffers are touched; `step_frame_inner`
/// rebuilds both before use, so later frames are unchanged.
pub fn refresh_obs(st: &mut State) {
    if st.n_atoms == 0 { update_obs(st); return; }
    for &i in &st.slots {
        st.atoms[i*ATOM_STRIDE+6] = 0.0;
        st.atoms[i*ATOM_STRIDE+7] = 0.0;
        st.atoms[i*ATOM_STRIDE+8] = 0.0;
    }
    st.pe_on = true;
    super::forces::accumulate_forces(st);
    st.pe_on = false;
    update_obs(st);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::step_frame_inner;

    #[test]
    fn temperature_dof_and_small_n() {
        assert_eq!(temperature(10.0, 0), 0.0);
        assert_eq!(temperature(10.0, 1), 0.0);
        let t = temperature(1.5 * R_GAS * 298.0, 2);
        assert!((t - 298.0).abs() < 1e-9, "{t}");
    }

    #[test]
    fn pressure_ideal_gas_and_2d() {
        // No forces: P = 2KE/(3V) = N·R·T/V for 3N DOF.
        let (w, h, d) = (1000.0, 1000.0, 1000.0);
        let ke = 1.5 * 10.0 * R_GAS * 300.0;
        let p = pressure(ke, 0.0, w, h, d);
        let ideal = 10.0 * R_GAS * 300.0 / (w * h * d) * BAR_PER_KJ_MOL_PM3;
        assert!((p - ideal).abs() <= 1e-12 * ideal);
        assert!(pressure(ke, 0.0, w, h, 0.0).is_nan());
    }

    #[test]
    fn step_fills_obs_and_energy_pass_does_not_change_dynamics() {
        let mut a = State::new();
        crate::scenes::load_scene_by_id(&mut a, "water_cluster");
        let mut b = State::new();
        crate::scenes::load_scene_by_id(&mut b, "water_cluster");
        refresh_obs(&mut b); // extra force + energy pass must not perturb anything
        for _ in 0..5 { step_frame_inner(&mut a); step_frame_inner(&mut b); }
        assert_eq!(&a.atoms[..], &b.atoms[..]);
        assert_eq!(a.obs, b.obs);
        assert_eq!(a.obs[OBS_FRAME], 5.0);
        assert!(a.obs[OBS_T] > 0.0 && a.obs[OBS_P].is_finite() && a.obs[OBS_ETOT].is_finite());
        assert_eq!(a.obs[OBS_ETOT], a.obs[OBS_KE] + a.obs[OBS_PE]);
        assert_ne!(a.obs[OBS_PE], 0.0);
    }

    #[test]
    fn single_atom_and_flat_domain() {
        let mut st = State::new();
        crate::scenes::load_scene_by_id(&mut st, "water_cluster");
        let keep = st.slots[0];
        for &i in &st.slots.clone() { if i != keep { st.active[i] = false; } }
        st.rebuild_slots();
        step_frame_inner(&mut st);
        assert_eq!(st.obs[OBS_T], 0.0);
        st.depth_pm = 0.0;
        step_frame_inner(&mut st);
        assert!(st.obs[OBS_P].is_nan());
    }
}
