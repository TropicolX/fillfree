import { describe, expect, it, vi } from 'vitest';
import { chatGptProvider } from './provider';

const streamed = (text: string) =>
  new Response(
    [
      { type: 'response.output_text.delta', delta: text },
      {
        type: 'response.completed',
        response: {
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
        },
      },
    ]
      .map((event) => `data: ${JSON.stringify(event)}\n\n`)
      .join(''),
  );

describe('the ChatGPT provider', () => {
  it('takes each token from the account, and has it refresh one OpenAI refused', async () => {
    const account = {
      accessToken: vi.fn((rejected?: string) =>
        Promise.resolve(rejected === undefined ? 'token-1' : 'token-2'),
      ),
    };
    const replies = [new Response(null, { status: 401 }), streamed('Hello.')];
    const sentWith: (string | null)[] = [];
    const send: typeof fetch = (_input, init) => {
      sentWith.push(new Headers(init?.headers).get('authorization'));
      return Promise.resolve(replies.shift() ?? new Response(null, { status: 500 }));
    };
    const provider = chatGptProvider(
      account,
      {
        id: 'chatgpt',
        model: 'gpt-sol',
        capabilities: { strong: true, structured: true, streaming: true, contextTokens: 400_000 },
      },
      send,
    );

    await expect(
      provider.text({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).resolves.toMatchObject({ text: 'Hello.' });

    expect(account.accessToken.mock.calls).toEqual([[undefined], ['token-1']]);
    expect(sentWith).toEqual(['Bearer token-1', 'Bearer token-2']);
    expect(provider.ref).toEqual({ kind: 'chatgpt' });
  });
});
