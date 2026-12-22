#!/usr/bin/env node
/** Invoke a Clearstack check scope without `scripts/spec.js`'s docs-browser shortcut. */
import { check } from '@techninja/clearstack/lib/check.js';

const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const scope = process.argv[2];
if (!scope) throw new Error('usage: specScope.js <scope>');
await check(ROOT, scope);
