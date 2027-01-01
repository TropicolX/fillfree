import { describe, expect, it } from 'vitest';
import { typedOnCard } from '../../writing/write';
import { application, field, panel, settled, TITLE } from './application-world';
import { cardsFor, type Card } from './cards';

/*
 * A delicate question's answer said again in a tone, on its card (SPEC 2.4: "For the delicate ones,
 * fillfree offers a tone … but uses only what the person says"; DESIGN 6).
 */

const GAP = 'Please explain any gaps in your employment history.';
const THEIRS = 'I took eight months off to look after my dad after his operation.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer?utm_source=board#apply';

/** The panel beside a form asking about a gap, looked at once, with an AI of theirs or none. */
async function looked(ai: boolean) {
  const form = [
    field('e1', 'First name'),
    field('e6', GAP, {
      kind: 'longText',
      hint: 'In no more than 100 words.',
      limits: { maxLength: 600 },
    }),
  ];
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: ADDRESS,
  };
  if (ai) made.world.hasAi = true;
  made.app.start();
  await settled();
  return made;
}

/** The question's card, as the panel shows it. */
function gapCard(made: Awaited<ReturnType<typeof looked>>): Card {
  const card = cardsFor(application(made.app.seen()).steps).find(({ id }) => id === 'e6');
  if (card === undefined) throw new Error('No card asks about the gap.');
  return card;
}

const asked = () => new AbortController().signal;

describe('a delicate question’s answer said again in a tone', () => {
  it('is offered where their AI writes, and sends the question and their words, logged against the application', async () => {
    const made = await looked(true);
    expect(application(made.app.seen()).canTone).toBe(true);
    expect(gapCard(made).tone).toBe('brief and positive');

    expect(await made.app.tone(gapCard(made), THEIRS, asked())).toEqual(made.world.written);
    expect(
      made.world.writings.map(({ answering, application }) => [answering, application]),
    ).toEqual([
      [
        {
          question: GAP,
          entry: typedOnCard(THEIRS),
          tone: 'brief and positive',
          maxLength: 600,
          hint: 'In no more than 100 words.',
          // Never sent in a tone: what the profile names keeps it from being said as people.
          jobs: { now: [], left: [] },
          named: [],
          resume: '',
        },
        { address: 'https://jobs.example/harbourline/deck-officer', title: TITLE },
      ],
    ]);
  });

  it('is offered nowhere their AI doesn’t write, and asks nothing there', async () => {
    const made = await looked(false);
    expect(application(made.app.seen()).canTone).toBe(false);

    expect(await made.app.tone(gapCard(made), THEIRS, asked())).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('gives nothing where the request fails, and lets it go with the card', async () => {
    const made = await looked(true);
    made.world.written = 'fails';
    expect(await made.app.tone(gapCard(made), THEIRS, asked())).toBeUndefined();

    made.world.written = { ok: true, words: 'I cared for my dad.', broken: [] };
    const going = new AbortController();
    going.abort();
    expect(await made.app.tone(gapCard(made), THEIRS, going.signal)).toBeUndefined();
    expect(made.world.writings.map(({ signal }) => signal.aborted)).toEqual([false, true]);
  });
});
