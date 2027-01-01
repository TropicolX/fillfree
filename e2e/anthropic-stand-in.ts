import type { Page, Route } from '@playwright/test';
import { expect } from './fixtures';

/*
 * Their Anthropic key's stand-in: connecting one as a person does, and its API's messages, for a
 * spec's own routes to answer with. Nothing reaches the real API.
 */

/** Made up, and in no real key's shape. */
const KEY = 'stand-in-key-not-a-real-one';

/** A message from Anthropic's API, in its own shape, as its SDK reads one. */
const message = (content: object[], searches = 0) => ({
  id: 'msg_stand_in',
  type: 'message',
  role: 'assistant',
  model: 'claude-stand-in',
  content,
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: {
    input_tokens: 20,
    output_tokens: 10,
    server_tool_use: { web_search_requests: searches },
  },
});

/** The same message as it's typed, which is how the API sends one to whoever asks to watch. */
function asTyped(content: object[], searches: number): string {
  const { usage, stop_reason, stop_sequence, ...whole } = message([], searches);
  const blocks = content.flatMap((block, index) => {
    const text = 'text' in block ? String(block.text) : undefined;
    return [
      {
        type: 'content_block_start',
        index,
        content_block: text === undefined ? block : { ...block, text: '' },
      },
      ...(text === undefined
        ? []
        : [{ type: 'content_block_delta', index, delta: { type: 'text_delta', text } }]),
      { type: 'content_block_stop', index },
    ];
  });
  return [
    {
      type: 'message_start',
      message: { ...whole, usage, stop_reason: null, stop_sequence: null },
    },
    ...blocks,
    { type: 'message_delta', delta: { stop_reason, stop_sequence }, usage },
    { type: 'message_stop' },
  ]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('');
}

/** Answers a request to Anthropic's API with a message, in the way the request asks to be sent it. */
export async function answerWith(route: Route, content: object[], searches = 0) {
  const { stream } = (route.request().postDataJSON() ?? {}) as { stream?: boolean };
  await route.fulfill(
    stream === true
      ? { contentType: 'text/event-stream', body: asTyped(content, searches) }
      : { json: message(content, searches) },
  );
}

/**
 * Their Anthropic key, connected as a person connects one, on its own page, against a stand-in
 * that lists one model and answers the test request.
 */
export async function connectAnthropic(page: Page, extensionId: string) {
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const listing = new URL(route.request().url()).pathname.endsWith('/models');
    await route.fulfill({
      json: listing
        ? {
            data: [
              {
                type: 'model',
                id: 'claude-stand-in',
                display_name: 'Claude Stand-in',
                created_at: '2026-01-01T00:00:00Z',
                lifecycle: 'active',
                max_input_tokens: 200000,
              },
            ],
            has_more: false,
            first_id: 'claude-stand-in',
            last_id: 'claude-stand-in',
          }
        : message([{ type: 'text', text: 'ready' }]),
    });
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/anthropic`);
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'Claude Stand-in' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible();
}
