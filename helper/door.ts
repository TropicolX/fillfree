import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { START } from './folder.ts';
import type { Ask, Hub } from './hub.ts';
import { DOOR_VERSION } from './ports.ts';
import { proofOf } from './proof.ts';
import { answerSession, MOST_TEXT } from './session.ts';

/** A fillfree that may ask: the extension in one browser, by its own address, with its own key. */
export interface Pair {
  id: string;
  /** The extension's own origin, which its browser puts on everything it sends. */
  origin: string;
  key: string;
}

export interface DoorFacts {
  hub: Hub;
  /** The ones that may ask, as they stand now. */
  pairs: () => readonly Pair[];
  /** What Claude's sessions show, from the folder they're opened in. */
  sessionKey: () => string;
  /** That folder, which fillfree opens Claude in. */
  folder: string;
  /** One of them was turned off in fillfree. */
  onOff: (pair: Pair) => void;
}

/** The words that start a session, alone on their line. */
const STARTS = new RegExp(`^${START}\\s*$`, 'm');

/** The most that's read of one request, in bytes: more than a question may hold in any script. */
const MOST_BYTES = 2_000_000;
/** How long fillfree's own ask stays open, unless it says less. It asks again after, so nothing hangs on one connection. */
const ASK_STAYS = 20_000;

const same = (given: string, wanted: string) => {
  const [a, b] = [Buffer.from(given), Buffer.from(wanted)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** A request that's turned away, with the status it's told. */
class Refused extends Error {
  readonly status: number;
  constructor(status: number) {
    super(String(status));
    this.status = status;
  }
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MOST_BYTES) throw new Refused(413);
    parts.push(part);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
  } catch {
    throw new Refused(400);
  }
}

function askIn(body: unknown): Ask {
  const { id, text, schema } = (body ?? {}) as Partial<Ask>;
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || typeof text !== 'string') {
    throw new Refused(400);
  }
  const shape = schema === undefined ? '' : JSON.stringify(schema);
  if (text.length + shape.length > MOST_TEXT) throw new Refused(413);
  return { id, text, ...(schema !== undefined && { schema }) };
}

/** How long it's to wait for the answer. */
function withinIn(body: unknown): number {
  const { within } = (body ?? {}) as { within?: unknown };
  return typeof within === 'number' && within >= 0 ? Math.min(within, ASK_STAYS) : ASK_STAYS;
}

/** What whoever knocks wants proved: new every time, so an answer is no use a second time. */
function questionIn(body: unknown): string {
  const { question } = (body ?? {}) as { question?: unknown };
  if (typeof question !== 'string' || !/^[\w-]{16,64}$/.test(question)) throw new Refused(400);
  return question;
}

/**
 * The door between fillfree and Claude, on this computer's own address and no other. fillfree comes
 * in with its key from its own extension, Claude's sessions with theirs, and nobody else gets a word:
 * - a page that points a name of its own at 127.0.0.1 still says that name as the host;
 * - a page or another extension says its own origin, which isn't fillfree's;
 * - anything else here needs a key it was never given.
 *
 * It says who it is before it's told a key or a question (`/who`).
 */
export function openDoor({ hub, pairs, sessionKey, folder, onOff }: DoorFacts): Server {
  const pairOf = (origin: string | undefined): Pair => {
    const pair = pairs().find((each) => each.origin === origin);
    if (pair === undefined) throw new Refused(403);
    return pair;
  };
  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { host, origin, authorization = '' } = request.headers;
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    if (host !== `127.0.0.1:${String(port)}`) throw new Refused(403);
    const key = authorization.replace(/^Bearer /, '');
    const reply = (value: unknown) => {
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify(value));
    };

    if (request.url === '/who') {
      if (request.method !== 'POST') throw new Refused(405);
      // fillfree is shown its own key is known here; another copy of this program, the sessions'.
      const known = origin === undefined ? sessionKey() : pairOf(origin).key;
      reply({ proof: await proofOf(known, port, questionIn(await bodyOf(request))) });
      return;
    }

    if (request.url === '/session' || request.url === '/start') {
      // A browser says where a request is from; Claude Code has nowhere to say it's from.
      if (origin !== undefined) throw new Refused(403);
      if (!same(key, sessionKey())) throw new Refused(401);
      const session = request.headers['mcp-session-id'];
      const sessionId = typeof session === 'string' ? session : undefined;
      if (request.url === '/session' && request.method === 'DELETE') {
        if (sessionId !== undefined) hub.left(sessionId);
        response.writeHead(204).end();
        return;
      }
      if (request.method !== 'POST') throw new Refused(405);
      const body = await bodyOf(request);
      if (request.url === '/session') await answerSession(hub, body, sessionId, response);
      else reply(startIn(hub, body));
      return;
    }

    if (request.method !== 'POST') throw new Refused(405);
    const pair = pairOf(origin);
    if (!same(key, pair.key)) throw new Refused(401);
    const body = await bodyOf(request);
    switch (request.url ?? '') {
      case '/state':
        reply({ version: DOOR_VERSION, standing: hub.standing(), folder });
        return;
      case '/ask': {
        const gone = new AbortController();
        response.on('close', () => {
          gone.abort();
        });
        const got = await hub.ask(askIn(body), withinIn(body), gone.signal);
        if (!gone.signal.aborted) reply(got ?? { is: 'open', standing: hub.standing() });
        return;
      }
      case '/cancel':
        hub.cancel(askIn({ text: '', ...(body as object) }).id);
        reply({});
        return;
      case '/off':
        onOff(pair);
        reply({});
        return;
      default:
        throw new Refused(404);
    }
  }

  const server = createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.writeHead(error instanceof Refused ? error.status : 500).end();
    });
  });
  // A wait for the next question lasts as long as it lasts.
  server.timeout = 0;
  return server;
}

/**
 * Whether a session that's about to start is needed, asked by the folder's own rules before Claude
 * is. Anything else the person writes in the folder goes through.
 */
function startIn(hub: Hub, body: unknown): object {
  const { prompt } = (body ?? {}) as { prompt?: unknown };
  // A scheduled start has its words in a tag of its own.
  return typeof prompt === 'string' && STARTS.test(prompt) && hub.isOneTooMany()
    ? {
        decision: 'block',
        reason: 'fillfree is being answered in another session already, so you can close this one.',
      }
    : {};
}
