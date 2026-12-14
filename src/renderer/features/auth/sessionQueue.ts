let pending: Promise<unknown> = Promise.resolve();
/** Keep login persistence/user state and logout in invocation order. */
export function runAuthOperation<T>(operation: () => Promise<T>): Promise<T> {
  const next = pending.then(operation);
  pending = next.catch(() => {});
  return next;
}
