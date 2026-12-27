#!/usr/bin/env node
/** Public and CLI surface of the Fidelity_Report generator. */
import { pathToFileURL } from 'node:url';
import { main } from './fidelityGenerate.js';
export { main, OUT_DIR } from './fidelityGenerate.js';
export {
  requiredTests,
  ymd,
  parseArgs,
  referencesFor,
  fidelitySpec,
  measure,
} from './fidelityPlan.js';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
