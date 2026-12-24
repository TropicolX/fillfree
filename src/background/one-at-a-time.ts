/**
 * `work`, one run at a time: asked for while a run is under way, it runs once more after it,
 * however many asked, so what changed since that run began is seen. Each asker gets the run that
 * does.
 */
export function oneAtATime(work: () => Promise<unknown>): () => Promise<unknown> {
  let now: Promise<unknown> | undefined;
  let next: Promise<unknown> | undefined;
  const run = () => {
    now = work().finally(() => {
      now = undefined;
    });
    return now;
  };
  return () => {
    if (now === undefined) return run();
    next ??= now
      .catch(() => undefined)
      .then(() => {
        next = undefined;
        return run();
      });
    return next;
  };
}
