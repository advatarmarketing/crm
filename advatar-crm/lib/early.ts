/**
 * Starts something now and lets the page wait for it later, so several
 * questions to the database travel together instead of one after another.
 * Wait for it with `await` as usual: a failure still arrives there, this
 * only stops it being reported as unhandled in the meantime.
 */
export function early<T>(p: PromiseLike<T>): Promise<T> {
  const q = Promise.resolve(p);
  q.catch(() => {});
  return q;
}
