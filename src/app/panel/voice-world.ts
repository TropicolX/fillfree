import type { PanelServices } from './application';
import type { World } from './panel-world';

/*
 * The panel tests' stand-in for how fillfree writes as them: as Settings keeps what a card teaches
 * it.
 */

/**
 * As Settings keeps what "Not quite me" teaches: a trait's end over what they chose, or how much
 * a draft changes their words; failing where the store can't be written to.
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
