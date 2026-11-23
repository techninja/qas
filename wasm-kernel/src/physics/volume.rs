// QAS physics — periodic domain rescale (Req 14.3, 14.4).
use super::types::*;
use super::integrator::update_positions_cache;

/// Why `set_volume_scale` refused a rescale. The State is unchanged.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum VolumeScaleError {
    /// A factor is NaN, infinite, or ≤ 0.
    BadFactor,
    /// The rescaled box needs more than `CELL_HEAD_CAP` cells, which would
    /// grow `CellList::head` (an allocation) on the next frame.
    TooManyCells,
}

/// Cells `CellList::rebuild_from` uses for a box (same rounding).
pub fn cell_count(w: f64, h: f64, d: f64) -> usize {
    let nx = (w.max(R_CUT) / R_CUT).ceil() as usize;
    let ny = (h.max(R_CUT) / R_CUT).ceil() as usize;
    let nz = if d > 0.0 { (d.max(R_CUT) / R_CUT).ceil() as usize } else { 1 };
    nx * ny * nz
}

/// Multiply `width_pm`, `height_pm`, `depth_pm` and every active atom's
/// coordinates by the per-axis factors (sx, sy, sz).
///
/// x and y are anchored at 0 (domain `[0, W)`, `[0, H)`) and z is centred on 0
/// (domain `[-D/2, D/2)`), so plain multiplication keeps the fractional
/// coordinates x/W, y/H and (z + D/2)/D. When `depth_pm` is 0 (2-D scene)
/// z is not periodic and is left unchanged. Velocities are not scaled, so the
/// kinetic temperature is unchanged. The drag target is scaled with the
/// atoms. The cell list is rebuilt at the start of every `step_frame_inner`,
/// so the next frame uses the new box.
pub fn set_volume_scale(st: &mut State, sx: f64, sy: f64, sz: f64)
    -> Result<(), VolumeScaleError>
{
    let ok = |s: f64| s.is_finite() && s > 0.0;
    if !(ok(sx) && ok(sy) && ok(sz)) { return Err(VolumeScaleError::BadFactor); }
    let (w, h, d) = (st.width_pm * sx, st.height_pm * sy, st.depth_pm * sz);
    if !(w.is_finite() && h.is_finite() && d.is_finite()) {
        return Err(VolumeScaleError::BadFactor);
    }
    if cell_count(w, h, d) > CELL_HEAD_CAP { return Err(VolumeScaleError::TooManyCells); }
    let scale_z = st.depth_pm > 0.0;
    st.width_pm = w;
    st.height_pm = h;
    st.depth_pm = d;
    for &i in &st.slots {
        let b = i * ATOM_STRIDE;
        st.atoms[b  ] *= sx;
        st.atoms[b+1] *= sy;
        if scale_z { st.atoms[b+2] *= sz; }
    }
    st.drag_x *= sx;
    st.drag_y *= sy;
    update_positions_cache(st);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one_atom(x: f64, y: f64, z: f64) -> State {
        let mut st = State::new();
        st.atoms[0] = x; st.atoms[1] = y; st.atoms[2] = z; st.atoms[3] = 0.5;
        st.active[0] = true;
        st.rebuild_slots();
        st
    }

    #[test]
    fn scales_box_and_coordinates_per_axis() {
        let mut st = one_atom(500.0, 300.0, -150.0); // box 2000×1200×600
        set_volume_scale(&mut st, 2.0, 0.5, 1.5).unwrap();
        assert_eq!((st.width_pm, st.height_pm, st.depth_pm), (4000.0, 600.0, 900.0));
        assert_eq!((st.atoms[0], st.atoms[1], st.atoms[2]), (1000.0, 150.0, -225.0));
        assert_eq!(st.atoms[3], 0.5, "velocity unchanged");
        assert_eq!(&st.positions[..3], &[1000.0, 150.0, -225.0]);
    }

    #[test]
    fn rejects_bad_factors_and_oversized_boxes() {
        let mut st = one_atom(500.0, 300.0, -150.0);
        for bad in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(set_volume_scale(&mut st, bad, 1.0, 1.0), Err(VolumeScaleError::BadFactor));
        }
        assert_eq!(set_volume_scale(&mut st, 100.0, 100.0, 100.0), Err(VolumeScaleError::TooManyCells));
        assert_eq!((st.width_pm, st.atoms[0]), (2000.0, 500.0), "state unchanged");
    }

    #[test]
    fn leaves_z_alone_in_2d() {
        let mut st = one_atom(500.0, 300.0, 7.0);
        st.depth_pm = 0.0;
        set_volume_scale(&mut st, 1.0, 1.0, 3.0).unwrap();
        assert_eq!((st.depth_pm, st.atoms[2]), (0.0, 7.0));
    }
}
