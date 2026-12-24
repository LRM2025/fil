/** `fn` run on each of `list`, `most` at a time at most (each one sent as
    soon as another is done, not in batches). Resolves to their results in
    the order they finished. The first that fails stops the rest from
    being sent, and its error is thrown once those under way are done. */
export async function atOnce(list, most, fn) {
  const done = [];
  let next = 0,
    failure = null;
  const worker = async () => {
    while (!failure && next < list.length) {
      const item = list[next++];
      try {
        done.push(await fn(item));
      } catch (e) {
        failure ||= e;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(most, list.length) }, worker),
  );
  if (failure) throw failure;
  return done;
}
