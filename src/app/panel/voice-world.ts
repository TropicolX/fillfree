import type { PanelServices } from './application';
import type { World } from './panel-world';

/*
 * The panel tests' stand-ins for how fillfree writes as them: as `writeTwo`, and as Settings keeps
 * what a card teaches it.
 */

/**
 * As `writeTwo`, nothing where the request fails or is let go; and a count and a pick kept as the
 * settings would keep them.
 */
export const twoOf = (world: World): NonNullable<PanelServices['two']> => ({
  write: (answering, versions, { signal, application }) => {
    world.twoWritings.push({
      answering,
      versions,
      ...(application === undefined ? {} : { application }),
    });
    const answer = () =>
      (signal.aborted && !world.writtenLate) || world.twoWritten === 'fails'
        ? undefined
        : world.twoWritten(versions);
    const held = world.writingsHeld;
    return held === null
      ? Promise.resolve(answer())
      : new Promise<void>((go) => held.push(go)).then(answer);
  },
  shown: () => {
    world.twoShown += 1;
    return Promise.resolve();
  },
  pick: (end) => {
    if (world.cannotPick) return Promise.reject(new Error('The store can’t be written to.'));
    world.versionPicks.push(end);
    world.chosen = { ...world.chosen, ...end };
    return Promise.resolve();
  },
});

/**
 * As Settings keeps what "Not quite me" teaches: a trait's end over what they chose, or how much
 * a draft changes their words; failing where the store can't be written to, as a pick does.
 */
export const reasonsOf = (world: World): NonNullable<PanelServices['reasons']> => {
  const kept = (keep: () => void) => {
    if (world.cannotPick) return Promise.reject(new Error('The store can’t be written to.'));
    const held = world.reasonsHeld;
    if (held !== null) return new Promise<void>((go) => held.push(go)).then(keep);
    keep();
    return Promise.resolve();
  };
  return {
    choose: (end) =>
      kept(() => {
        world.chosen = { ...world.chosen, ...end };
      }),
    polish: (polish) =>
      kept(() => {
        world.polish = polish;
      }),
  };
};
