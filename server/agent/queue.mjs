let chain = Promise.resolve();

/** Serializes agent runs: the router domain allows a single in-flight request. */
export async function runExclusive(task) {
  const previous = chain;
  let release;
  chain = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    return await task();
  } finally {
    release();
  }
}
