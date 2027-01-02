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
const pair = pairIn(readFileSync(join(import.meta.dirname, 'pair.json'), 'utf8'));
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

/**
 * Whether what has a port is another copy of this program: Claude's app can run more than one. It's
 * asked with the sessions' key, which stays as it is while browsers come and go.
 */
function isOurs(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const asked = request(
      {
        ...{ host: '127.0.0.1', port, path: '/session', method: 'POST', timeout: LOOKS },
        headers: { authorization: `Bearer ${keeper.sessionKey}` },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    asked.on('timeout', () => asked.destroy());
    asked.on('error', () => {
      resolve(false);
    });
    asked.end(JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'ping' }));
  });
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
