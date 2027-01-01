import { z } from 'zod';
import { redactText } from '../lib/redact';

/** One message: what the sender passes and what the receiver answers. */
export interface MessageDef {
  request: z.ZodType;
  response: z.ZodType;
}

/**
 * A set of messages one context answers, such as the background's or a content script's. Values
 * travel in their schemas' input shapes, which must survive JSON (Chrome serializes messages).
 */
export type Contract = Record<string, MessageDef>;

export type RequestOf<C extends Contract, K extends keyof C> = z.input<C[K]['request']>;
export type ResponseOf<C extends Contract, K extends keyof C> = z.output<C[K]['response']>;

/** Who sent a message. Content scripts have a tab and a frame; extension pages don't. */
export interface Sender {
  id?: string;
  url?: string;
  /** The tab it came from: its address only where the browser lets fillfree see it. */
  tab?: { id?: number; url?: string };
  frameId?: number;
}

export type Handlers<C extends Contract> = {
  [K in keyof C]: (
    payload: z.output<C[K]['request']>,
    sender: Sender,
  ) => z.input<C[K]['response']> | Promise<z.input<C[K]['response']>>;
};

/**
 * The wire format. `fillfree: 1` marks fillfree's own messages so anything else is ignored. A
 * message can be for one listener, by the name it listens under (`to`), or for every listener
 * but some (`notTo`): a tab's frames each have a listener, and one message reaches them all.
 */
const Envelope = z.object({
  fillfree: z.literal(1),
  type: z.string(),
  payload: z.unknown(),
  to: z.string().optional(),
  notTo: z.array(z.string()).optional(),
});

/** Who a message is for, among the listeners it reaches: one by name, or all but some. */
export interface Address {
  to?: string;
  notTo?: readonly string[];
}

const Reply = z.discriminatedUnion('ok', [
  // An answer of nothing has no `value` by the time it's here: Chrome sends messages as JSON.
  z.object({ ok: z.literal(true), value: z.unknown().optional() }),
  z.object({ ok: z.literal(false), error: z.object({ name: z.string(), message: z.string() }) }),
]);

/** The receiver failed, refused the message, or wasn't there. `remoteName` is its error's name. */
export class MessageError extends Error {
  override name = 'MessageError';
  constructor(
    readonly remoteName: string,
    message: string,
  ) {
    super(message);
  }
}

/** Delivers an envelope and resolves with whatever the receiver answered (undefined if nobody did). */
export type Transport = (envelope: unknown) => Promise<unknown>;

/**
 * A typed `send` for `contract`: validates the request before sending and the reply after. With an
 * `address`, every message it sends is for the listeners that address names.
 */
export function createClient<C extends Contract>(
  contract: C,
  transport: Transport,
  address: Address = {},
) {
  return async function send<K extends keyof C & string>(
    type: K,
    payload: RequestOf<C, K>,
  ): Promise<ResponseOf<C, K>> {
    const def = contract[type];
    if (!def) throw new MessageError('UnknownMessage', `No message called ${type}`);
    // Check the request here so a mistake fails at the sender, but send it as given: the receiver
    // parses it into what its handler uses. Each schema is parsed once, from its input shape.
    def.request.parse(payload);
    const raw = await transport({ fillfree: 1, type, payload, ...address });
    const reply = Reply.safeParse(raw);
    if (!reply.success) {
      throw new MessageError(
        'NoReceiver',
        `Nothing answered ${type}. Is that part of fillfree open?`,
      );
    }
    if (!reply.data.ok) throw new MessageError(reply.data.error.name, reply.data.error.message);
    return def.response.parse(reply.data.value) as ResponseOf<C, K>;
  };
}

type SendResponse = (reply: z.input<typeof Reply>) => void;

/**
 * A `runtime.onMessage` listener that answers `contract`'s messages from this extension and ignores
 * everything else, because other contexts may answer those. Returns true when it will reply, which
 * keeps the channel open for the asynchronous answer. Under a `name`, it also leaves alone a
 * message addressed to another listener, or to every listener but it; with no name, it answers
 * only messages addressed to nobody in particular. It says so at once, not after its handler, so
 * the browser knows straight away who will answer, and "nobody" comes back without a wait.
 */
export function createListener<C extends Contract>(
  contract: C,
  handlers: Handlers<C>,
  extensionId: string,
  name?: string,
) {
  return (message: unknown, sender: Sender, sendResponse: SendResponse): true | undefined => {
    const envelope = Envelope.safeParse(message);
    if (!envelope.success || sender.id !== extensionId) return undefined;
    const { type, payload, to, notTo } = envelope.data;
    if (to !== undefined && to !== name) return undefined;
    if (name !== undefined && notTo?.includes(name) === true) return undefined;
    const def = Object.hasOwn(contract, type) ? contract[type] : undefined;
    if (!def) return undefined;
    const handle = handlers[type] as (payload: unknown, sender: Sender) => unknown;
    void (async () => {
      try {
        const value = await handle(def.request.parse(payload), sender);
        // Checked here, parsed by the sender: the reply travels in its input shape.
        def.response.parse(value);
        sendResponse({ ok: true, value });
      } catch (error) {
        const name = error instanceof Error ? error.name : 'Error';
        const text = error instanceof Error ? error.message : String(error);
        sendResponse({ ok: false, error: { name, message: redactText(text) } });
      }
    })();
    return true;
  };
}
