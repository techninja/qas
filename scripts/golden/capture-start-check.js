/** --check logic for capture-start-run.js. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { allowedIds, isNewCell, MANIFEST_PATH } from './capture-start.js';

/** Compare freshly-run cells/rejected against the stored manifest. Exits 1 on diff. */
export function checkManifest({ cells, rejected, scenes, presets, shard, addNew, secs }) {
  if (!existsSync(MANIFEST_PATH)) throw new Error(`missing ${MANIFEST_PATH}`);
  const old = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const byId = new Map(old.cells.map((c) => [c.id, c]));
  const allowed = allowedIds(old);
  const diffs = [];
  const added = [];
  let nAllowed = 0;
  // When sharding, only check cells whose scene is in this shard.
  const shardSceneSet = shard ? new Set(scenes) : null;
  for (const [id, c] of byId) {
    if (shardSceneSet && !shardSceneSet.has(c.scene)) byId.delete(id);
  }
  for (const c of cells) {
    const o = byId.get(c.id);
    if (!o) {
      if (addNew && isNewCell(old, c)) added.push(c);
      else diffs.push(`new ${c.id}`);
    } else if (o.state_hash !== c.state_hash || o.stdout_sha256 !== c.stdout_sha256) {
      if (allowed.has(c.id)) nAllowed++;
      else diffs.push(`differs ${c.id}`);
    }
    byId.delete(c.id);
  }
  for (const id of byId.keys()) diffs.push(`missing ${id}`);
  const oldRej = new Map((old.rejected ?? []).map((c) => [c.id, c]));
  if (shardSceneSet)
    for (const [id, c] of oldRej) {
      if (!shardSceneSet.has(c.scene)) oldRej.delete(id);
    }
  const addedRej = [];
  for (const c of rejected) {
    const o = oldRej.get(c.id);
    if (!o) {
      if (addNew && isNewCell(old, c)) addedRej.push(c);
      else diffs.push(`newly rejected ${c.id}`);
    } else if (o.error !== c.error) diffs.push(`rejection differs ${c.id}`);
    oldRej.delete(c.id);
  }
  for (const id of oldRej.keys()) diffs.push(`no longer rejected ${id}`);
  if (diffs.length) {
    console.error(diffs.join('\n'));
    console.error(`start hashes: ${diffs.length} cell(s) differ (${secs} s)`);
    process.exit(1);
  }
  const kept = cells.length - added.length - nAllowed;
  console.log(
    `start hashes: ${kept} cells identical, ${nAllowed} baseline cells differ as allowed by allowed_changes, ` +
      `${rejected.length - addedRej.length} load rejections unchanged (${secs} s)`,
  );
  if (addNew && (added.length || addedRej.length)) {
    const newPresets = presets.filter((p) => !old.presets.includes(p));
    const newScenes = scenes.filter((s) => !old.scenes.includes(s));
    const merged = {
      ...old,
      scenes: [...old.scenes, ...newScenes],
      presets: [...old.presets, ...newPresets],
      notes: [
        ...old.notes,
        `Added by --check --add-new: ${added.length} cells and ${addedRej.length} load rejection(s) for new ` +
          `presets [${newPresets.join(', ')}] and scenes [${newScenes.join(', ')}]; every existing cell was compared first.`,
      ],
      rejected: [...(old.rejected ?? []), ...addedRej],
      cells: [...old.cells, ...added],
    };
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(merged, null, 2)}\n`);
    console.log(
      `added ${added.length} cells and ${addedRej.length} load rejections to the manifest`,
    );
  }
}
