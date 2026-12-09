import { describe, expect, it } from 'vitest';
import { newHostId, startSignIn } from './authorize';

/**
 * Live checks against OpenAI's sign-in (SPEC 4.1), opt-in: LIVE_CHECKS=1 runs them. Without a
 * ChatGPT Plus or Pro account, they go as far as OpenAI's login page and no further: each is one
 * GET of the authorize address, with a throwaway host ID, and nothing signs in.
 */
describe.runIf(process.env['LIVE_CHECKS'] === '1')("OpenAI's sign-in, live", () => {
  const open = (address: string) => fetch(address, { redirect: 'manual' });

  it("sends fillfree's first sign-in on to OpenAI's login page", { timeout: 30_000 }, async () => {
    const { url } = await startSignIn({ hostId: newHostId(), port: 54_321 });

    const response = await open(url);

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://auth.openai.com/log-in');
  });

  it("refuses a client it doesn't know before the login page", { timeout: 30_000 }, async () => {
    // The control: OpenAI checks the client first, so reaching the login page above means OpenAI
    // accepted fillfree's registration request.
    const { url } = await startSignIn({ hostId: newHostId(), port: 54_321 });

    const response = await open(
      url.replace('client_id=dynamic_agent_client', 'client_id=oaiapp_none'),
    );

    expect(response.status).toBe(400);
  });
});
