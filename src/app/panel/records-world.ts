import type { PanelServices } from './application';
import type { World } from './panel-world';

/*
 * The panel tests' stand-in for the tracker's records: each answer filled in from a draft kept
 * in turn, the openings of their answers elsewhere and what an application was sent with as a
 * test sets them, and each entry's use noted in turn.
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
  sent: (id) =>
    world.sentWith === 'unreadable'
      ? Promise.reject(new Error('No store.'))
      : Promise.resolve(world.sentWith[id]),
  used: (entry, id) => Promise.resolve(world.uses.push([entry, id])),
});
