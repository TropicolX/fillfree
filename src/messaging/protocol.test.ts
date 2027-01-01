import { describe, expect, it, vi } from 'vitest';
import { z, ZodError } from 'zod';
import { REDACTED } from '../lib/redact';
import {
  createClient,
  createListener,
  MessageError,
  type Handlers,
  type Sender,
  type Transport,
} from './protocol';

const EXTENSION_ID = 'fillfree-extension-id';
const ME: Sender = {
  id: EXTENSION_ID,
  url: 'chrome-extension://fillfree-extension-id/sidepanel.html',
};

const contract = {
  fitScore: {
    request: z.object({ jobId: z.string().min(1) }),
    response: z.object({ score: z.number().int().min(0).max(100) }),
  },
};

/** What Chrome makes of a message, or of its answer, on the way. */
const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** Delivers like the browser does: to each listener in turn, and the first reply wins. */
function memoryTransport(
  listeners: ReturnType<typeof createListener>[],
  sender: Sender = ME,
): Transport {
  return (envelope) =>
    new Promise((resolve) => {
      const answer = (reply: unknown) => {
        resolve(sent(reply));
      };
      const willReply = listeners.map((listener) => listener(sent(envelope), sender, answer));
      if (!willReply.includes(true)) resolve(undefined);
    });
}

function setup(handlers: Handlers<typeof contract>, sender: Sender = ME) {
  const listener = createListener(contract, handlers, EXTENSION_ID);
  return { listener, send: createClient(contract, memoryTransport([listener], sender)) };
}

describe('messaging', () => {
  it('delivers a valid request and returns the validated reply', async () => {
    const { send } = setup({ fitScore: ({ jobId }) => ({ score: jobId === 'j1' ? 82 : 0 }) });
    await expect(send('fitScore', { jobId: 'j1' })).resolves.toEqual({ score: 82 });
  });

  it('hears an answer of nothing, which isn’t the same as no answer', async () => {
    const news = { changed: { request: z.object({}), response: z.undefined() } };
    const heard = vi.fn(() => undefined);
    const listener = createListener(news, { changed: heard }, EXTENSION_ID);
    const send = createClient(news, memoryTransport([listener]));
    await expect(send('changed', {})).resolves.toBeUndefined();
    expect(heard).toHaveBeenCalledOnce();
  });

  it('refuses a bad request before it leaves the sender', async () => {
    const handler = vi.fn(() => ({ score: 1 }));
    const { send } = setup({ fitScore: handler });
    await expect(send('fitScore', { jobId: '' })).rejects.toBeInstanceOf(ZodError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects a handler reply that breaks the contract', async () => {
    const { send } = setup({ fitScore: () => ({ score: 140 }) });
    await expect(send('fitScore', { jobId: 'j1' })).rejects.toMatchObject({
      name: 'MessageError',
      remoteName: 'ZodError',
    });
  });

  it('passes a handler error back by name, with secrets removed', async () => {
    const { send } = setup({
      fitScore: () => {
        throw new TypeError('provider said no to sk-test-not-a-real-key-0000000042');
      },
    });
    const error: unknown = await send('fitScore', { jobId: 'j1' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MessageError);
    expect(error).toMatchObject({
      remoteName: 'TypeError',
      message: `provider said no to ${REDACTED}`,
    });
  });

  it('ignores messages from other extensions and pages', async () => {
    const handler = vi.fn(() => ({ score: 1 }));
    const { send } = setup({ fitScore: handler }, { id: 'someone-else' });
    await expect(send('fitScore', { jobId: 'j1' })).rejects.toMatchObject({
      remoteName: 'NoReceiver',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('stays out of the way of messages another context answers', () => {
    const { listener } = setup({ fitScore: () => ({ score: 1 }) });
    const reply = vi.fn();
    expect(listener({ fillfree: 1, type: 'snapshotPage', payload: {} }, ME, reply)).toBeUndefined();
    expect(listener({ type: 'fitScore', payload: { jobId: 'j1' } }, ME, reply)).toBeUndefined();
    expect(reply).not.toHaveBeenCalled();
  });

  it('says clearly when nothing answered', async () => {
    const send = createClient(contract, () => Promise.resolve(undefined));
    await expect(send('fitScore', { jobId: 'j1' })).rejects.toThrow(/Nothing answered fitScore/);
  });
});

describe('addressing one listener among several', () => {
  /** Two frames of one tab, each answering with a score of its own, and what each was asked. */
  function frames() {
    const asked: string[] = [];
    const frame = (name: string | undefined, score: number) =>
      createListener(
        contract,
        {
          fitScore: () => {
            asked.push(name ?? 'unnamed');
            return { score };
          },
        },
        EXTENSION_ID,
        name,
      );
    const listeners = [frame('top', 1), frame('embedded', 2)];
    return { asked, listeners, transport: memoryTransport(listeners), frame };
  }

  it('reaches only the listener a message is for', async () => {
    const { asked, transport } = frames();
    const send = createClient(contract, transport, { to: 'embedded' });

    expect(await send('fitScore', { jobId: 'j1' })).toEqual({ score: 2 });
    expect(asked).toEqual(['embedded']);
  });

  it('reaches every listener but the ones left out', async () => {
    const { asked, transport } = frames();

    const others = createClient(contract, transport, { notTo: ['top'] });
    expect(await others('fitScore', { jobId: 'j1' })).toEqual({ score: 2 });
    expect(asked).toEqual(['embedded']);
    // With every listener left out, nobody answers, and the sender hears that at once.
    const nobody = createClient(contract, transport, { notTo: ['top', 'embedded'] });
    await expect(nobody('fitScore', { jobId: 'j1' })).rejects.toMatchObject({
      remoteName: 'NoReceiver',
    });
    expect(asked).toEqual(['embedded']);
  });

  it('says at once that a message isn’t for it, before any handler runs', () => {
    const { asked, listeners } = frames();
    const [top] = listeners;
    const reply = vi.fn();
    const forOther = { fillfree: 1, type: 'fitScore', payload: { jobId: 'j1' }, to: 'embedded' };

    expect(top?.(forOther, ME, reply)).toBeUndefined();
    expect(top?.({ ...forOther, to: undefined, notTo: ['top'] }, ME, reply)).toBeUndefined();
    expect(asked).toEqual([]);
    expect(reply).not.toHaveBeenCalled();
  });

  it('a message for nobody in particular reaches them all, and a listener with no name takes no addressed one', async () => {
    const { asked, transport, frame } = frames();
    await createClient(contract, transport)('fitScore', { jobId: 'j1' });
    expect(asked).toEqual(['top', 'embedded']);

    const unnamed = frame(undefined, 3);
    const reply = vi.fn();
    const addressed = { fillfree: 1, type: 'fitScore', payload: { jobId: 'j1' }, to: 'top' };
    expect(unnamed(addressed, ME, reply)).toBeUndefined();
    // Left out by name means nothing to a listener with none: it still answers.
    expect(unnamed({ ...addressed, to: undefined, notTo: ['top'] }, ME, reply)).toBe(true);
  });
});

describe('schemas with transforms', () => {
  const transforming = {
    measure: {
      // The wire carries input shapes; each side parses exactly once into what it uses.
      request: z.object({ text: z.string() }).transform(({ text }) => text.length),
      response: z.number().transform((length) => `${length} characters`),
    },
  };

  it('parses each schema once, on the side that uses the output', async () => {
    const received: unknown[] = [];
    const listener = createListener(
      transforming,
      {
        measure: (length) => {
          received.push(length);
          return length;
        },
      },
      EXTENSION_ID,
    );
    const send = createClient(
      transforming,
      (envelope) =>
        new Promise((resolve) => {
          listener(envelope, ME, resolve);
        }),
    );
    await expect(send('measure', { text: 'Fernway' })).resolves.toBe('7 characters');
    expect(received).toEqual([7]);
  });
});
