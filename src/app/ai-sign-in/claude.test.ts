import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '../../ai/connection';
import { DESKTOP_MODEL } from '../../ai/desktop/claude';
import type { Found } from '../../ai/desktop/door';
import { downloadAddOn } from '../../ai/desktop/download';
import { PAIR_NAME } from '../../ai/desktop/pair';
import { ProviderError } from '../../ai/errors';
import { NotKeptError } from '../../ai/not-kept';
import { SiteAccessDenied } from '../../ai/sites';
import { claudeWayIn } from './claude';
import type { Going } from './way-in';

/*
 * The way in to Claude's own app: what's theirs to do there and what fillfree sees of it, over a
 * stand-in for the helper's door. Each look at the door is the test's to answer.
 */

const request = vi.hoisted(() => vi.fn<(asked: object) => Promise<boolean>>());
vi.mock('wxt/browser', () => ({
  browser: {
    permissions: { request },
    runtime: {
      getURL: (path: string) => `chrome-extension://fillfree${path}`,
      getManifest: () => ({ version: '1.2.3' }),
    },
  },
}));
vi.mock('../../ai/desktop/download', () => ({ downloadAddOn: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
});

const there = (standing: 'away' | 'waiting' | 'writing' | 'between' | 'stopped'): Found => ({
  ...{ is: 'there', standing, folder: '/Users/ada/.fillfree/fillfree' },
});
const CLOSED: Found = { is: 'closed' };

/** Follows the way in, and has the door found as the test says, one look at a time. */
function follow({ allows = true, key }: { allows?: boolean; key?: string } = {}) {
  request.mockResolvedValue(allows);
  vi.mocked(downloadAddOn).mockResolvedValue();
  const controller = new AbortController();
  const at: [number, Going | undefined][] = [];
  const kept = new Map(key === undefined ? [] : [[PAIR_NAME, key]]);
  const saved: [Connection, string | undefined][] = [];
  const keys: string[] = [];
  const looks: PromiseWithResolvers<Found>[] = [];
  const asked: string[] = [];
  const next = () => {
    const look = looks.at(-1);
    if (look === undefined) throw new Error('Nothing has looked.');
    return look;
  };
  const way = claudeWayIn({
    secrets: {
      get: (name) => Promise.resolve(kept.get(name)),
      set: (name, value) => Promise.resolve(void kept.set(name, value)),
    },
    wait: () => Promise.resolve(),
    doorOf: (key) => {
      keys.push(key);
      return {
        state: () => {
          const look = Promise.withResolvers<Found>();
          looks.push(look);
          return look.promise;
        },
        ask: ({ text }) => {
          asked.push(text);
          return Promise.resolve({ is: 'answered', text: 'I plan ferries.' });
        },
        cancel: () => Promise.resolve(),
      };
    },
  });
  const went = way.connect({
    connections: {
      list: () => Promise.resolve([]),
      save: (connection, key) => Promise.resolve(void saved.push([connection, key])),
    },
    trial: {
      messages: [{ role: 'user', content: 'Tell us a little about yourself.' }],
      keep: String,
    },
    signal: controller.signal,
    onAt: (step, going) => {
      at.push([step, going]);
    },
    onTab: () => undefined,
    choose: () => Promise.reject(new Error('There’s nothing to pick.')),
  });
  went.catch(() => undefined);
  const now = () => at.at(-1);
  return {
    ...{
      way,
      went,
      at,
      now,
      keys,
      kept,
      saved,
      looks,
      asked,
      stop: () => {
        controller.abort();
      },
    },
    /** The door is looked at once more, and this is what's found. */
    finds: async (found: Found) => {
      await vi.waitFor(() => {
        expect(looks.length).toBeGreaterThan(0);
      });
      const before = looks.length;
      next().resolve(found);
      await vi.waitFor(() => {
        expect(looks.length > before || now()?.[0] === 2).toBe(true);
      });
    },
    press: async () => {
      const press = now()?.[1]?.press;
      if (press === undefined) throw new Error('There’s nothing to press.');
      press.onPress();
      await vi.waitFor(() => {
        expect(now()?.[1]?.press?.isAgain).toBe(true);
      });
    },
  };
}

const shown = (going: [number, Going | undefined] | undefined) =>
  going && [going[0], going[1]?.press?.words, going[1]?.small];

describe('adding Claude’s desktop app', () => {
  it('asks the browser from the press itself, and only for this computer', () => {
    follow();
    expect(request).toHaveBeenCalledExactlyOnceWith({ origins: ['http://127.0.0.1/*'] });
  });

  it('goes from the file, to the session they start, to a first answer', async () => {
    const it = follow();
    await it.finds(CLOSED);
    expect(shown(it.now())).toEqual([
      ...[0, 'Download it', 'One small file. Open it, then press Install in Claude.'],
    ]);
    expect(downloadAddOn).not.toHaveBeenCalled();
    await it.press();
    expect(downloadAddOn).toHaveBeenCalledOnce();
    expect(shown(it.now())).toEqual([
      ...[0, 'Download it again'],
      'It’s in your downloads, fillfree.mcpb. Open it, then press Install in Claude.',
    ]);
    // For somebody with no Claude on this computer.
    expect(it.now()?.[1]?.help?.href).toBe('https://claude.com/download');

    await it.finds(there('away'));
    await it.finds(there('away'));
    expect(shown(it.now())).toEqual([
      ...[1, 'Open Claude', 'Claude opens with the message ready. Press send.'],
    ]);
    expect(it.now()?.[1]?.press?.href).toBe(
      'claude://code/new?folder=%2FUsers%2Fada%2F.fillfree%2Ffillfree&q=%2Fstart',
    );
    await it.press();
    expect(shown(it.now())).toEqual([
      ...[1, 'Open Claude again'],
      'In Claude, press send. If it asks whether you trust the folder, say yes: fillfree made it.',
    ]);
    expect(it.saved).toEqual([]);

    await it.finds(there('waiting'));
    const { connection, wrote } = await it.went;
    expect(it.now()).toEqual([2, { small: 'One short answer, from your resume.' }]);
    expect(it.asked).toEqual(['Tell us a little about yourself.']);
    expect(wrote).toBe('I plan ferries.');
    expect(connection).toMatchObject({ id: 'desktop', kind: 'desktop', model: DESKTOP_MODEL });
    // Kept with the key that's in the file, so what they have in Claude goes on working.
    expect(it.saved).toEqual([[connection, it.keys[0]]]);
    expect([...it.kept.values()]).toEqual(it.keys);
  });

  it('passes over what’s done already', async () => {
    const it = follow();
    await it.finds(there('between'));
    await it.finds(there('between'));
    await it.went;
    expect(it.at.map(([step]) => step)).toEqual([0, 2]);
  });

  it('asks for the new file where Claude has an older one', async () => {
    const it = follow();
    await it.finds({ is: 'older' });
    expect(shown(it.now())).toEqual([
      ...[0, 'Download it'],
      'Claude has an older one. Open the new file, then press Install in Claude.',
    ]);
  });

  it('offers what may be done already, where they had the file before', async () => {
    const it = follow({ key: 'one.kept' });
    await it.finds(CLOSED);
    expect(shown(it.now())).toEqual([
      ...[0, 'Download it'],
      'Added it already? Open Claude, and this carries on. If not, here’s the file again.',
    ]);
    expect(it.keys).toEqual(['one.kept']);
  });

  it('has it opened over where Claude’s closed before it was started', async () => {
    const it = follow();
    const sends = expect.stringMatching(/^In Claude, press send\./) as string;
    await it.finds(there('away'));
    await it.finds(there('away'));
    await it.press();
    await it.finds(CLOSED);
    expect(shown(it.now())).toEqual([
      ...[1, 'Open Claude', 'Claude isn’t open any more. Open it again, then press send.'],
    ]);
    await it.press();
    // It takes a moment to open, with nobody at the door yet.
    await it.finds(CLOSED);
    await it.finds(there('away'));
    expect(shown(it.now())).toEqual([1, 'Open Claude again', sends]);
  });

  it('starts one again that took a question and went quiet', async () => {
    const it = follow();
    await it.finds(there('stopped'));
    await it.finds(there('stopped'));
    expect(shown(it.now())?.[1]).toBe('Open Claude');
  });

  it('stays on the step it’s on where the file is ready after it’s been added', async () => {
    const it = follow();
    const ready = Promise.withResolvers<undefined>();
    vi.mocked(downloadAddOn).mockReturnValue(ready.promise);
    await it.finds(CLOSED);
    it.now()?.[1]?.press?.onPress();
    await it.finds(there('away'));
    await it.finds(there('away'));
    ready.resolve(undefined);
    await ready.promise;
    expect(it.now()?.[0]).toBe(1);
  });
});

describe('how it ends', () => {
  const said = async (it: ReturnType<typeof follow>) => {
    const error: unknown = await it.went.then(
      () => new Error('It went through.'),
      (failure: unknown) => failure,
    );
    return it.way.endingOf(error, false);
  };

  it('is calm where the browser was told no, and nothing’s been made', async () => {
    const it = follow({ allows: false });
    expect(await said(it)).toMatchObject({
      title: 'Nothing was connected.',
      body: 'Your browser asks before fillfree talks to Claude on this computer. Try again, and choose Allow.',
      isCalm: true,
    });
    expect([it.looks.length, it.kept.size]).toEqual([0, 0]);
    await expect(it.went).rejects.toThrow(SiteAccessDenied);
  });

  it('is over at once as they stop it, whatever it was waiting for, and looks no more', async () => {
    const it = follow();
    await it.finds(CLOSED);
    const { length } = it.looks;
    it.stop();
    expect(await said(it)).toBeUndefined();
    it.looks.at(-1)?.resolve(CLOSED);
    await new Promise((done) => setTimeout(done));
    expect(it.looks).toHaveLength(length);
    expect(it.saved).toEqual([]);
  });

  it('says the file couldn’t be made, and looks no more', async () => {
    const it = follow();
    vi.mocked(downloadAddOn).mockRejectedValue(new NotKeptError('No room.'));
    await it.finds(CLOSED);
    it.now()?.[1]?.press?.onPress();
    expect(await said(it)).toMatchObject({ code: 'E721' });
    const { length } = it.looks;
    it.looks.at(-1)?.resolve(CLOSED);
    await new Promise((done) => setTimeout(done));
    expect(it.looks).toHaveLength(length);
  });

  it.each(['closed', 'away', 'older', 'refused'])(
    'leads on by trying again, where Claude wasn’t there for the try (%s)',
    (code) => {
      const kind = code === 'refused' ? 'auth' : 'unavailable';
      const ending = claudeWayIn().endingOf(new ProviderError(kind, 'No.', { code }), false);
      expect(ending).toMatchObject({
        body: 'Try again, and you’ll see what’s left to do.',
        ways: [{ does: 'again' }, { does: 'elsewhere' }],
      });
      expect(ending?.code).toMatch(/^E23\d$/);
    },
  );

  it('says where to look where Claude stopped partway', () => {
    const stopped = new ProviderError('unavailable', 'No.', { code: 'stopped' });
    expect(claudeWayIn().endingOf(stopped, false)).toMatchObject({
      title: 'Claude stopped partway.',
      body: 'Your plan may have reached its limit. Claude’s own window says what happened.',
      code: 'E234',
    });
  });
});
