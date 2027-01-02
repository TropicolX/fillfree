import { describe, expect, it } from 'vitest';
import type { Connection } from '../connection';
import { DEFAULT_CAPABILITIES } from '../connections';
import { SignInError } from './authorize';
import { chatGptConnection, connectChatGpt } from './connect';

const SAM = { subject: 'user-sam', email: 'sam@example.com' };

/** A model's answer to the test request, streamed as the Responses API does on a plan. */
const answered = (model: string) =>
  new Response(
    [
      { type: 'response.output_text.delta', delta: 'ready' },
      {
        type: 'response.completed',
        response: {
          model,
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'ready' }] }],
        },
      },
    ]
      .map((event) => `data: ${JSON.stringify(event)}\n\n`)
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );

/**
 * OpenAI's API on a plan: the models it lists, and each model's answer to the test request: its
 * status and OpenAI's code when it refuses. Records the order of what happened.
 */
function setUp(
  models: string[],
  refusals: Readonly<Record<string, { status: number; code?: string }>> = {},
  signIn: () => Promise<typeof SAM> = () => Promise.resolve(SAM),
  before: Connection[] = [],
) {
  const happened: string[] = [];
  const saved: Connection[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/v1/models')) {
      happened.push('listed models');
      return Promise.resolve(
        Response.json({
          models: models.map((slug) => ({ slug, display_name: slug, visibility: 'list' })),
        }),
      );
    }
    const { model } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
      model: string;
    };
    happened.push(`tried ${model}`);
    const refusal = refusals[model];
    return Promise.resolve(
      refusal === undefined
        ? answered(model)
        : Response.json(
            { error: { message: 'refused', ...(refusal.code ? { code: refusal.code } : {}) } },
            { status: refusal.status },
          ),
    );
  };
  const account = {
    signIn: () =>
      signIn().then((identity) => {
        happened.push('signed in');
        return identity;
      }),
    accessToken: () => Promise.resolve('plan-token-not-real'),
  };
  const connections = {
    list: () => Promise.resolve(before),
    save: (connection: Connection) => {
      saved.push(connection);
      return Promise.resolve();
    },
  };
  return { happened, saved, fetch, account, connections };
}

describe('connecting a ChatGPT plan', () => {
  it("signs in, then saves the plan's first model that answers, and says who signed in", async () => {
    const { happened, saved, fetch, account, connections } = setUp(['gpt-sol', 'gpt-luna']);
    const told: string[] = [];

    const { connection, waits } = await connectChatGpt(account, {
      connections,
      fetch,
      onSignedIn: ({ email }) => told.push(`signed in as ${String(email)}`),
    });

    expect(waits).toBeUndefined();
    expect(connection).toMatchObject({ id: 'chatgpt', kind: 'chatgpt', model: 'gpt-sol' });
    expect(saved).toEqual([connection]);
    expect(told).toEqual(['signed in as sam@example.com']);
    expect(happened).toEqual(['signed in', 'listed models', 'tried gpt-sol']);
  });

  it('moves past a model the plan refuses to the next', async () => {
    const past = setUp(['gpt-sol', 'gpt-luna'], { 'gpt-sol': { status: 404 } });
    await expect(
      connectChatGpt(past.account, { connections: past.connections, fetch: past.fetch }),
    ).resolves.toMatchObject({ connection: { model: 'gpt-luna' } });
    expect(past.happened.filter((step) => step.startsWith('tried'))).toEqual([
      'tried gpt-sol',
      'tried gpt-luna',
    ]);
  });

  it('keeps the sign-in where the plan’s usage is used up, and says so, trying no other model', async () => {
    // OpenAI's code for it: no other model on the plan would answer.
    const usedUp = setUp(['gpt-sol', 'gpt-luna'], {
      'gpt-sol': { status: 429, code: 'subscription_sharing_usage_limit_exceeded' },
    });
    await expect(
      connectChatGpt(usedUp.account, { connections: usedUp.connections, fetch: usedUp.fetch }),
    ).resolves.toMatchObject({ connection: { model: 'gpt-sol' }, waits: { kind: 'quota' } });
    expect(usedUp.happened.filter((step) => step.startsWith('tried'))).toEqual(['tried gpt-sol']);
    expect(usedUp.saved).toMatchObject([{ id: 'chatgpt', model: 'gpt-sol' }]);
  });

  it('says each part as it starts, and can try again without signing in again', async () => {
    const { happened, saved, fetch, account, connections } = setUp(['gpt-sol']);
    const options = {
      connections,
      fetch,
      onSignedIn: () => happened.push('said: signed in'),
      onTrying: () => happened.push('said: trying'),
    };
    await connectChatGpt(account, options);
    expect(happened).toEqual([
      ...['signed in', 'said: signed in', 'listed models', 'said: trying', 'tried gpt-sol'],
    ]);

    happened.length = 0;
    await chatGptConnection(account, options);
    expect(happened).toEqual(['listed models', 'said: trying', 'tried gpt-sol']);
    expect(saved).toHaveLength(2);
  });

  it('signing in again, tries the model they had first, while the plan still has it', async () => {
    const had = (id: string, model: string): Connection => ({
      ...{ id, kind: 'chatgpt', model },
      capabilities: DEFAULT_CAPABILITIES.chatgpt,
    });
    const again = async (before: Connection[]) => {
      const { happened, fetch, account, connections } = setUp(
        ['gpt-sol', 'gpt-luna', 'gpt-terra', 'gpt-lark'],
        { 'gpt-lark': { status: 404 } },
        undefined,
        before,
      );
      const { connection } = await connectChatGpt(account, { connections, fetch });
      return [connection.model, ...happened.slice(2)];
    };
    expect(await again([had('chatgpt', 'gpt-terra')])).toEqual(['gpt-terra', 'tried gpt-terra']);
    // Gone, or another connection's: the plan's own first.
    expect(await again([had('chatgpt', 'gpt-gone')])).toEqual(['gpt-sol', 'tried gpt-sol']);
    expect(await again([had('other', 'gpt-terra')])).toEqual(['gpt-sol', 'tried gpt-sol']);
    expect(await again([had('chatgpt', 'gpt-lark')])).toEqual([
      ...['gpt-sol', 'tried gpt-lark', 'tried gpt-sol'],
    ]);
  });

  it('says the plan has nothing to use when it lists no models', async () => {
    const { saved, fetch, account, connections } = setUp([]);

    await expect(connectChatGpt(account, { connections, fetch })).rejects.toMatchObject({
      reason: 'no-plan',
    });
    expect(saved).toEqual([]);
  });

  it("lists nothing when the sign-in doesn't finish", async () => {
    const { happened, saved, fetch, account, connections } = setUp(['gpt-sol'], {}, () =>
      Promise.reject(new SignInError('denied', 'The person declined on OpenAI’s page.')),
    );

    await expect(connectChatGpt(account, { connections, fetch })).rejects.toMatchObject({
      reason: 'denied',
    });
    expect(happened).toEqual([]);
    expect(saved).toEqual([]);
  });
});
