import { useEffect, useState } from 'react';
import type { FitHere } from './fit-here';
import type { Saving } from './saving';

/**
 * The fit of the job an application is for, by the application's ID, from what's kept of it
 * (`Saving.fitOf`): undefined until it's worked out, so what shows it can come whole, then the
 * fit, or null where it has none. Nothing is worked out with no ID.
 */
export function useFitOf(
  fitOf: Saving['fitOf'],
  id: string | undefined,
): FitHere | null | undefined {
  const [found, setFound] = useState<{ id: string; fit: FitHere | null }>();
  useEffect(() => {
    if (id === undefined) return undefined;
    let current = true;
    const say = (fit: FitHere | null) => {
      if (current) setFound({ id, fit });
    };
    (fitOf?.(id) ?? Promise.resolve(undefined)).then(
      (fit) => {
        say(fit ?? null);
      },
      () => {
        say(null);
      },
    );
    return () => {
      current = false;
    };
  }, [fitOf, id]);
  return found?.id === id ? found?.fit : undefined;
}
