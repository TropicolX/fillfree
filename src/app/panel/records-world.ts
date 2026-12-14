import type { PanelServices } from './application';
import type { World } from './panel-world';

/*
 * The panel tests' stand-in for the tracker's records: each answer filled in from a draft kept
 * in turn, and the openings of their answers elsewhere as a test sets them.
 */

/** As the records: an answer kept, and the openings read for a question at a page. */
export const recordsOf = (world: World): NonNullable<PanelServices['records']> => ({
  keep: (application, answered, from) => {
    world.answersKept.push({ application, answered, ...(from === undefined ? {} : { from }) });
    return Promise.resolve();
  },
  openings: (question, address, kind) => {
    world.openingsRead.push([question, address]);
    world.openingsKinds.push(kind);
    return world.openings === 'unreadable'
      ? Promise.reject(new Error('No store.'))
      : Promise.resolve(world.openings);
  },
});
