import { browser } from 'wxt/browser';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES, testConnection } from '../../ai/connections';
import { DESKTOP_MODEL, desktopClaude, type DesktopReason } from '../../ai/desktop/claude';
import { Door, type Found } from '../../ai/desktop/door';
import { downloadAddOn } from '../../ai/desktop/download';
import { openClaude } from '../../ai/desktop/open';
import { DESKTOP_ID, PAIR_NAME, pairOf } from '../../ai/desktop/pair';
import { describeError } from '../../ai/error-messages';
import { ProviderError, toProviderError } from '../../ai/errors';
import { keeping } from '../../ai/not-kept';
import { SiteAccessDenied, sitesOf } from '../../ai/sites';
import { SecretStore } from '../../secrets/secret-store';
import { endingOf, failed, notAllowed } from './endings';
import type { Ending, Going, WayIn } from './way-in';

const CLAUDE: Connection = {
  ...{ id: DESKTOP_ID, kind: 'desktop', model: DESKTOP_MODEL },
  capabilities: DEFAULT_CAPABILITIES.desktop,
};

const AI = { kind: 'desktop' } as const;

/** How often the door's looked at while what it waits for is being done in Claude's app. */
const LOOKS = 1000;
/** Where Claude's desktop app is got from. */
const GET_CLAUDE = { words: 'Get Claude’s app', href: 'https://claude.com/download' };

type There = Found & { is: 'there' };

/** A step that's theirs to do, as it stands: what it says, and its button. */
interface Asks extends Pick<Going, 'small' | 'help'> {
  words: string;
  href?: string;
}

/**
 * "Add fillfree to Claude", before the file's been got and after. With Claude closed there's no
 * telling whether they added it before, so where they had the file already it says both.
 */
const adding = (found: Found, isGot: boolean, hadIt: boolean): Asks => ({
  words: isGot ? 'Download it again' : 'Download it',
  small: isGot
    ? 'It’s in your downloads, fillfree.mcpb. Open it, then press Install in Claude.'
    : found.is === 'older'
      ? 'Claude has an older one. Open the new file, then press Install in Claude.'
      : hadIt
        ? 'Added it already? Open Claude, and this carries on. If not, here’s the file again.'
        : 'One small file. Open it, then press Install in Claude.',
  help: GET_CLAUDE,
});

/** "Start it in Claude", before Claude's been opened from here and after. */
const starting = (found: Found, isOpened: boolean): Pick<Asks, 'words' | 'small'> => ({
  words: isOpened ? 'Open Claude again' : 'Open Claude',
  small: isOpened
    ? 'In Claude, press send. If it asks whether you trust the folder, say yes: fillfree made it.'
    : found.is === 'there'
      ? 'Claude opens with the message ready. Press send.'
      : 'Claude isn’t open any more. Open it again, then press send.',
});

/** Why Claude wasn't there to be tried, where trying again shows the step that's left to do. */
const LEFT_TO_DO: ReadonlySet<DesktopReason> = new Set(['closed', 'away', 'older', 'refused']);

function endingFor(error: unknown): Ending | undefined {
  if (error instanceof SiteAccessDenied) return notAllowed('Claude on this computer');
  const failure = toProviderError(error);
  return LEFT_TO_DO.has(failure.details.code as DesktopReason)
    ? failed({
        ...describeError(failure, AI),
        body: 'Try again, and you’ll see what’s left to do.',
      })
    : endingOf(error, AI);
}

/** What it's made with, which a test has its own of. */
interface Made {
  secrets: Pick<SecretStore, 'get' | 'set'>;
  doorOf: (key: string) => Pick<Door, 'state' | 'ask' | 'cancel'>;
  wait: (ms: number) => Promise<unknown>;
}

/**
 * Claude in its own desktop app, on the plan the person has (DESIGN.md section 7, "Claude, in its
 * own app"): they add one small file to it, start a session there, and that session's tried. Two of
 * the three are theirs to do, so each has its button, and fillfree looks at the helper's door till
 * it's done. What's done already is passed over.
 */
export function claudeWayIn({
  secrets = new SecretStore(),
  doorOf = (key) => new Door(key),
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}: Partial<Made> = {}): WayIn {
  return {
    steps: [
      { words: 'Add fillfree to Claude', title: 'add it to Claude.' },
      { words: 'Start it in Claude', title: 'start it in Claude.' },
      { words: 'Write with it', title: 'trying it out.' },
    ],
    connect: async ({ connections, signal, trial, onAt }) => {
      const sites = sitesOf(CLAUDE);
      // Before anything else: browsers ask only while handling the person's press.
      const allowed = browser.permissions.request({ origins: sites });
      onAt(0);
      if (!(await allowed)) throw new SiteAccessDenied(sites);
      const here = browser.runtime.getURL('/');
      const hadIt = (await secrets.get(PAIR_NAME)) !== undefined;
      const { key } = await keeping(pairOf(secrets, here.replace(/\/$/, '')));
      const door = doorOf(key);

      // A stop, or a file that couldn't be made, ends the looking whatever it was on.
      const off = Promise.withResolvers<never>();
      off.promise.catch(() => undefined);
      const stop = () => {
        off.reject(new ProviderError('cancelled', 'Stopped by the user'));
      };
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();

      /** One of the two steps that are theirs: looks at the door till it's done. */
      const theirs = async <T extends Found>(
        step: number,
        isDone: (found: Found) => found is T,
        asks: (found: Found, isPressed: boolean) => Asks,
        act: () => Promise<void> = () => Promise.resolve(),
      ): Promise<T> => {
        const on = { isPressed: false, isOver: false };
        const look = async () => {
          let wasThere = false;
          for (;;) {
            const found = await door.state(signal);
            if (isDone(found)) return found;
            // Closed since they pressed it: that's to be done over.
            if (wasThere && found.is !== 'there') on.isPressed = false;
            wasThere = found.is === 'there';
            const show = () => {
              if (on.isOver) return;
              const { words, href, ...going } = asks(found, on.isPressed);
              const onPress = () => {
                act().then(() => {
                  on.isPressed = true;
                  show();
                }, off.reject);
              };
              const press = { words, isAgain: on.isPressed, onPress };
              onAt(step, { ...going, press: href === undefined ? press : { ...press, href } });
            };
            show();
            await wait(LOOKS);
            if (on.isOver) return off.promise;
          }
        };
        try {
          return await Promise.race([off.promise, look()]);
        } finally {
          on.isOver = true;
        }
      };

      const { folder } = await theirs(
        0,
        (found): found is There => found.is === 'there',
        (found, isGot) => adding(found, isGot, hadIt),
        () =>
          downloadAddOn(
            {
              getURL: (path) => new URL(path, here).href,
              getManifest: () => browser.runtime.getManifest(),
            },
            secrets,
          ),
      );
      const href = openClaude(folder);
      await theirs(
        1,
        // One that took a question and went quiet isn't there to answer.
        (found): found is There =>
          found.is === 'there' && found.standing !== 'away' && found.standing !== 'stopped',
        (found, isOpened) => ({ ...starting(found, isOpened), href }),
      );

      onAt(2, { small: trial && 'One short answer, from your resume.' });
      const claude = desktopClaude({ id: CLAUDE.id, door, capabilities: CLAUDE.capabilities });
      const wrote = await testConnection(claude, signal, trial);
      // Stopped as it answered: nothing's kept of a try they've turned away from.
      if (signal.aborted) throw new ProviderError('cancelled', 'Stopped by the user');
      await connections.save(CLAUDE, key);
      return { connection: CLAUDE, wrote };
    },
    endingOf: endingFor,
    // The key stays: the file they've got, or have in Claude already, has the same one in it.
    undo: () => Promise.resolve(),
  };
}
