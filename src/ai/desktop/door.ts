import type { Pair } from '../../../helper/door';
import type { Answer, Ask, Standing } from '../../../helper/hub';
import { DOOR_VERSION, PORTS } from '../../../helper/ports';
import { proofOf } from '../../../helper/proof';
import { ProviderError } from '../errors';
import { randomToken } from '../pkce';

/** What fillfree finds as it knocks: how Claude stands, or why there's nobody to ask. */
export type Found =
  /** `folder` is where Claude is to be opened, on this computer. */
  { is: 'there'; standing: Standing; folder: string } | Missing;

export type Missing =
  /** Nothing's at the door: Claude isn't open, or fillfree isn't in it any more. */
  | { is: 'closed' }
  /** The helper is there, and this fillfree was turned off or another file took its place. */
  | { is: 'refused' }
  /** The helper is there, from before what's said between the two changed. */
  | { is: 'older' };

/** What came of asking: the answer, or how Claude stands while there's none. */
export type Asked = Answer | { is: 'open'; standing: Standing } | Missing;

/** A door on this computer answers at once, so one that hasn't by now isn't the helper's. */
const KNOCKS_FOR = 1500;
/** How much longer than it was told to wait an ask may take before its connection is given up. */
const LATE = 10_000;

interface State {
  version: number;
  standing: Standing;
  folder: string;
}

const isState = (value: object): value is State => {
  const { version, standing, folder } = value as Partial<State>;
  return typeof version === 'number' && typeof standing === 'string' && typeof folder === 'string';
};

/** What was answered, where that's anything to read. */
const said = async (response: Response | undefined): Promise<object> => {
  const value: unknown =
    response?.ok === true ? await response.json().catch(() => undefined) : undefined;
  return typeof value === 'object' && value !== null ? value : {};
};

/**
 * fillfree's side of the helper's door (`helper/door.ts`): which of its places it's at, and what's
 * said there. Any program on the computer can have one of those places, so the key and the person's
 * words go only where the helper has just shown that it knows the key.
 */
export class Door {
  /** Where the helper was last found. */
  private port: number | undefined;
  constructor(
    private readonly key: Pair['key'],
    /** Injected in tests. */
    private readonly send: typeof fetch = (...given) => fetch(...given),
    private readonly ports: readonly number[] = PORTS,
  ) {}

  /** How Claude stands, looked for where it was last, then everywhere it may be. */
  async state(signal?: AbortSignal): Promise<Found> {
    const last = this.port;
    const places = [
      ...(last === undefined ? [] : [last]),
      ...this.ports.filter((port) => port !== last),
    ];
    let missing: Missing = { is: 'closed' };
    for (const port of places) {
      const found = await this.knock(port, signal);
      if (found.is === 'there') {
        this.port = port;
        return found;
      }
      // Said by the helper itself, where a later place has nobody.
      if (found.is !== 'closed') missing = found;
    }
    this.port = undefined;
    return missing;
  }

  /** Asks, and waits up to `within` for the answer. The same id asked again is the same question. */
  async ask(ask: Ask, within: number, signal?: AbortSignal): Promise<Asked> {
    const found = await this.state(signal);
    if (found.is !== 'there') return found;
    const answered = await this.post('/ask', { ...ask, within }, within + LATE, { signal });
    if (answered?.ok === true) return (await answered.json()) as Asked;
    if (answered?.status === 413) {
      throw new ProviderError('too-large', 'More than Claude can be handed at once.');
    }
    // Gone in the middle of it, or another copy has the door now: looked for again the next time.
    return { is: 'closed' };
  }

  /** The person stopped it: an answer that comes after is dropped. */
  async cancel(id: string): Promise<void> {
    await this.post('/cancel', { id }, KNOCKS_FOR);
  }

  private async knock(port: number, signal?: AbortSignal): Promise<Found> {
    const question = randomToken();
    const shown = await this.post('/who', { question }, KNOCKS_FOR, {
      port,
      signal,
      isTold: false,
    });
    // It says it knows no key for this address.
    if (shown?.status === 403) return { is: 'refused' };
    const { proof } = (await said(shown)) as { proof?: unknown };
    if (typeof proof !== 'string') return { is: 'closed' };
    if (proof !== (await proofOf(this.key, port, question))) return { is: 'refused' };
    const state = await said(await this.post('/state', {}, KNOCKS_FOR, { port, signal }));
    if (!isState(state)) return { is: 'closed' };
    if (state.version !== DOOR_VERSION) return { is: 'older' };
    return { is: 'there', standing: state.standing, folder: state.folder };
  }

  /** The answer, or nothing where there's nobody, or nobody answered in `most`. */
  private async post(
    path: string,
    body: object,
    most: number,
    {
      port = this.port,
      signal,
      isTold = true,
    }: {
      port?: number | undefined;
      signal?: AbortSignal | undefined;
      /** Whether it's told the key. */
      isTold?: boolean;
    } = {},
  ): Promise<Response | undefined> {
    if (port === undefined) return undefined;
    const late = AbortSignal.timeout(most);
    try {
      return await this.send(`http://127.0.0.1:${String(port)}${path}`, {
        method: 'POST',
        headers: isTold ? { authorization: `Bearer ${this.key}` } : {},
        body: JSON.stringify(body),
        signal: signal === undefined ? late : AbortSignal.any([signal, late]),
      });
    } catch {
      return undefined;
    }
  }
}
