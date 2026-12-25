import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';

/** Stock Firefox. Playwright's patched Firefox can't open moz-extension:// pages, so it isn't used. */
export const FIREFOX_BIN =
  process.env['FIREFOX_BIN'] ?? '/Applications/Firefox.app/Contents/MacOS/firefox';

/**
 * An element's words, for script run in a page: what a screen reader would have of them, so a mark
 * drawn beside a control and hidden from its name, as "Saved" is, isn't one of its words.
 */
export const WORDS = `((element) => {
  const said = element.cloneNode(true);
  for (const drawn of said.querySelectorAll('[aria-hidden="true"]')) drawn.remove();
  return said.textContent.trim();
})`;

const STARTUP_TIMEOUT_MS = 20_000;
const EXIT_TIMEOUT_MS = 5_000;

type FirefoxProcess = ChildProcessByStdio<null, null, Readable>;

interface BidiReply {
  id: number;
  type: 'success' | 'error';
  result?: unknown;
  error?: string;
  message?: string;
}

interface Pending {
  resolve: (reply: BidiReply) => void;
  reject: (error: Error) => void;
}

interface LaunchOptions {
  /** about:config preferences written to the fresh profile before Firefox starts. */
  prefs: Readonly<Record<string, string | number | boolean>>;
  /** The session's WebDriver capabilities. */
  capabilities?: Readonly<Record<string, unknown>>;
}

/**
 * A small WebDriver BiDi client for stock Firefox: launch with a throwaway profile, install a
 * temporary add-on, open pages and run script in them. https://w3c.github.io/webdriver-bidi/
 */
export class FirefoxBidi {
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();

  private constructor(
    private readonly firefox: FirefoxProcess,
    private readonly socket: WebSocket,
    private readonly profileDir: string,
  ) {
    socket.addEventListener('message', (event: MessageEvent<string>) => {
      const reply = JSON.parse(event.data) as Partial<BidiReply>;
      if (typeof reply.id !== 'number') return; // an event, not a reply
      this.pending.get(reply.id)?.resolve(reply as BidiReply);
      this.pending.delete(reply.id);
    });
    // If Firefox goes away, fail every request in flight instead of leaving the test to time out.
    socket.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) {
        reject(new Error('Firefox closed the WebDriver BiDi connection'));
      }
      this.pending.clear();
    });
  }

  static async launch({ prefs, capabilities = {} }: LaunchOptions): Promise<FirefoxBidi> {
    const profileDir = await mkdtemp(join(tmpdir(), 'fillfree-firefox-'));
    const userJs = Object.entries(prefs)
      .map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`)
      .join('\n');
    await writeFile(join(profileDir, 'user.js'), userJs);
    const firefox = spawn(
      FIREFOX_BIN,
      ['--headless', '--no-remote', '--profile', profileDir, '--remote-debugging-port', '0'],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    try {
      const socket = await openSocket(`${await bidiUrl(firefox)}/session`);
      const session = new FirefoxBidi(firefox, socket, profileDir);
      await session.send('session.new', { capabilities: { alwaysMatch: capabilities } });
      return session;
    } catch (error) {
      await stop(firefox, profileDir);
      throw error;
    }
  }

  async send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    if (this.socket.readyState !== WebSocket.OPEN) {
      throw new Error(`${method} failed: the WebDriver BiDi connection is closed`);
    }
    const id = ++this.nextId;
    const reply = await new Promise<BidiReply>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
    if (reply.type === 'error') {
      throw new Error(`${method} failed: ${reply.error ?? ''} ${reply.message ?? ''}`);
    }
    return reply.result;
  }

  /**
   * Installs an add-on until Firefox closes, from an unpacked folder (`path`) or a zip or xpi
   * (`archivePath`). Resolves with its add-on ID.
   */
  async installTemporaryAddon(
    path: string,
    type: 'path' | 'archivePath' = 'path',
  ): Promise<string> {
    const result = (await this.send('webExtension.install', {
      extensionData: { type, path },
    })) as { extension: string };
    return result.extension;
  }

  /** Opens a new tab at `url` and waits for it to load. Resolves with the tab's context ID. */
  async open(url: string): Promise<string> {
    const { context } = (await this.send('browsingContext.create', { type: 'tab' })) as {
      context: string;
    };
    await this.send('browsingContext.navigate', { context, url, wait: 'complete' });
    return context;
  }

  /**
   * Runs `expression` in the tab, awaits it if it is a promise, and returns the value, which must be
   * JSON-serializable.
   */
  async evaluate<T>(context: string, expression: string): Promise<T> {
    const result = (await this.send('script.evaluate', {
      // Await first, then serialize: stringifying a pending promise would give "{}".
      expression: `(async () => JSON.stringify(await (${expression})))()`,
      target: { context },
      awaitPromise: true,
    })) as { type: string; result?: { value?: string }; exceptionDetails?: { text?: string } };
    if (result.type !== 'success' || result.result?.value === undefined) {
      throw new Error(`evaluate failed: ${result.exceptionDetails?.text ?? 'no value'}`);
    }
    return JSON.parse(result.result.value) as T;
  }

  /** Gives the file input `selector` finds these files, by their paths, as choosing them would. */
  async setFiles(context: string, selector: string, files: readonly string[]): Promise<void> {
    const found = (await this.send('script.evaluate', {
      expression: `document.querySelector(${JSON.stringify(selector)})`,
      target: { context },
      awaitPromise: false,
    })) as { type: string; result?: { type?: string; sharedId?: string } };
    const sharedId = found.result?.sharedId;
    if (found.type !== 'success' || found.result?.type !== 'node' || sharedId === undefined) {
      throw new Error(`setFiles failed: nothing on the page is ${selector}`);
    }
    await this.send('input.setFiles', { context, element: { sharedId }, files });
  }

  /** The open tabs, each with its address. */
  async tabs(): Promise<{ context: string; url: string }[]> {
    const { contexts } = (await this.send('browsingContext.getTree', { maxDepth: 0 })) as {
      contexts: { context: string; url: string }[];
    };
    return contexts.map(({ context, url }) => ({ context, url }));
  }

  /**
   * Brings the tab to the front and presses the button, the link, or the switch's or box's label, with
   * exactly these words, with a real pointer, so the page counts it as the person's input (as a
   * browser's permission request needs).
   */
  async press(context: string, words: string): Promise<void> {
    await this.send('browsingContext.activate', { context });
    const { x, y } = await this.evaluate<{ x: number; y: number }>(
      context,
      `(() => {
        const pressed = [...document.querySelectorAll('a, button, label')].find(
          (each) => ${WORDS}(each) === ${JSON.stringify(words)},
        );
        if (!pressed) throw new Error('nothing to press says ' + ${JSON.stringify(words)});
        pressed.scrollIntoView({ block: 'center' });
        const box = pressed.getBoundingClientRect();
        return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
      })()`,
    );
    await this.send('input.performActions', {
      context,
      actions: [
        {
          type: 'pointer',
          id: 'mouse',
          parameters: { pointerType: 'mouse' },
          actions: [
            { type: 'pointerMove', x, y },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerUp', button: 0 },
          ],
        },
      ],
    });
  }

  /**
   * Presses the button with exactly these words in a tab left where it is, behind the one showing,
   * as the side panel is pressed beside a page: the panel follows the tab that's showing, so
   * bringing its own tab to the front would take the page away from it.
   */
  async click(context: string, words: string): Promise<void> {
    await this.evaluate(
      context,
      `(() => {
        const button = [...document.querySelectorAll('button')].find(
          (each) => ${WORDS}(each) === ${JSON.stringify(words)},
        );
        if (!button) throw new Error('no button says ' + ${JSON.stringify(words)});
        button.click();
        return true;
      })()`,
    );
  }

  async close(): Promise<void> {
    await this.send('session.end').catch(() => undefined);
    this.socket.close();
    await stop(this.firefox, this.profileDir);
  }
}

/** Resolves with the WebDriver BiDi URL Firefox prints once its remote agent is listening. */
function bidiUrl(firefox: FirefoxProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let log = '';
    const fail = (error: Error): void => {
      clearTimeout(timer);
      reject(error);
    };
    const timer = setTimeout(() => {
      fail(new Error(`Firefox did not start its WebDriver BiDi server:\n${log}`));
    }, STARTUP_TIMEOUT_MS);
    const onData = (chunk: Buffer): void => {
      log += chunk.toString('utf8');
      const url = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(log)?.[1];
      if (!url) return;
      clearTimeout(timer);
      // Keep draining stderr so Firefox never blocks on a full pipe.
      firefox.stderr.off('data', onData).resume();
      resolve(url);
    };
    firefox.stderr.on('data', onData);
    firefox.once('error', fail);
    firefox.once('exit', (code) => {
      fail(new Error(`Firefox exited (${String(code)}) before it was ready:\n${log}`));
    });
  });
}

function openSocket(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.addEventListener('open', () => {
      resolve(socket);
    });
    socket.addEventListener('error', () => {
      reject(new Error(`Could not connect to ${url}`));
    });
  });
}

/** Stops Firefox (forcefully if it won't quit) and deletes its throwaway profile. */
async function stop(firefox: FirefoxProcess, profileDir: string): Promise<void> {
  if (firefox.exitCode === null && firefox.signalCode === null) {
    const exited = new Promise((resolve) => firefox.once('exit', resolve));
    firefox.kill();
    const timedOut = await Promise.race([
      exited.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(resolve, EXIT_TIMEOUT_MS, true)),
    ]);
    if (timedOut) firefox.kill('SIGKILL');
  }
  await rm(profileDir, { recursive: true, force: true });
}
