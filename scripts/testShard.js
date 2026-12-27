/** Parse the optional Node test shard used by bounded CI jobs. */
export function parseTestShard(value) {
  if (value === undefined || value === null || value === '') return null;
  const match = /^(\d+)\/(\d+)$/.exec(value);
  if (!match) throw new Error(`QAS_NODE_TEST_SHARD must be I/N, got ${value}`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(total) || index < 1 || index > total)
    throw new Error(`QAS_NODE_TEST_SHARD must satisfy 1 <= I <= N, got ${value}`);
  return `${index}/${total}`;
}

/** Node CLI arguments for one shard, or none for the authoritative local run. */
export function testShardArgs(value) {
  const shard = parseTestShard(value);
  return shard ? [`--test-shard=${shard}`] : [];
}
