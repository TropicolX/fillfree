import { describe, expect, it } from 'vitest';
import type { Hook } from '../../research/hooks';
import { application, field, panel, settled, TITLE } from './application-world';
import { HOOKS } from './why-here';

/* The why card's draft on their AI in the side panel (SPEC 4.14's why; DESIGN 6, "Tap cards"). */

const WHY = 'Why do you want to work at Practice Studio?';
const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const hook = (words: string, said: string, passage = words): Hook => ({
  words,
  said,
  passage,
  source: 'posting',
});
const ISLANDS = [
  hook('We keep 12 islands connected all year.', 'that you keep 12 islands connected all year'),
  hook('the four-day week', 'the four-day week', 'Our crews work a four-day week.'),
];

/**
 * The panel beside a form asking why, at the job's posting, once a run has filled what the
 * profile answers and the posting's hooks are read: with an AI of theirs, unless left out.
 */
async function beside({
  ai = true,
  maxLength,
  hint = '',
  question = WHY,
}: { ai?: boolean; maxLength?: number; hint?: string; question?: string } = {}) {
  const made = panel([
    field('e1', 'First name'),
    field('e5', question, {
      kind: 'longText',
      required: true,
      hint,
      limits: maxLength === undefined ? {} : { maxLength },
    }),
  ]);
  const now = made.world.beside;
  if (now.is === 'application') made.world.beside = { ...now, address: POSTING };
  made.world.postings[POSTING] = ISLANDS;
  if (ai) made.world.hasAi = true;
  made.app.start();
  await settled();
  await made.app.fill();
  await settled();
  return made;
}

const going = () => new AbortController().signal;

describe('the why card’s draft on their AI', () => {
  it('is their AI’s where they have one: what drew them but the pay, their line and the hooks they ticked', async () => {
    const { app, world } = await beside({ maxLength: 400, hint: 'In 3-4 sentences.' });
    expect(application(app.seen()).tap).toMatchObject({ kind: 'why', byAi: true });
    // Chosen in Settings since the look: it's written as Settings has it when it's asked.
    world.chosen = { spelling: 'american' };
    world.polish = 'close';

    const words = await app.writeTaps(
      { drew: ['The people', 'The pay'], [HOOKS]: ['the four-day week'] },
      'I grew up on the island ferries.',
      {},
      going(),
    );

    expect(words).toBe('I swapped the ferry rota round.');
    expect(world.writings).toHaveLength(1);
    const [writing] = world.writings;
    expect(writing?.answering).toMatchObject({
      question: WHY,
      entry: { shelf: 'why', words: 'I grew up on the island ferries.', taps: ['The people'] },
      ticked: ['the four-day week'],
      maxLength: 400,
      // The hint under the question, whose rules the draft is held to.
      hint: 'In 3-4 sentences.',
      polish: 'close',
    });
    expect(writing?.answering.voice).toContain('American spelling.');
    // Logged against the application it's for.
    expect(writing?.application).toEqual({ address: POSTING, title: TITLE });
  });

  it('sends their words for a part what drew them can’t answer, and leaves a part with none to them', async () => {
    const fit = 'How does your work so far fit the role?';
    const { app, world } = await beside({ question: `${WHY} ${fit}` });
    expect(application(app.seen()).tap).toMatchObject({
      kind: 'why',
      parts: { all: [WHY, fit], drew: [WHY] },
    });

    await app.writeTaps({ drew: ['Growth'] }, '', { [fit]: 'I ran the night crossings.' }, going());
    await app.writeTaps({ drew: ['Growth'] }, '', { [fit]: ' ' }, going());

    const [told, left] = world.writings.map(({ answering }) => answering);
    expect(told).toMatchObject({
      theirParts: [{ part: fit, words: 'I ran the night crossings.' }],
    });
    expect(told?.leftToThem).toBeUndefined();
    expect(left).toMatchObject({ leftToThem: [fit] });
    expect(left?.theirParts).toBeUndefined();
  });

  it('is code’s where they have no AI, and says so where their AI’s request fails', async () => {
    const without = await beside({ ai: false });
    expect(application(without.app.seen()).tap?.kind).toBe('why');
    expect(application(without.app.seen()).tap?.byAi).toBeUndefined();
    expect(await without.app.writeTaps({ drew: ['The people'] }, '', {}, going())).toBeUndefined();
    expect(without.world.writings).toEqual([]);

    const failing = await beside();
    failing.world.written = 'fails';
    const asked = () => failing.app.writeTaps({ drew: ['The people'] }, '', {}, going());
    await expect(asked()).rejects.toThrow('The request for it failed.');
    expect(failing.world.writings).toHaveLength(1);
    // Nor is there one in a draft code doesn't take.
    failing.world.written = { ok: false, why: 'a list' };
    await expect(asked()).rejects.toThrow('The draft didn’t pass the checks.');

    // A line longer than the bank's notes hold is none either, and nothing is sent.
    failing.world.written = { ok: true, words: 'I swapped the ferry rota round.', broken: [] };
    const sent = failing.world.writings.length;
    expect(
      await failing.app.writeTaps({ drew: ['The people'] }, 'a'.repeat(10_001), {}, going()),
    ).toBeUndefined();
    expect(failing.world.writings).toHaveLength(sent);
  });

  it('asks nothing once they’ve stopped waiting, or where the card isn’t why', async () => {
    const { app, world } = await beside();
    const stop = new AbortController();
    stop.abort();
    expect(await app.writeTaps({ drew: ['The people'] }, '', {}, stop.signal)).toBeUndefined();
    expect(world.writings).toEqual([]);

    // Nor does one that fails as they stop say so: the card has moved on.
    const later = new AbortController();
    world.writingsHeld = [];
    world.written = 'fails';
    const asked = app.writeTaps({ drew: ['The people'] }, '', {}, later.signal);
    await settled();
    later.abort();
    for (const go of world.writingsHeld) go();
    expect(await asked).toBeUndefined();
    expect(world.writings).toHaveLength(1);
    world.writings.length = 0;

    const how = panel([
      field('e1', 'First name'),
      field('e5', 'How do you prioritise when everything is urgent?', {
        kind: 'longText',
        required: true,
      }),
    ]);
    how.world.hasAi = true;
    how.app.start();
    await settled();
    await how.app.fill();
    expect(application(how.app.seen()).tap).toMatchObject({ kind: 'how-you-work' });
    expect(application(how.app.seen()).tap?.byAi).toBeUndefined();
    expect(await how.app.writeTaps({}, 'Slowly.', {}, going())).toBeUndefined();
    expect(how.world.writings).toEqual([]);
  });
});
