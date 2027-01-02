import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { liveDesktop } from './live.fixture';

/*
 * Live checks of Claude in its own desktop app, the ones the other AIs' adapters have, opt-in:
 * LIVE_HELPER says where a helper program is, with a session open in the folder it laid. They use
 * the plan that session is on.
 */

const claude = liveDesktop(process.env['LIVE_HELPER']);
const ask = (content: string) => ({ messages: [{ role: 'user' as const, content }] });

describe.runIf(claude)('Claude in its own app, live', () => {
  it('answers in text', { timeout: 120_000 }, async () => {
    const answer = await claude?.text(ask('Reply with the single word: ready'));
    expect(answer?.text.toLowerCase()).toContain('ready');
  });

  it('fills a schema', { timeout: 120_000 }, async () => {
    const answer = await claude?.structured({
      ...ask(
        'The job posting asks for 5 years of Figma and some Kotlin. List the skills it names.',
      ),
      name: 'skills',
      schema: z.object({ skills: z.array(z.string()) }),
    });
    expect(answer?.value.skills.join(' ').toLowerCase()).toContain('figma');
  });

  it('answers several asked at once, each its own', { timeout: 300_000 }, async () => {
    const towns = ['Kelpwick', 'Pellmoor', 'Saltwell', 'Nordholm'];
    const answers = await Promise.all(
      towns.map(async (town) => {
        return await claude?.text(ask(`Write one plain sentence about a pier in ${town}.`));
      }),
    );
    for (const [at, town] of towns.entries()) expect(answers[at]?.text).toContain(town);
  });

  it(
    'reads a long question whole, even one that comes along with a word',
    { timeout: 300_000 },
    async () => {
      const line = 'The ferry left the harbour on time, and nobody on deck thought much of it.\n';
      const long = `${line.repeat(1200)}The purser’s dog was called Biscuit.\n${line.repeat(400)}`;
      const which = `${long}\nWhat was the dog called? Reply with its name alone.`;
      const first = claude?.text(ask('Say hello.'));
      expect((await claude?.text(ask(which)))?.text).toContain('Biscuit');
      await first;
    },
  );
});
