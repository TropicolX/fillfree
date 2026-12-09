import { describe, expect, it } from 'vitest';
import { anthropic } from './anthropic';

/*
 * Web search through the user's own Anthropic key, against a stand-in for
 * Anthropic's API that answers in the shapes its web search docs give.
 */

const KEY = 'sk-ant-test-not-a-real-key';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records each request and answers with the next response, as Anthropic's API would. */
function api(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  const fakeFetch: typeof fetch = (input, init) => {
    sent.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      // The SDK always sends a JSON string.
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<
        string,
        unknown
      >,
    });
    const next = responses.shift();
    if (!next) return Promise.reject(new Error('no response scripted'));
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { sent, fakeFetch };
}

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { ...init, headers });
}

const message = (text: string, extra: Record<string, unknown> = {}) =>
  json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: 40,
      output_tokens: 6,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 10,
    },
    ...extra,
  });

describe('searching the web through the Anthropic adapter', () => {
  const POSTING = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
  const CAREERS = 'https://northwind.example/careers';
  const found = (url: string, title: string) => ({
    type: 'web_search_result',
    url,
    title,
    encrypted_content: 'not-read',
    page_age: null,
  });
  const searched = (id: string, results: unknown) => [
    {
      type: 'server_tool_use',
      id,
      name: 'web_search',
      input: { query: 'Northwind harbour pilot' },
    },
    { type: 'web_search_tool_result', tool_use_id: id, content: results },
  ];
  const usage = (searches: number) => ({
    input_tokens: 900,
    output_tokens: 30,
    server_tool_use: { web_search_requests: searches },
  });
  const find = {
    messages: [{ role: 'user' as const, content: 'Where is it posted?' }],
    maxSearches: 3,
  };

  it('searches with the basic search tool, and gives every page it found or cites once, with what it quotes', async () => {
    const { sent, fakeFetch } = api(
      message('', {
        content: [
          ...searched('srvtoolu_1', [found(POSTING, 'Harbour Pilot'), found(CAREERS, 'Careers')]),
          {
            type: 'text',
            text: 'It is posted on Greenhouse.',
            citations: [
              {
                type: 'web_search_result_location',
                url: POSTING,
                title: 'Harbour Pilot',
                cited_text: 'Harbour Pilot, Northwind',
                encrypted_index: 'not-read',
              },
              {
                type: 'web_search_result_location',
                url: POSTING,
                title: 'Harbour Pilot',
                cited_text: 'We crew the night crossings.',
                encrypted_index: 'not-read',
              },
            ],
          },
          {
            type: 'text',
            text: ' Its careers page says so too.',
            citations: [
              // A citation's title may be null, as the SDK types it: its words still count.
              {
                type: 'web_search_result_location',
                url: CAREERS,
                title: null,
                cited_text: 'Northwind is hiring a harbour pilot.',
                encrypted_index: 'not-read',
              },
              {
                type: 'web_search_result_location',
                url: POSTING,
                title: 'Harbour Pilot',
                cited_text: 'Harbour Pilot, Northwind',
                encrypted_index: 'not-read',
              },
            ],
          },
        ],
        usage: usage(1),
      }),
    );
    // Built as settings build it, from the capabilities the connection was saved with.
    const saved = { strong: true, structured: true, streaming: true, contextTokens: 200_000 };
    const claude = anthropic({ id: 'claude', apiKey: KEY, capabilities: saved, fetch: fakeFetch });

    expect(claude.capabilities).toEqual({ ...saved, webSearch: { perSearch: 0.01, quotes: true } });
    const answer = await claude.search?.(find);

    expect(sent[0]?.body['tools']).toEqual([
      { type: 'web_search_20250305', name: 'web_search', max_uses: 3 },
    ]);
    expect(answer).toMatchObject({
      text: 'It is posted on Greenhouse. Its careers page says so too.',
      sources: [
        { url: POSTING, title: 'Harbour Pilot' },
        { url: CAREERS, title: 'Careers' },
      ],
      quoted: [
        {
          url: POSTING,
          title: 'Harbour Pilot',
          words: ['Harbour Pilot, Northwind', 'We crew the night crossings.'],
        },
        { url: CAREERS, title: '', words: ['Northwind is hiring a harbour pilot.'] },
      ],
      searches: 1,
      usage: { inputTokens: 900, outputTokens: 30 },
    });
  });

  it('sends a paused turn back as it is, and the search carries on', async () => {
    const paused = searched('srvtoolu_1', [found(CAREERS, 'Careers')]);
    const { sent, fakeFetch } = api(
      message('', { content: paused, stop_reason: 'pause_turn', usage: usage(1) }),
      message('', {
        content: [
          ...searched('srvtoolu_2', [found(POSTING, 'Harbour Pilot')]),
          { type: 'text', text: 'Found it.' },
        ],
        usage: usage(1),
      }),
    );

    const answer = await anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).search?.(find);

    expect(sent[1]?.body['messages']).toEqual([
      { role: 'user', content: 'Where is it posted?' },
      { role: 'assistant', content: paused },
    ]);
    // Only the searches left: three, less the one already run.
    expect(sent[1]?.body['tools']).toEqual([
      { type: 'web_search_20250305', name: 'web_search', max_uses: 2 },
    ]);
    expect(answer).toMatchObject({
      text: 'Found it.',
      sources: [
        { url: CAREERS, title: 'Careers' },
        { url: POSTING, title: 'Harbour Pilot' },
      ],
      searches: 2,
    });
  });

  it('sends no paused turn back once every search it may run has run', async () => {
    const { sent, fakeFetch } = api(
      message('', {
        content: searched('srvtoolu_1', [found(CAREERS, 'Careers')]),
        stop_reason: 'pause_turn',
        usage: usage(3),
      }),
    );

    const answer = await anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch }).search?.(find);

    expect(sent).toHaveLength(1);
    expect(answer).toMatchObject({ sources: [{ url: CAREERS, title: 'Careers' }], searches: 3 });
  });

  it('says a search that found nothing failed, by its own error, and one with no results didn’t', async () => {
    const failed = (code: string) =>
      message('', {
        content: searched('srvtoolu_1', { type: 'web_search_tool_result_error', error_code: code }),
        usage: usage(0),
      });
    const { fakeFetch } = api(
      failed('too_many_requests'),
      failed('unavailable'),
      message('', {
        content: [...searched('srvtoolu_1', []), { type: 'text', text: 'Nothing.' }],
        usage: usage(1),
      }),
    );
    const claude = anthropic({ id: 'claude', apiKey: KEY, fetch: fakeFetch });

    await expect(claude.search?.(find)).rejects.toMatchObject({ kind: 'rate-limit' });
    await expect(claude.search?.(find)).rejects.toMatchObject({ kind: 'overloaded' });
    await expect(claude.search?.(find)).resolves.toMatchObject({ sources: [], searches: 1 });
  });
});
