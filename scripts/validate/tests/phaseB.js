/** Phase B target registry. Implementations live in phaseBT*.js. */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { T42 } from './phaseBT42.js';
import { T43 } from './phaseBT43.js';
import { T44 } from './phaseBT44.js';
import { T45 } from './phaseBT45.js';
import { T46 } from './phaseBT46.js';
import { T47 } from './phaseBT47.js';
import { T48 } from './phaseBT48.js';
export * from './phaseBRelax.js';
export * from './phaseBT42.js';
export * from './phaseBT43.js';
export * from './phaseBT44.js';

export const PHASE = 'B';
export const TESTS = Object.freeze([T42, T43, T44, T45, T46, T47, T48]);
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
