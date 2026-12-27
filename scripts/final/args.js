/** Read a required value following a named command-line option. */
export function option(argv, name) {
  const index = argv.indexOf(name);
  if (index < 0) return null;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`);
  return value;
}

/** Reject options other than the named value options. */
export function rejectUnknown(argv, allowed) {
  const values = new Set();
  for (const name of allowed) {
    const index = argv.indexOf(name);
    if (index >= 0) values.add(index + 1);
  }
  const unknown = argv.filter((arg, index) => !allowed.includes(arg) && !values.has(index));
  if (unknown.length) throw new Error(`unknown argument(s): ${unknown.join(', ')}`);
}
