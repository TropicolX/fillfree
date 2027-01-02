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
        hub.close('fillfree was turned off. End now with the one word “Done”.');
        takeFolder(folder);
        door.close();
        door.closeAllConnections();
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

/** Whether what has a port is another copy of this program: Claude's app can run more than one. */
function isOurs(port: number, { origin, key }: Pair): Promise<boolean> {
  return new Promise((resolve) => {
    const asked = request(
      {
        ...{ host: '127.0.0.1', port, path: '/state', method: 'POST', timeout: LOOKS },
        headers: { origin, authorization: `Bearer ${key}` },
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
    asked.end();
  });
}

/** Takes the door, or waits beside the copy that has it, to take it over as that one goes. */
async function start(): Promise<void> {
  const [first] = keeper.pairs;
  if (first === undefined) return;
  for (;;) {
    let isBeside = false;
    for (const port of PORTS) {
      if (await open(port)) return;
      isBeside = await isOurs(port, first);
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
