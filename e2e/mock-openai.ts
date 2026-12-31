import type { IncomingMessage } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { MockAuthServer } from '../src/ai/chatgpt/mock-auth-server';
import { throwawayTls } from './tls';

/*
 * Stand-ins for auth.openai.com (the mock auth server) and api.openai.com (the Responses API on a
 * ChatGPT plan), served over HTTPS on one local port, for a browser that resolves both hostnames
 * there (`--host-resolver-rules`). Playwright's request routing can miss the first navigation of a
 * tab an extension opens, and then the sign-in would reach the real OpenAI; at the network layer,
 * every request from every page and tab is caught.
 */

export interface MockOpenAi {
  server: MockAuthServer;
  /** The bodies of the requests made to the Responses API, in order. */
  responses: Record<string, unknown>[];
  /** Chromium flags that send both hosts here and accept the throwaway certificate. */
  browserArgs: string[];
  close(): Promise<void>;
}

/** What the plan's model answers, and the model list it shows. */
export const ANSWER = 'Hello from your plan.';
const MODELS = [
  { slug: 'gpt-sol', display_name: 'GPT Sol', visibility: 'list' },
  { slug: 'gpt-luna', display_name: 'GPT Luna', visibility: 'list' },
];

export async function startMockOpenAi(): Promise<MockOpenAi> {
  const tls = await throwawayTls('openai.com');
  const server = new MockAuthServer();
  const responses: Record<string, unknown>[] = [];
  const https = createServer({ key: tls.key, cert: tls.cert }, (request, response) => {
    const reply =
      request.headers.host === 'api.openai.com'
        ? answerApi(server, request, responses)
        : answerAuth(server, request);
    void reply.then(
      ({ status, headers, body }) => {
        response.writeHead(status, headers).end(body);
      },
      (error: unknown) => {
        // A request fillfree should never send: the test that caused it fails on the 500.
        response.writeHead(500).end(String(error));
      },
    );
  });
  await new Promise<void>((resolve) => https.listen(0, '127.0.0.1', resolve));
  const { port } = https.address() as AddressInfo;
  const here = `127.0.0.1:${String(port)}`;
  return {
    server,
    responses,
    browserArgs: [
      `--host-resolver-rules=MAP auth.openai.com ${here}, MAP api.openai.com ${here}`,
      '--ignore-certificate-errors',
    ],
    close: async () => {
      await new Promise((resolve) => https.close(resolve));
      await tls.remove();
    },
  };
}

interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string | Buffer;
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

/** OpenAI's page plays the person and redirects; every other request goes to the mock's fetch. */
async function answerAuth(server: MockAuthServer, request: IncomingMessage): Promise<Reply> {
  const url = `https://auth.openai.com${request.url ?? '/'}`;
  if (url.startsWith('https://auth.openai.com/api/accounts/authorize?')) {
    if (server.person.waits === true) {
      const page = '<!doctype html><title>OpenAI</title><p>sign in to OpenAI</p>';
      return { status: 200, headers: { 'content-type': 'text/html' }, body: page };
    }
    return { status: 302, headers: { location: server.signIn(url) }, body: '' };
  }
  if (url === 'https://auth.openai.com/favicon.ico') return { status: 404, headers: {}, body: '' };
  const body = await bodyOf(request);
  const reply = await server.fetch(url, {
    method: request.method ?? 'GET',
    headers: { 'content-type': request.headers['content-type'] ?? '' },
    ...(body === '' ? {} : { body }),
  });
  return {
    status: reply.status,
    headers: Object.fromEntries(reply.headers),
    body: Buffer.from(await reply.arrayBuffer()),
  };
}

/**
 * The Responses API and the model list, on a ChatGPT plan: they take only access tokens the mock
 * auth server issued and still honours, and every answer streams.
 */
async function answerApi(
  server: MockAuthServer,
  request: IncomingMessage,
  responses: Record<string, unknown>[],
): Promise<Reply> {
  const token = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
  if (!server.acceptsAccessToken(token)) {
    const error = { error: { code: 'invalid_token', message: 'The token was refused.' } };
    return {
      status: 401,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(error),
    };
  }
  if (request.method === 'GET' && request.url === '/v1/models') {
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ models: MODELS }),
    };
  }
  if (request.method !== 'POST' || request.url !== '/v1/responses') {
    throw new Error(`The mock API expected the Responses API, not ${String(request.url)}.`);
  }
  const body = JSON.parse(await bodyOf(request)) as Record<string, unknown>;
  responses.push(body);
  const events = [
    { type: 'response.output_text.delta', delta: ANSWER },
    {
      type: 'response.completed',
      response: {
        model: body['model'],
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: ANSWER }] }],
      },
    },
  ];
  return {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
    body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
  };
}
