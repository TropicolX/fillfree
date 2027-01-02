import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { answerApp } from './app.ts';
import { openDoor, type Pair } from './door.ts';
import { layFolder, takeFolder } from './folder.ts';
import { Hub } from './hub.ts';
import { Keeper, pairIn } from './kept.ts';
import { PORTS } from './ports.ts';
import { proofOf } from './proof.ts';

/*
 * The program Claude's app runs for fillfree, as one of its extensions: a door on this computer that
 * fillfree asks through and Claude's sessions answer through. It writes down who may ask and the
 * folder Claude is opened in, and nothing that's said.
 */

/** How often a copy that isn't the one with the door looks whether it's free. */
const LOOKS = 1000;
/** How long the last words to a session have to get there, as the door closes. */
const LAST_WORDS = 500;

const home = join(homedir(), '.fillfree');
/** Its own name is the one Claude's app shows beside the session. */
const folder = join(home, 'fillfree');
// Not `import.meta.dirname`, which the first versions of Node 20 don't have.
const pair = pairIn(readFileSync(new URL('pair.json', import.meta.url), 'utf8'));
const keeper = new Keeper(home);
if (pair !== undefined) keeper.add(pair);
const hub = new Hub();

/** Takes the door at a port: false where something has it already. */
function open(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const door = openDoor({
      hub,
      folder,
      sessionKey: () => keeper.sessionKey,
      pairs: () => keeper.pairs,
      onOff: (off: Pair) => {
        keeper.turnOff(off);
        if (keeper.pairs.length > 0) return;
        door.close();
        hub.close('fillfree was turned off. End now with the one word “Done”.');
        // Once that's been said.
        setTimeout(() => {
          door.closeAllConnections();
          void takeFolder(folder);
        }, LAST_WORDS);
      },
    });
    door.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE' || error.code === 'EACCES') resolve(false);
      else reject(error);
    });
    door.listen(port, '127.0.0.1', () => {
      layFolder(folder, `http://127.0.0.1:${String(port)}`, keeper.sessionKey);
      resolve(true);
    });
  });
}

/** What has a port says to a question of ours, or nothing where nobody answers in time. */
function saidAt(port: number, question: string): Promise<string> {
  return new Promise((resolve) => {
    const nothing = () => {
      resolve('');
    };
    const signal = AbortSignal.timeout(LOOKS);
    // Over by then whatever a stranger answered: a `101` ends the request with no word of it.
    signal.addEventListener('abort', nothing);
    const asked = request(
      { host: '127.0.0.1', port, path: '/who', method: 'POST', signal },
      (response) => {
        let said = '';
        response.setEncoding('utf8').on('data', (part: string) => {
          said += part;
          // Nothing of ours is this long, and a stranger's may be endless.
          if (said.length > 1000) asked.destroy();
        });
        response.on('close', () => {
          resolve(said);
        });
      },
    );
    asked.on('error', nothing);
    asked.end(JSON.stringify({ question }));
  });
}

/**
 * Whether what has a port is another copy of this program: Claude's app can run more than one. It
 * has to show it knows the sessions' key, which stays as it is while browsers come and go, and it
 * isn't told the key: any program here can have the port.
 */
async function isOurs(port: number): Promise<boolean> {
  const question = randomBytes(32).toString('base64url');
  const [said, proof] = await Promise.all([
    saidAt(port, question),
    proofOf(keeper.sessionKey, port, question),
  ]);
  return said === JSON.stringify({ proof });
}

/** Takes the door, or waits beside the copy that has it, to take it over as that one goes. */
async function start(): Promise<void> {
  for (;;) {
    // At every place before any is taken: two doors would each have half of what's asked.
    let isBeside = (await Promise.all(PORTS.map(isOurs))).includes(true);
    // Read after that look: a door that's gone may have gone as the last browser turned it off.
    if (keeper.pairs.length === 0) {
      await takeFolder(folder);
      return;
    }
    for (const port of isBeside ? [] : PORTS) {
      if (await open(port)) return;
      // Another copy that was starting too may have just taken it.
      isBeside = await isOurs(port);
      if (isBeside) break;
    }
    await new Promise((done) => setTimeout(done, isBeside ? LOOKS : LOOKS * 10));
  }
}

const leave = () => {
  process.exit(0);
};
answerApp(process.stdin, process.stdout, leave);
process.on('SIGTERM', leave);
process.on('SIGINT', leave);
void start();
