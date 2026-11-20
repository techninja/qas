/*!
 * QAS Wasm API — thin wasm_bindgen wrappers over physics.rs.
 * All physics state and logic lives in physics.rs.
 * The wasm_bindgen API is only compiled for wasm32 targets.
 */

pub mod physics;
pub mod scenes;
pub mod layout;

#[cfg(target_arch = "wasm32")]
mod wasm_api {
    use super::physics::*;
    use wasm_bindgen::prelude::*;
    use std::cell::RefCell;

    thread_local! {
        static STATE: RefCell<State> = RefCell::new(State::new());
    }

    #[wasm_bindgen]
    pub fn wasm_init() {
        STATE.with(|s| { *s.borrow_mut() = State::new(); });
    }

    /// Load a built-in scene by id. Returns true on success.
    #[wasm_bindgen]
    pub fn wasm_load_scene(id: &str) -> bool {
        STATE.with(|s| crate::scenes::load_scene_by_id(&mut s.borrow_mut(), id))
    }

    /// Return scene metadata JSON string (bath_temp, gamma, domain, ignition, n_atoms).
    #[wasm_bindgen]
    pub fn wasm_get_scene_meta(id: &str) -> String {
        crate::scenes::scene_meta_json(id)
    }

    #[wasm_bindgen]
    pub fn wasm_set_element_table(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let len = data.len().min(st.el_table.len());
            st.el_table[..len].copy_from_slice(&data[..len]);
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_pair_table(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let len = data.len().min(st.pair_table.len());
            st.pair_table[..len].copy_from_slice(&data[..len]);
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_angles(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let n = (data.len() / ANGLE_STRIDE).min(MAX_ANGLES);
            for k in 0..(n * ANGLE_STRIDE) { st.angles[k] = data[k]; }
            st.n_angles = n;
        });
    }

    #[wasm_bindgen]
    pub fn wasm_add_atom(
        x: f64, y: f64, z: f64,
        vx: f64, vy: f64, vz: f64,
        mass: f64, charge: f64,
        el_idx: usize,
        t_eff: f64,
    ) -> usize {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap_or(0);
            let b = slot * ATOM_STRIDE;
            let el_base = el_idx * EL_STRIDE;
            st.atoms[b  ] = x;  st.atoms[b+1] = y;  st.atoms[b+2] = z;
            st.atoms[b+3] = vx; st.atoms[b+4] = vy; st.atoms[b+5] = vz;
            st.atoms[b+6] = 0.0; st.atoms[b+7] = 0.0; st.atoms[b+8] = 0.0;
            st.atoms[b+9]  = mass;
            st.atoms[b+10] = charge;
            st.atoms[b+11] = st.el_table[el_base  ];
            st.atoms[b+12] = st.el_table[el_base+1];
            st.atoms[b+13] = t_eff;
            st.reax[slot*REAX_STRIDE  ] = st.el_table[el_base+2];
            st.reax[slot*REAX_STRIDE+1] = st.el_table[el_base+3];
            st.reax[slot*REAX_STRIDE+2] = st.el_table[el_base+4];
            st.el_idx[slot] = el_idx;
            st.active[slot] = true;
            st.cooldowns[slot] = 0;
            st.rebuild_slots();
            slot
        })
    }

    #[wasm_bindgen]
    pub fn wasm_remove_atom(slot: usize) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if slot >= MAX_ATOMS { return; }
            st.active[slot] = false;
            for b in 0..st.n_bonds {
                let i = st.bonds[b*BOND_STRIDE  ] as usize;
                let j = st.bonds[b*BOND_STRIDE+1] as usize;
                if i == slot || j == slot {
                    st.bonds[b*BOND_STRIDE+5] = 0.0;
                    st.bonds[b*BOND_STRIDE+6] = 0.0;
                }
            }
            st.rebuild_slots();
            st.angles_dirty = true;
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_charge(slot: usize, charge: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if slot < MAX_ATOMS && st.active[slot] {
                st.atoms[slot*ATOM_STRIDE+10] = charge;
            }
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_drag(drag_slot: i32, x: f64, y: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if drag_slot < 0 {
                st.drag_slot = None;
            } else {
                let slot = drag_slot as usize;
                st.drag_slot = Some(slot);
                st.drag_x = x;
                st.drag_y = y;
                if slot < MAX_ATOMS && st.active[slot] {
                    st.atoms[slot*ATOM_STRIDE  ] = x;
                    st.atoms[slot*ATOM_STRIDE+1] = y;
                    st.atoms[slot*ATOM_STRIDE+3] = 0.0;
                    st.atoms[slot*ATOM_STRIDE+4] = 0.0;
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_bounds(width_pm: f64, height_pm: f64, pad_pm: f64, depth_pm: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            st.width_pm = width_pm; st.height_pm = height_pm;
            st.pad_pm = pad_pm;     st.depth_pm = depth_pm;
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_bath(bath_temp: f64, morse_scale: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            st.bath_temp = bath_temp;
            st.morse_scale = morse_scale;
            for &i in &st.slots.clone() {
                if Some(i) != st.drag_slot {
                    st.atoms[i*ATOM_STRIDE+13] = bath_temp;
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_gamma(gamma: f64) {
        STATE.with(|s| set_gamma(&mut s.borrow_mut(), gamma));
    }

    /// Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
    #[wasm_bindgen]
    pub fn wasm_set_k_iso(k_iso: f64) {
        STATE.with(|s| set_k_iso(&mut s.borrow_mut(), k_iso));
    }

    /// Add a velocity impulse to a single atom by slot (pm/fs).
    #[wasm_bindgen]
    pub fn wasm_add_impulse(slot: usize, dvx: f64, dvy: f64) {
        STATE.with(|s| add_impulse(&mut s.borrow_mut(), slot, dvx, dvy));
    }

    /// Spark ignition — stretches all bonds past Morse inflection, kicks free atoms.
    /// cx_pm/cy_pm: canvas center in pm (free atoms kicked toward this point).
    #[wasm_bindgen]
    pub fn wasm_spark(cx_pm: f64, cy_pm: f64) {
        STATE.with(|s| spark(&mut s.borrow_mut(), cx_pm, cy_pm));
    }

    /// Targeted energy injection.
    /// mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
    /// el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
    #[wasm_bindgen]
    pub fn wasm_inject_energy(mode: u8, el_a: usize, el_b: usize, energy_kj: f64) {
        STATE.with(|s| inject_energy(&mut s.borrow_mut(), mode, el_a, el_b, energy_kj));
    }

    #[wasm_bindgen]
    pub fn step_frame() -> u32 {
        STATE.with(|s| step_frame_inner(&mut s.borrow_mut()))
    }

    #[wasm_bindgen]
    pub fn get_positions() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            st.positions[..st.n_atoms * 3].to_vec()
        })
    }

    #[wasm_bindgen]
    pub fn get_bond_events() -> Vec<i32> {
        STATE.with(|s| {
            let st = s.borrow();
            st.events[..st.n_events * EVENT_STRIDE].to_vec()
        })
    }

    #[wasm_bindgen]
    pub fn get_atom_kinematics() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = vec![0.0f64; st.n_atoms * 6];
            for (si, &i) in st.slots.iter().enumerate() {
                let b = i * ATOM_STRIDE;
                out[si*6  ] = st.atoms[b  ]; out[si*6+1] = st.atoms[b+1]; out[si*6+2] = st.atoms[b+2];
                out[si*6+3] = st.atoms[b+3]; out[si*6+4] = st.atoms[b+4]; out[si*6+5] = st.atoms[b+5];
            }
            out
        })
    }

    #[wasm_bindgen]
    pub fn get_active_slots() -> Vec<u32> {
        STATE.with(|s| s.borrow().slots.iter().map(|&i| i as u32).collect())
    }

    #[wasm_bindgen]
    pub fn get_bonds() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = Vec::new();
            for b in 0..st.n_bonds {
                if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
                if st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
                out.push(st.bonds[b*BOND_STRIDE  ]);
                out.push(st.bonds[b*BOND_STRIDE+1]);
                out.push(st.bonds[b*BOND_STRIDE+2]);
                out.push(st.bonds[b*BOND_STRIDE+3]);
                out.push(st.bonds[b*BOND_STRIDE+4]);
            }
            out
        })
    }

    #[wasm_bindgen]
    pub fn wasm_seed_bond(slot_i: usize, slot_j: usize, de: f64, r0: f64, alpha: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let b = (0..MAX_BONDS).find(|&k| {
                k >= st.n_bonds || st.bonds[k*BOND_STRIDE+6] < 0.5
            }).unwrap_or(0);
            st.bonds[b*BOND_STRIDE  ] = slot_i as f64;
            st.bonds[b*BOND_STRIDE+1] = slot_j as f64;
            st.bonds[b*BOND_STRIDE+2] = de;
            st.bonds[b*BOND_STRIDE+3] = r0;
            st.bonds[b*BOND_STRIDE+4] = alpha;
            st.bonds[b*BOND_STRIDE+5] = 1.0;
            st.bonds[b*BOND_STRIDE+6] = 1.0;
            if b >= st.n_bonds { st.n_bonds = b + 1; }
            // Write Morse override if params differ from pair_table defaults
            let ei = st.el_idx[slot_i]; let ej = st.el_idx[slot_j];
            let (de_pt, r0_pt, al_pt, _, _, _, _) = pair_params(&st, ei, ej);
            if (de - de_pt).abs() > 0.5 || (r0 - r0_pt).abs() > 0.5 || (alpha - al_pt).abs() > 0.001 {
                let k = st.n_morse_seed;
                if k < MAX_BONDS {
                    let (a, bb) = if slot_i < slot_j { (slot_i, slot_j) } else { (slot_j, slot_i) };
                    st.morse_seed[k*MORSE_SEED_STRIDE  ] = a as f64;
                    st.morse_seed[k*MORSE_SEED_STRIDE+1] = bb as f64;
                    st.morse_seed[k*MORSE_SEED_STRIDE+2] = de;
                    st.morse_seed[k*MORSE_SEED_STRIDE+3] = r0;
                    st.morse_seed[k*MORSE_SEED_STRIDE+4] = alpha;
                    st.n_morse_seed += 1;
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn get_n_atoms() -> u32 {
        STATE.with(|s| s.borrow().n_atoms as u32)
    }

    /// Returns [mass, charge, el_idx] per active slot in slot order.
    #[wasm_bindgen]
    pub fn get_atom_props() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = vec![0.0f64; st.n_atoms * 3];
            for (si, &i) in st.slots.iter().enumerate() {
                out[si*3  ] = st.atoms[i*ATOM_STRIDE+9];   // mass
                out[si*3+1] = st.atoms[i*ATOM_STRIDE+10];  // charge
                out[si*3+2] = st.el_idx[i] as f64;         // el_idx
            }
            out
        })
    }
}
