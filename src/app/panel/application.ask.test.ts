import { describe, expect, it } from 'vitest';
import type { Beside } from './beside';
import { createApplication } from './application';
import { FORM, PERSON, settled, TITLE } from './application-world';

/* The side panel beside a page whose form fillfree reads only when the person asks (SPEC 2.4). */

const PAGE = 'https://www.linkedin.com/jobs/view/4100/';

/** A panel beside that page, read only where the person has asked for it. */
function beside() {
  const asks: boolean[] = [];
  const app = createApplication({
    look: (_at, asked): Promise<Beside> => {
      const yes = asked(7, PAGE);
      asks.push(yes);
      return Promise.resolve(
        yes
          ? { is: 'application', tabId: 7, frame: 'top', title: TITLE, fields: FORM() }
          : { is: 'ask', tabId: 7, page: PAGE },
      );
    },
    watch: () => () => undefined,
    answers: () => Promise.resolve(PERSON),
    formIn: () => ({
      read: () => Promise.resolve(FORM()),
      fill: () => Promise.reject(new Error()),
    }),
    reload: () => undefined,
    typedIn: () => Promise.resolve(false),
  });
  return { app, asks };
}

describe('a page read only when asked', () => {
  it('waits for the person, then reads that page when they ask', async () => {
    const { app, asks } = beside();
    app.start();
    await settled();
    expect(app.seen()).toEqual({ is: 'ask', tabId: 7, page: PAGE });

    await app.readHere();

    expect(app.seen()).toMatchObject({ is: 'application', title: TITLE });
    expect(asks).toEqual([false, true]);
    // Looked at again later, it's still the page they asked for.
    await app.again();
    expect(asks).toEqual([false, true, true]);
  });

  it('reads nothing when asked to where it isn’t waiting', async () => {
    const { app, asks } = beside();

    await app.readHere();

    expect(asks).toEqual([]);
  });
});
