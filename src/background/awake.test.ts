import { describe, expect, it } from 'vitest';
import { keepAwake, type PowerApi } from './awake';

/* The computer kept awake while the queue has work, over a stand-in for the browser's APIs. */

function browserOf({ allowed = true, hasPower = true, answering = Promise.resolve() } = {}) {
  const asked: string[] = [];
  let granted = allowed;
  const api: PowerApi = {
    ...(hasPower && {
      power: {
        requestKeepAwake: (level) => asked.push(`keep awake: ${level}`),
        releaseKeepAwake: () => asked.push('let it sleep'),
      },
    }),
    permissions: {
      contains: async ({ permissions }) => {
        await answering;
        return granted && permissions.includes('power');
      },
    },
  };
  return {
    api,
    asked,
    grant: () => {
      granted = true;
    },
  };
}

describe('keeping the computer awake while the queue has work', () => {
  it('asks once as the queue starts, and lets go once it has nothing left', async () => {
    const { api, asked } = browserOf();
    const busy = keepAwake(api);

    await busy(true);
    await busy(true);
    await busy(false);

    expect(asked).toEqual(['keep awake: system', 'let it sleep']);
  });

  it('lets go once there’s no work, though a background woken after a sleep never asked', async () => {
    const { api, asked } = browserOf();

    // The last background asked and was put to sleep; this one wakes to a queue with no work.
    await keepAwake(api)(false);

    expect(asked).toEqual(['let it sleep']);
  });

  it('asks nothing where no work was told while it waited on the permission', async () => {
    const answered = Promise.withResolvers<undefined>();
    const { api, asked } = browserOf({ answering: answered.promise });
    const busy = keepAwake(api);

    const asking = busy(true);
    await busy(false);
    answered.resolve(undefined);
    await asking;

    expect(asked).toEqual(['let it sleep']);
  });

  it('asks nothing where the person declined, and takes it up once they allow it', async () => {
    const { api, asked, grant } = browserOf({ allowed: false });
    const busy = keepAwake(api);

    await busy(true);
    expect(asked).toEqual([]);
    grant();
    await busy(true);

    expect(asked).toEqual(['keep awake: system']);
  });

  it('does nothing in a browser with no power API, as Firefox', async () => {
    const { api, asked } = browserOf({ hasPower: false });
    const busy = keepAwake(api);

    await busy(true);
    await busy(false);

    expect(asked).toEqual([]);
  });
});
