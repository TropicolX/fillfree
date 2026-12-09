import type { PanelServices } from './seen';

/** How long, in milliseconds, a board's lack of an answer about where a job is posted is kept. */
const MISS_KEPT = 60_000;

/** A board asked where a job is posted: its answer, and when it gave none. */
interface PlaceAsked {
  known: Promise<readonly string[] | undefined>;
  missed?: number;
}

/**
 * Where each address's job is posted, asked of its board (`whereIs`). An answer is kept for the
 * panel's life. No answer is kept for a minute: a board that failed or was slow
 * once is asked again on a later look, and one that never answers doesn't hold up every look.
 */
export function placing(whereIs: PanelServices['whereIs'], now: () => Date) {
  const places = new Map<string, PlaceAsked>();
  return (address: string): Promise<readonly string[] | undefined> => {
    if (whereIs === undefined) return Promise.resolve(undefined);
    const kept = places.get(address);
    if (
      kept !== undefined &&
      (kept.missed === undefined || now().getTime() - kept.missed < MISS_KEPT)
    ) {
      return kept.known;
    }
    const asked: PlaceAsked = {
      known: whereIs(address).then(
        (codes) => {
          if (codes === undefined) asked.missed = now().getTime();
          return codes;
        },
        () => {
          asked.missed = now().getTime();
          return undefined;
        },
      ),
    };
    places.set(address, asked);
    return asked.known;
  };
}
