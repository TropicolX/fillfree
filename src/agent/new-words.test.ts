import { describe, expect, it } from 'vitest';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { isEmpty, type AgentElement } from './action';
import { runAgent, type AgentPage, type Remembered } from './loop';
import { newWordsIn } from './new-words';

/*
 * An answer the person hasn't approved, remembered however the run that put it in ended: the
 * application's last step may show none of it, and auto-submit never sends one (SPEC 2.4).
 */

const ADDRESS = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const AUTO = { mode: 'auto-submit' as const, sentToday: 0, dailyCap: 10 };
const SUBMIT: AgentElement = {
  id: 'e9',
  role: 'button',
  label: 'Submit application',
  submits: true,
};
const step = (action: object): ScriptStep => ({ value: { step: action } });
const FILL = step({ action: 'fill', id: 'e1', value: 'The routes.' });
const NOTHING: ScriptStep = step({ action: 'stop', reason: 'Nothing more to do.' });

/** The question on the form's first step. */
const ASKED = { id: 'e1', label: 'Why Northwind?' };

/** What the page says of an answer it turned down, or one it had no time to say it took. */
const REFUSED = { done: false, why: 'the page did not take it', refused: true } as const;

type Read = Awaited<ReturnType<AgentPage['read']>>;

/** A form's first step, with a question on it, then its last, with only the submit. */
function inSteps(question: Partial<AgentElement> = {}) {
  let field: AgentElement = { ...ASKED, role: 'longText', ...question };
  let onLast = false;
  let blocked = false;
  const answered = (more: Partial<AgentElement> = { newWords: true }) => {
    field = { ...field, value: 'The routes.', ...more };
    return Promise.resolve({ done: true, value: field.value ?? '' } as const);
  };
  const page: AgentPage = {
    read: (): Promise<Read> =>
      Promise.resolve({
        address: ADDRESS,
        elements: blocked ? [] : onLast ? [SUBMIT] : [field],
        ...(blocked ? { blocker: 'bot-check' } : {}),
      }),
    codeFirst: () => Promise.resolve(0),
    click: () => Promise.resolve({ done: true }),
    fill: () => answered(),
    scroll: () => Promise.resolve({ done: true }),
    goTo: () => Promise.resolve({ done: true }),
    sent: () => Promise.resolve('sent'),
  };
  /** The next step, by the person's own press or the page's own doing, with any check done. */
  const goOn = () => {
    onLast = true;
    blocked = false;
  };
  const block = () => {
    blocked = true;
  };
  return { page, answered, goOn, block };
}

interface Way {
  page: AgentPage;
  turns?: ScriptStep[];
  budget?: number;
  signal?: AbortSignal;
}

/** Each way the run can be over before it reads the page with the answer on it. */
const WAYS: [string, (form: ReturnType<typeof inSteps>) => Way][] = [
  [
    'a bot check comes up as it goes in',
    ({ page, answered, block }) => ({
      page: {
        ...page,
        fill: () => {
          block();
          return answered();
        },
      },
    }),
  ],
  [
    'they stop it as it goes in',
    ({ page, answered }) => {
      const stop = new AbortController();
      return {
        signal: stop.signal,
        page: {
          ...page,
          fill: () => {
            stop.abort();
            return answered();
          },
        },
      };
    },
  ],
  ['its turns run out as it goes in', ({ page }) => ({ page, budget: 1 })],
  [
    'the page fails as it goes in',
    ({ page, answered }) => ({
      page: {
        ...page,
        fill: async () => {
          await answered();
          throw new Error('The page did not answer.');
        },
      },
    }),
  ],
  [
    'the page moves on by itself as it goes in',
    ({ page, answered, goOn }) => ({
      turns: [FILL, step({ action: 'ask_user', ids: [], question: 'Which office?' })],
      page: {
        ...page,
        fill: async () => {
          await answered();
          goOn();
          return { done: false, why: 'the page moved on as it was done', movedOn: true };
        },
      },
    }),
  ],
  [
    'the page moves on by itself as the first of two for one field goes in',
    ({ page, answered, goOn }) => {
      const the = { id: 'e1', value: 'The routes.' };
      let gone = false;
      return {
        turns: [step({ action: 'fill_page', fills: [the, the] }), NOTHING],
        page: {
          ...page,
          fill: async () => {
            if (gone) return { done: false, why: 'it is no longer on the page' };
            await answered();
            goOn();
            gone = true;
            return REFUSED;
          },
        },
      };
    },
  ],
  [
    'they stop it as one is picked from their resume',
    ({ page, answered }) => {
      const stop = new AbortController();
      return {
        signal: stop.signal,
        page: {
          ...page,
          pickFirst: async (_, told) => {
            told?.(ASKED);
            told?.(ASKED, await answered());
            stop.abort();
            return { filled: 1, left: 0 };
          },
        },
      };
    },
  ],
  [
    'they stop it as one is written from their stories',
    ({ page, answered }) => {
      const stop = new AbortController();
      return {
        signal: stop.signal,
        page: {
          ...page,
          draftFirst: async (_, told) => {
            told?.(ASKED);
            told?.(ASKED, await answered());
            stop.abort();
            return 1;
          },
        },
      };
    },
  ],
  // The page is gone before it says the answer took, so none is counted.
  [
    'the page moves on as one is picked from their resume',
    ({ page, answered, goOn }) => ({
      turns: [NOTHING],
      page: {
        ...page,
        pickFirst: async (_, told) => {
          told?.(ASKED);
          await answered();
          goOn();
          return { filled: 0, left: 0 };
        },
      },
    }),
  ],
  [
    'the page moves on as one is written from their stories',
    ({ page, answered, goOn }) => ({
      turns: [NOTHING],
      page: {
        ...page,
        draftFirst: async (_, told) => {
          told?.(ASKED);
          await answered();
          goOn();
          return 0;
        },
      },
    }),
  ],
];

/** A run on a page in "Submit for me", on what the ones before it remembered. */
const run = ({ page, turns = [FILL, NOTHING], budget = 10, signal }: Way, remembered: Remembered) =>
  runAgent({
    goal: 'Fill the application for Fleet Planner at Northwind up to its submit button.',
    page,
    model: scriptedProvider(turns),
    budget: { turns: budget, ms: 60_000 },
    policy: AUTO,
    remembered,
    ...(signal === undefined ? {} : { signal }),
  }).catch(() => undefined);

const press = step({ action: 'click', id: SUBMIT.id });

describe('answers put in, until the page is read with them', () => {
  const OTHER = { id: 'e2', label: 'Anything else for us?' };
  const field = (of: typeof ASKED, value: string): AgentElement => ({
    ...of,
    role: 'longText',
    value,
  });
  const took = (value: string) => ({ done: true, value }) as const;

  it('are let go only once every one of them is there', () => {
    for (const there of [field(ASKED, 'The routes.'), field(OTHER, 'The boats.')]) {
      const remembered: Remembered = { newWords: false };
      const fresh = newWordsIn(remembered);
      fresh.putting(ASKED, took('The routes.'));
      fresh.putting(OTHER, took('The boats.'));

      fresh.read([there]);

      expect(remembered.newWords).toBe(true);
    }
  });

  it('are found by their question, never by the same words under another', () => {
    const remembered: Remembered = { newWords: false };
    const fresh = newWordsIn(remembered);
    fresh.putting(ASKED, took('The routes.'));

    fresh.read([field(OTHER, 'The routes.')]);

    expect(remembered.newWords).toBe(true);
  });

  it('are never taken for there by marks alone, which an empty field holds as well', () => {
    const remembered: Remembered = { newWords: false };
    const fresh = newWordsIn(remembered);
    fresh.putting(ASKED, took('-'));

    fresh.read([{ ...ASKED, role: 'longText' }]);

    expect(remembered.newWords).toBe(true);
  });

  it('are let go where the page turned one down with its field still there, not where that’s gone', () => {
    // A form can go on to its next step by itself as it's answered, its field gone before it can
    // say it took: there may be another under the same ID, or asking the same.
    for (const [shown, held] of [
      [{ ...ASKED }, false],
      [{ ...ASKED, value: 'The rou' }, false],
      [{ id: 'e2', label: 'Anything else for us?' }, true],
      [{ id: 'e1', label: 'Anything else for us?' }, true],
      [{ id: 'e2', label: 'Why Northwind?' }, true],
    ] as const) {
      const remembered: Remembered = { newWords: false };
      const fresh = newWordsIn(remembered);
      fresh.putting(ASKED, REFUSED);

      fresh.read([{ role: 'longText', ...shown }]);

      expect(remembered.newWords).toBe(held);
    }
  });

  it('are let go where one never went in, though its field has gone', () => {
    const remembered: Remembered = { newWords: false };
    const fresh = newWordsIn(remembered);
    fresh.putting(ASKED, { done: false, why: 'it is no longer on the page' });

    fresh.read([SUBMIT]);

    expect(remembered.newWords).toBe(false);
  });

  it('are each told of by themselves, where one field is given two', () => {
    const GONE = { done: false, why: 'it is no longer on the page' } as const;
    const there = field(ASKED, 'The boats.');
    for (const [first, second, shown, held] of [
      // Gone on to the next step with the first, whatever came of the second.
      [REFUSED, GONE, SUBMIT, true],
      [took('The routes.'), GONE, SUBMIT, true],
      // Written over by the second, and held where that isn't there, or didn't take.
      [took('The routes.'), took('The boats.'), there, false],
      [took('The routes.'), took('The boats.'), SUBMIT, true],
      [took('The routes.'), REFUSED, there, true],
      [took('The boats.'), took('The routes.'), there, true],
      [took('The boats.'), REFUSED, there, false],
      // Nothing written over tells of one the page moved on from, or that never came back.
      [{ done: false, why: 'the page moved on', movedOn: true }, took('The boats.'), there, true],
      [undefined, took('The boats.'), there, true],
      [undefined, GONE, there, true],
    ] as const) {
      // Told of as each starts and once it's in, or only once it's in.
      for (const starts of [true, false]) {
        // One that never comes back is only ever told of as it starts.
        if (!starts && first === undefined) continue;
        const remembered: Remembered = { newWords: false };
        const fresh = newWordsIn(remembered);
        for (const outcome of [first, second]) {
          if (starts) fresh.putting(ASKED);
          if (outcome !== undefined) fresh.putting(ASKED, outcome);
        }

        fresh.read([shown]);

        const said = JSON.stringify([first, second, shown, starts]);
        expect(remembered.newWords, said).toBe(held);
        expect(fresh.unread()).toBe(false);
      }
    }
  });

  it('are told of by their own field, whichever comes back first', () => {
    const remembered: Remembered = { newWords: false };
    const fresh = newWordsIn(remembered);
    fresh.putting(ASKED);
    fresh.putting(OTHER);
    fresh.putting(ASKED, took('The routes.'));
    fresh.putting(OTHER, { done: false, why: 'it is no longer on the page' });

    fresh.read([field(ASKED, 'The routes.')]);

    expect(remembered.newWords).toBe(false);
  });

  it('count for nothing once it’s another application, whatever its page then shows', () => {
    const remembered: Remembered = { newWords: true };
    const fresh = newWordsIn(remembered);
    fresh.putting(ASKED, took('The routes.'));
    fresh.forget();

    // Read as the page of another, with an answer of theirs to the same question.
    fresh.read([field(ASKED, 'The routes.')]);

    expect(fresh.unread()).toBe(false);
    expect(remembered.newWords).toBe(false);
  });
});

describe('an answer they haven’t approved', () => {
  it.each(WAYS)('holds the submit on a later step though %s', async (_, way) => {
    const form = inSteps();
    const remembered: Remembered = { newWords: false };

    await run(way(form), remembered);
    form.goOn();
    const last = await run({ page: form.page, turns: [press] }, remembered);

    expect(last?.ending).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', held: 'new-words' },
    });
  });

  it.each([
    ['the page took it as one that’s theirs', { came: { from: 'profile' } }],
    ['it agrees to the employer’s terms', { role: 'checkbox', value: 'ticked' }],
  ] satisfies [string, Partial<AgentElement>][])(
    'isn’t one where %s, once the page is read',
    async (_, shown) => {
      const { page, answered, goOn } = inSteps();
      const remembered: Remembered = { newWords: false };

      await run({ page: { ...page, fill: () => answered(shown) } }, remembered);
      expect(remembered.newWords).toBe(false);
      goOn();
      expect((await run({ page, turns: [press] }, remembered))?.ending).toEqual({ why: 'sent' });
    },
  );

  it('isn’t one the page didn’t take, nor does that let go of one before it', async () => {
    const { page } = inSteps();
    const refusing: AgentPage = {
      ...page,
      fill: () => Promise.resolve(REFUSED),
    };
    for (const newWords of [false, true]) {
      const remembered: Remembered = { newWords };
      // Twice over, as its AI tries it again.
      await run({ page: refusing, turns: [FILL, FILL, NOTHING] }, remembered);
      expect(remembered.newWords).toBe(newWords);
    }
  });

  it('isn’t one a page turned down as it was picked or written, though its AI submits next', async () => {
    const { page } = inSteps();
    const reading: AgentPage = {
      ...page,
      read: async () => {
        const { elements, ...rest } = await page.read();
        return { ...rest, elements: [...elements, SUBMIT] };
      },
    };
    for (const refusing of [
      {
        pickFirst: (_, told) => {
          told?.(ASKED);
          told?.(ASKED, REFUSED);
          return Promise.resolve({ filled: 0, left: 0 });
        },
      },
      {
        draftFirst: (_, told) => {
          told?.(ASKED);
          told?.(ASKED, REFUSED);
          return Promise.resolve(0);
        },
      },
    ] satisfies Partial<AgentPage>[]) {
      const over = await run(
        { page: { ...reading, ...refusing }, turns: [press] },
        { newWords: false },
      );
      expect(over?.ending).toEqual({ why: 'sent' });
    }
  });

  it('is told by its own question where the page draws its form again, and not by another in its place', async () => {
    for (const [drawn, held] of [
      [{ id: 'e4', label: 'Why Northwind?', value: 'The routes.' }, false],
      [{ id: 'e1', label: 'Anything else for us?' }, true],
      [{ id: 'e4', label: 'Why Northwind?' }, true],
      // Each page's IDs start again, so the next step's own question can have both.
      [{ id: 'e1', label: 'Why Northwind?' }, true],
      [{ id: 'e1', label: 'Why Northwind?', value: 'I sailed.' }, true],
    ] as const) {
      const { page } = inSteps();
      let put = false;
      const redrawing: AgentPage = {
        ...page,
        read: async () =>
          put ? { address: ADDRESS, elements: [{ role: 'longText', ...drawn }] } : page.read(),
        fill: () => {
          put = true;
          return Promise.resolve({ done: true, value: 'The routes. ' });
        },
      };
      const remembered: Remembered = { newWords: false };

      await run({ page: redrawing }, remembered);

      expect(remembered.newWords).toBe(held);
      expect(isEmpty({ role: 'longText', ...drawn })).toBe(!('value' in drawn));
    }
  });

  it('isn’t one for good: each step’s answers are what its page says, whatever the ones before were', async () => {
    /** A form of steps with a question each, new or not as `kinds` say, moved on by "Next". */
    const steps = (...kinds: boolean[]): AgentPage => {
      let at = 0;
      let held: Partial<AgentElement> = {};
      const next: AgentElement = { id: 'e8', role: 'button', label: 'Next' };
      const question = () => ({ id: `e${String(at)}`, role: 'text', label: `Part ${String(at)}` });
      return {
        ...inSteps().page,
        read: () =>
          Promise.resolve({
            address: ADDRESS,
            elements: at === kinds.length ? [SUBMIT] : [{ ...question(), ...held }, next],
          }),
        fill: () => {
          held = { value: 'The routes.', ...(kinds[at] === true ? { newWords: true } : {}) };
          return Promise.resolve({ done: true, value: 'The routes.' });
        },
        click: (id) => {
          if (id === next.id) at += 1;
          held = {};
          return Promise.resolve({ done: true });
        },
      };
    };
    const go = step({ action: 'click', id: 'e8' });
    const fill = (id: string) => step({ action: 'fill', id, value: 'The routes.' });

    for (const [kinds, ending] of [
      [[false, false], { why: 'sent' }],
      [[true, false], { why: 'paused', pause: { held: 'new-words' } }],
    ] as const) {
      const turns = [fill('e0'), go, fill('e1'), go, press];
      const over = await run({ page: steps(...kinds), turns }, { newWords: false });
      expect(over?.ending).toMatchObject(ending);
    }
  });

  it('counts for nothing on another job’s page', async () => {
    const { page, answered } = inSteps();
    let put = false;
    const elsewhere: AgentPage = {
      ...page,
      read: async () => ({
        ...(await page.read()),
        ...(put
          ? {
              address: 'https://job-boards.greenhouse.io/northwind/jobs/5550001',
              // It asks the same, with their own answer in it.
              elements: [{ id: 'e1', role: 'text', label: 'Why Northwind?', value: 'Hi.' }, SUBMIT],
            }
          : {}),
      }),
      fill: () => {
        put = true;
        return answered();
      },
    };
    const remembered: Remembered = { newWords: true };

    expect((await run({ page: elsewhere, turns: [FILL, press] }, remembered))?.ending).toEqual({
      why: 'sent',
    });
  });
});
