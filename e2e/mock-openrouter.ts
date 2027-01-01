import type { IncomingMessage } from 'node:http';
import type { Locator } from '@playwright/test';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { challengeFor } from '../src/ai/pkce';
import { throwawayTls } from './tls';
import { toldAs } from './told';

/*
 * A stand-in for openrouter.ai, over HTTPS on a local port, for a browser that resolves the
 * hostname there (`--host-resolver-rules`, as for OpenAI): its sign-in page, which plays the person
 * and sends the tab back with a code; the key exchange, which gives the key only for that code and
 * the verifier behind its challenge; the account's model list; and the chat endpoint, where each
 * model answers the small test request, or is busy, and answers a request to fill in a resume with
 * the fills a test sets.
 */

/** The key the stand-in hands out. Made up, and in no real key's shape past its prefix. */
export const STAND_IN_KEY = 'sk-or-v1-stand-in-key-not-a-real-one-0001';

/**
 * Presses "Connect OpenRouter" on its card and waits for the sign-in tab to open on the stand-in's
 * page and close at its callback. A new tab can take seconds to open on a CI runner (4.4 s on one
 * run, where the free model's check after it took 0.1 s), so a test waits on the tab itself and
 * then gives the card the usual time to say it's connected.
 */
export async function signInOn(card: Locator): Promise<void> {
  const opened = card.page().context().waitForEvent('page');
  await card.getByRole('button', { name: 'Connect OpenRouter' }).click();
  const tab = await opened;
  if (!tab.isClosed()) await tab.waitForEvent('close');
}

export interface MockOpenRouter {
  /** What the person does on OpenRouter's page next: say no, or stay on it. */
  person: { declines?: boolean; waits?: boolean };
  /** The account's models, most used first. */
  models: { id: string; structured?: boolean }[];
  /** Models that answer the test request as rate-limited upstream. */
  busy: Set<string>;
  /** Models OpenRouter has taken away: a request for one is answered 404, "No endpoints found". */
  gone: Set<string>;
  /**
   * The key's own record of the free models' requests today (`GET /api/v1/key`), where set; where
   * not, the record can't be read (a 404).
   */
  keyRecord?: { used: number; limit: number; remaining: number };
  /** The answer to a request to fill in a resume (`resume_fills`). */
  fills: { field: string; value: string; quote: string }[];
  /** The answer to a request to write what the person wants next (the why card's draft). */
  whyDraft: string;
  /**
   * Where set, the answer to a request to pick a page's closed questions from the resume
   * (`closed_answers`): the choices for each question named by words it holds, by its number in
   * the request; a question none names is left. Where not, the request isn't answered as one,
   * and the run goes on without picks.
   */
  picks?: Record<string, string[]>;
  /**
   * Where set, the answer to a request to name the resume's jobs like the role applied for
   * (`jobs_like_the_role`): their numbers in the request. Where not, the request isn't answered as
   * one, and the run goes on without.
   */
  jobsLike?: number[];
  /**
   * Where set, the answer to a request to write an answer from one of the person's entries
   * (`answer`): these words, as one passage, said to fit. Where not, the request isn't answered
   * as one, and the question stays the model's.
   */
  written?: string;
  /**
   * Where set, the answer to a request to match a form's questions to those of answers kept
   * before (`question_match`): pairs of their numbers in the request. Where not, the request
   * isn't answered as one, and nothing is matched.
   */
  matches?: { now: number; earlier: number }[];
  /**
   * The auto-apply agent's answers, one a turn, each its next step (`next_step`), played in
   * order; once they're played, it stops. A step can name its element by its words (`on`) in
   * place of its ID, for a page whose IDs aren't known beforehand: the ID is the one the turn's
   * page view shows with those words (`withId`). A step can also name words of the one page it's
   * for (`onPage`): only a turn whose view shows them plays it, and the others pass it by, so
   * runs side by side each get their own (`meantFor`).
   */
  agentSteps: object[];
  /** What the agent's turns wait for before they're answered: a test holds them to catch a run mid-turn. */
  agentHold: Promise<unknown>;
  /**
   * How many of the agent's next turns are answered "too many requests", as a provider's rate
   * limit does, each saying to try again at once (`Retry-After: 0`), so the AI layer's own
   * retries run out quickly and the queue's slowing down is what's left to carry it.
   */
  agentLimited: number;
  /**
   * Where set, the account's free requests are used up for the day, back at this time: each of the
   * agent's turns is answered "too many requests" with OpenRouter's limit headers saying so.
   */
  agentUsedUpUntil?: number;
  /**
   * Where set, the answer to a request for a posting's or a site's hooks (`company_hooks`): these,
   * each a few words and the passage they're from. Where not, the request isn't answered as one,
   * and the hooks are code's.
   */
  companyHooks?: { words: string; passage: string }[];
  /**
   * What fillfree sent: the sign-in pages it opened, its key exchanges, its chat requests, and the
   * messages of each request to fill in a resume.
   */
  seen: {
    signIns: URLSearchParams[];
    exchanges: number;
    chats: string[];
    /** The messages of every chat request, whatever it asked. */
    requests: { role: string; content: string }[][];
    fillRequests: { role: string; content: string }[][];
    /** The messages of each request to write the why card's draft. */
    whyRequests: { role: string; content: string }[][];
    /** The messages of each of the agent's turns. */
    agentRequests: { role: string; content: string }[][];
    /** The messages of each request to pick a page's closed questions. */
    pickRequests: { role: string; content: string }[][];
    /** The messages of each request to name the resume's jobs like the role. */
    jobsLikeRequests: { role: string; content: string }[][];
    /** The messages of each request to write an answer from an entry. */
    writeRequests: { role: string; content: string }[][];
    /** The messages of each request to match a form's questions to those of kept answers. */
    matchRequests: { role: string; content: string }[][];
  };
  /** Chromium flags that send openrouter.ai here and accept the throwaway certificate. */
  browserArgs: string[];
  close(): Promise<void>;
}

interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const json = (status: number, value: unknown): Reply => ({
  status,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}') as Record<string, unknown>;
}

/**
 * A step with the ID of the element it names by its words (`on`), as the turn's page view shows
 * it: the last line whose quoted label starts with those words, so a required mark after a
 * question ("…water?*") doesn't hide it. A step that names none, or whose words aren't there, is
 * sent as it is, and is a wait.
 */
function withId(step: object, messages: readonly { content: string }[]): object {
  if (!('on' in step) || typeof step.on !== 'string') return step;
  const { on, ...rest } = step;
  const words = ` ${JSON.stringify(on).slice(0, -1)}`;
  const lines = messages.flatMap(({ content }) => content.split('\n'));
  const id = lines.reverse().find((line) => /^e\d+ /.test(line) && line.includes(words));
  return id === undefined ? rest : { ...rest, id: id.split(' ')[0] };
}

/** Whether a turn plays a step: any turn, or only one whose view shows the step's page's words. */
function meantFor(step: object, messages: readonly { content: string }[]): boolean {
  if (!('onPage' in step) || typeof step.onPage !== 'string') return true;
  const words = step.onPage;
  return messages.some(({ content }) => content.includes(words));
}

export async function startMockOpenRouter(): Promise<MockOpenRouter> {
  const tls = await throwawayTls('openrouter.ai');
  /** Each code handed out, with the challenge it was handed out for. */
  const issued = new Map<string, string>();
  const mock: Omit<MockOpenRouter, 'browserArgs' | 'close'> = {
    person: {},
    models: [
      { id: 'heron/lark-70b:free', structured: true },
      { id: 'wren/two-8b:free' },
      { id: 'heron/lark-70b' },
    ],
    busy: new Set(),
    gone: new Set(),
    fills: [],
    whyDraft: 'Room to grow, alongside a strong team.',
    agentSteps: [],
    agentHold: Promise.resolve(),
    agentLimited: 0,
    seen: {
      signIns: [],
      exchanges: 0,
      chats: [],
      requests: [],
      fillRequests: [],
      whyRequests: [],
      agentRequests: [],
      pickRequests: [],
      jobsLikeRequests: [],
      writeRequests: [],
      matchRequests: [],
    },
  };

  async function answer(request: IncomingMessage): Promise<Reply> {
    const url = new URL(request.url ?? '/', 'https://openrouter.ai');
    if (request.method === 'GET' && url.pathname === '/auth') {
      const asked = url.searchParams;
      mock.seen.signIns.push(asked);
      if (mock.person.waits === true) {
        const page = '<!doctype html><title>OpenRouter</title><p>sign in to OpenRouter</p>';
        return { status: 200, headers: { 'content-type': 'text/html' }, body: page };
      }
      const back = new URL(asked.get('callback_url') ?? '');
      // Declining sends the tab back with no code and no state, as OpenRouter's guide says.
      if (mock.person.declines !== true) {
        const code = `code-${String(issued.size + 1)}`;
        issued.set(code, asked.get('code_challenge') ?? '');
        back.searchParams.set('code', code);
        back.searchParams.set('state', asked.get('state') ?? '');
      }
      return { status: 302, headers: { location: back.href }, body: '' };
    }
    if (request.method === 'POST' && url.pathname === '/api/v1/auth/keys') {
      mock.seen.exchanges += 1;
      const { code, code_verifier: verifier } = await bodyOf(request);
      const challenge = typeof code === 'string' ? issued.get(code) : undefined;
      if (
        challenge === undefined ||
        typeof verifier !== 'string' ||
        (await challengeFor(verifier)) !== challenge
      ) {
        return json(403, { error: { message: 'Invalid code or code_verifier', code: 403 } });
      }
      issued.delete(String(code));
      return json(200, { key: STAND_IN_KEY, user_id: 'user-stand-in' });
    }
    if (url.pathname === '/favicon.ico') return { status: 404, headers: {}, body: '' };
    if (request.headers.authorization !== `Bearer ${STAND_IN_KEY}`) {
      return json(401, { error: { message: 'No auth credentials found', code: 401 } });
    }
    if (request.method === 'GET' && url.pathname === '/api/v1/key') {
      if (mock.keyRecord === undefined) return json(404, { error: { message: 'Not found' } });
      return json(200, {
        data: { label: 'fillfree', is_free_tier: true, free_model_daily_requests: mock.keyRecord },
      });
    }
    if (request.method === 'GET' && url.pathname === '/api/v1/models/user') {
      const data = mock.models.map(({ id, structured = false }) => ({
        id,
        name: id,
        context_length: 131_072,
        supported_parameters: structured ? ['tools', 'structured_outputs'] : ['tools'],
      }));
      return json(200, { data, total_count: data.length, links: { next: null } });
    }
    if (request.method === 'POST' && url.pathname === '/api/v1/chat/completions') {
      const body = await bodyOf(request);
      const { model } = body;
      mock.seen.chats.push(String(model));
      if (mock.gone.has(String(model))) {
        const message = `No endpoints found for ${String(model)}.`;
        return json(404, { error: { message, code: 404 } });
      }
      if (mock.busy.has(String(model))) {
        return json(429, { error: { message: 'Provider returned error', code: 429 } });
      }
      const format = body['response_format'] as { json_schema?: { name?: string } } | undefined;
      const fill = format?.json_schema?.name === 'resume_fills';
      const messages = body['messages'] as { role: string; content: string }[];
      mock.seen.requests.push(messages);
      if (fill) mock.seen.fillRequests.push(messages);
      // The agent's turn: its next step, as the test plays them, then a stop.
      if (format?.json_schema?.name === 'next_step') {
        mock.seen.agentRequests.push(messages);
        if (mock.agentUsedUpUntil !== undefined) {
          return {
            ...json(429, {
              error: { message: 'Rate limit exceeded: free-models-per-day', code: 429 },
            }),
            headers: {
              'content-type': 'application/json',
              'x-ratelimit-limit': '50',
              'x-ratelimit-remaining': '0',
              'x-ratelimit-reset': String(mock.agentUsedUpUntil),
            },
          };
        }
        if (mock.agentLimited > 0) {
          mock.agentLimited -= 1;
          return {
            ...json(429, { error: { message: 'Rate limit exceeded', code: 429 } }),
            headers: { 'content-type': 'application/json', 'retry-after': '0' },
          };
        }
        await mock.agentHold;
        const at = mock.agentSteps.findIndex((each) => meantFor(each, messages));
        const [next = { action: 'stop', reason: 'Nothing more to do.' }] =
          at === -1 ? [] : mock.agentSteps.splice(at, 1);
        const { onPage: _page, ...played } = next as { onPage?: unknown };
        const step = withId(played, messages);
        return json(200, {
          model,
          choices: [
            {
              message: { role: 'assistant', content: JSON.stringify({ step }) },
              finish_reason: 'stop',
            },
          ],
        });
      }
      // A page's closed questions, each "1. question (one choice)" in the request, picked by words.
      if (format?.json_schema?.name === 'closed_answers' && mock.picks !== undefined) {
        mock.seen.pickRequests.push(messages);
        const named = Object.entries(mock.picks);
        const picks = messages
          .flatMap(({ content }) => content.split('\n'))
          .flatMap((line) => {
            const asked = /^(\d+)\. (.+) \((?:one choice|any that apply)\)$/u.exec(line);
            const choices = named.find(([words]) => asked?.[2]?.includes(words) === true)?.[1];
            return asked === null || choices === undefined
              ? []
              : [{ question: Number(asked[1]), choices }];
          });
        return json(200, {
          model,
          choices: [
            {
              message: { role: 'assistant', content: JSON.stringify({ picks }) },
              finish_reason: 'stop',
            },
          ],
        });
      }
      // The resume's jobs like the role, by their numbers in the request.
      if (format?.json_schema?.name === 'jobs_like_the_role' && mock.jobsLike !== undefined) {
        mock.seen.jobsLikeRequests.push(messages);
        return json(200, {
          model,
          choices: [
            {
              message: { role: 'assistant', content: JSON.stringify({ jobs: mock.jobsLike }) },
              finish_reason: 'stop',
            },
          ],
        });
      }
      // A posting's or a site's hooks, as the test gives them.
      if (format?.json_schema?.name === 'company_hooks' && mock.companyHooks !== undefined) {
        const content = JSON.stringify({ hooks: mock.companyHooks });
        return json(200, {
          model,
          choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
        });
      }
      // A form's questions matched to those of answers kept before, by their numbers.
      if (format?.json_schema?.name === 'question_match' && mock.matches !== undefined) {
        mock.seen.matchRequests.push(messages);
        const content = JSON.stringify({ same: mock.matches });
        return json(200, {
          model,
          choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
        });
      }
      // An answer written from one of their entries, as one passage that fits, or told from a story.
      const writes = format?.json_schema?.name;
      if ((writes === 'answer' || writes === 'answer_versions') && mock.written !== undefined) {
        mock.seen.writeRequests.push(messages);
        const content = JSON.stringify(
          writes === 'answer' ? { fits: true, parts: [mock.written] } : toldAs(mock.written),
        );
        return json(200, {
          model,
          choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
        });
      }
      // The why card's draft, told by fillfree's instructions for it.
      const why = messages[0]?.content.includes('What are you looking for in your next role?');
      if (why === true) mock.seen.whyRequests.push(messages);
      const content = fill
        ? JSON.stringify({ fills: mock.fills })
        : why === true
          ? mock.whyDraft
          : 'ready';
      return json(200, {
        model,
        choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
      });
    }
    throw new Error(
      `The stand-in for OpenRouter doesn't answer ${String(request.method)} ${url.pathname}.`,
    );
  }

  const https = createServer({ key: tls.key, cert: tls.cert }, (request, response) => {
    void answer(request).then(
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
  // The stand-in itself, so whatever a test sets on it is what it answers with.
  return Object.assign(mock, {
    browserArgs: [
      `--host-resolver-rules=MAP openrouter.ai 127.0.0.1:${String(port)}`,
      '--ignore-certificate-errors',
    ],
    close: async () => {
      await new Promise((resolve) => https.close(resolve));
      await tls.remove();
    },
  });
}
