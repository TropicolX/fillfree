import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { Field } from '../../page/snapshot/fields';
import type { Hook } from '../../research/hooks';
import { application, field, panel, settled, TITLE } from './application-world';
import { cardsFor, type Card } from './cards';
import type { World } from './panel-world';

/*
 * An employer that asks applicants not to use AI (SPEC 2.4: "fillfree warns plainly and lets the
 * person decide"; DESIGN 6, "An employer that asks for no AI"): the panel says so, and until they
 * choose their AI, nothing of the application goes to it.
 */

const GAP = 'Please explain any gaps in your employment history.';
const THEIRS = 'I took eight months off to look after my dad after his operation.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const RULE = 'Please do not use AI tools to write your answers.';
const OTHER = 'https://jobs.example/harbourline/night-ferry';
const WEEK: Hook = {
  words: 'the four-day week',
  said: 'the four-day week',
  passage: 'Our crews work a four-day week.',
  source: 'posting',
};

/** A form asking why the company, and one asking an opinion. */
const WHY = () => [
  field('e1', 'First name'),
  field('e5', 'Why do you want to work at Harbour Ferries?', { kind: 'longText', required: true }),
];
const OPINION = () => [
  field('e1', 'First name'),
  field('e5', 'What is your take on pair programming?', { kind: 'longText', required: true }),
];

/** A form asking for a time they disagreed, and a story of theirs that answers it. */
const DISAGREED = () => [
  field('e1', 'First name'),
  field('e5', 'Tell us about a time you disagreed with a teammate.', {
    kind: 'longText',
    required: true,
  }),
];
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: TOLD,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The posting's hooks, its company's site and a web search, each there for the why card. */
const offered = (world: World) => {
  world.postings[ADDRESS] = [WEEK];
  world.sites[ADDRESS] = { domain: 'harbourferries.example', allowed: true };
  world.searches[ADDRESS] = { name: 'Harbour Ferries', account: 'Anthropic', price: 0.02 };
};

/**
 * The panel beside a form, one asking about a gap unless a test gives its own, at a posting that
 * may ask for no AI, with the world as the test sets it, looked at once.
 */
async function looked({
  ai = true,
  posting,
  chose,
  fields = [],
  form = [
    field('e1', 'First name'),
    field('e6', GAP, { kind: 'longText', limits: { maxLength: 600 } }),
    ...fields,
  ],
  set,
}: {
  ai?: boolean;
  posting?: string;
  chose?: NoAiChoice;
  fields?: Field[];
  form?: Field[];
  set?: (world: World) => void;
} = {}) {
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: ADDRESS,
  };
  made.world.companies[ADDRESS] = { name: 'Harbour Ferries', names: ['Harbour Ferries'] };
  if (posting !== undefined) made.world.noAiSaid[ADDRESS] = posting;
  if (chose !== undefined) made.world.noAiChosen['Harbour Ferries'] = chose;
  if (ai) made.world.hasAi = true;
  set?.(made.world);
  made.app.start();
  await settled();
  return made;
}

type Made = Awaited<ReturnType<typeof looked>>;

/** The gap's card, as the panel shows it. */
function gapCard(made: Made): Card {
  const card = cardsFor(application(made.app.seen()).steps).find(({ id }) => id === 'e6');
  if (card === undefined) throw new Error('No card asks about the gap.');
  return card;
}

/** Asks for the gap's answer in a tone, as the card's link does: their AI's only way in here. */
const toned = (made: Made) => made.app.tone(gapCard(made), THEIRS, new AbortController().signal);

describe('an employer that asks for no AI, on the panel (SPEC 2.4)', () => {
  it('says the posting’s rule, and asks their AI nothing for the application until they choose', async () => {
    const made = await looked({ posting: RULE });
    const seen = application(made.app.seen());

    expect(seen.noAi).toEqual({ said: RULE, company: 'Harbour Ferries' });
    expect(seen.canTone).toBe(false);
    expect(await toned(made)).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('reads the rule in the form’s own words too, where the posting says nothing', async () => {
    const hint = 'Answer in your own words. You must not use AI for any of these.';
    const made = await looked({
      fields: [field('e7', 'Why Harbour Ferries?', { kind: 'longText', hint })],
    });

    expect(application(made.app.seen()).noAi).toEqual({
      said: 'You must not use AI for any of these.',
      company: 'Harbour Ferries',
    });
    expect(application(made.app.seen()).canTone).toBe(false);
  });

  it('holds their AI where they chose to write the answers themselves at the company', async () => {
    const made = await looked({ posting: RULE, chose: 'myself' });

    expect(application(made.app.seen()).noAi).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'myself',
    });
    expect(await toned(made)).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('lets their AI write where they chose to use it at the company', async () => {
    const made = await looked({ posting: RULE, chose: 'their-ai' });

    expect(application(made.app.seen()).noAi).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'their-ai',
    });
    expect(application(made.app.seen()).canTone).toBe(true);
    expect(await toned(made)).toEqual(made.world.written);
    expect(made.world.writings).toHaveLength(1);
  });

  it('says nothing, and holds nothing, where nothing asks for no AI', async () => {
    const made = await looked();

    expect(application(made.app.seen()).noAi).toBeNull();
    expect(application(made.app.seen()).canTone).toBe(true);
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('says nothing without an AI, as there’s nothing to decide', async () => {
    const made = await looked({ ai: false, posting: RULE });

    expect(application(made.app.seen()).noAi).toBeNull();
  });

  it('lets their AI go again at the next page that doesn’t ask', async () => {
    const made = await looked({ posting: RULE });
    expect(application(made.app.seen()).canTone).toBe(false);

    made.world.noAiSaid = {};
    made.world.changed();
    await settled();

    expect(application(made.app.seen()).noAi).toBeNull();
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('reads the why card’s hooks in the posting’s own words, and offers no site or search, until they choose their AI', async () => {
    const pressed = async (chose?: NoAiChoice) => {
      const { app, world } = await looked({
        posting: RULE,
        form: WHY(),
        set: offered,
        ...(chose === undefined ? {} : { chose }),
      });
      app.readSite();
      app.searchWeb();
      await settled();
      return [world.hooksWithAi, world.sitesFound, world.searchesFound];
    };

    expect(await pressed()).toEqual([[false], [], []]);
    expect(await pressed('their-ai')).toEqual([[true], [ADDRESS], [ADDRESS]]);
  });

  it('asks their AI for no views until they choose', async () => {
    const asked = async (chose?: NoAiChoice) => {
      const { app, world } = await looked({
        posting: RULE,
        form: OPINION(),
        set: (each) => {
          each.views = ['For it, with limits'];
        },
        ...(chose === undefined ? {} : { chose }),
      });
      await app.fill();
      await settled();
      return world.viewsAsked.length;
    };

    expect(await asked()).toBe(0);
    expect(await asked('their-ai')).toBe(1);
  });

  it('asks for the why card’s hooks, site and search once they choose their AI, and offers none of what it found once they write their own', async () => {
    const { app, world } = await looked({ posting: RULE, form: WHY(), set: offered });
    const tap = () => application(app.seen()).tap;
    expect([world.hooksWithAi, world.sitesFound, world.searchesFound]).toEqual([[false], [], []]);

    world.noAiChosen['Harbour Ferries'] = 'their-ai';
    world.changed();
    await settled();
    expect([world.hooksWithAi, world.sitesFound, world.searchesFound]).toEqual([
      [false, true],
      [ADDRESS],
      [ADDRESS],
    ]);
    expect([tap()?.site?.step, tap()?.search?.step]).toEqual(['ask', 'ask']);

    world.noAiChosen['Harbour Ferries'] = 'myself';
    world.changed();
    await settled();
    expect([tap()?.site, tap()?.search]).toEqual([undefined, undefined]);
    expect(world.hooksWithAi).toEqual([false, true]);
  });

  it('sorts no question its wording doesn’t until they choose their AI', async () => {
    const UNCLEAR = 'What will the crossing crew learn from you?';
    const made = await looked({
      posting: RULE,
      form: [field('e1', 'First name'), field('e5', UNCLEAR, { kind: 'longText', required: true })],
      set: (world) => {
        world.sorts[UNCLEAR] = { kind: 'a-time-when', asked: true, taps: [] };
      },
    });
    expect(made.world.sortsAsked).toEqual([]);

    await made.app.chooseNoAi('their-ai');
    await settled();
    await settled();
    expect(made.world.sortsAsked).toEqual([UNCLEAR]);
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e5' });
  });

  it('reads an optional question as its card shows only while their AI isn’t held, and once it’s let go', async () => {
    const CHARTS = 'Which charting packages have you worked with?';
    const made = await looked({
      posting: RULE,
      chose: 'their-ai',
      form: [field('e1', 'First name'), field('e5', CHARTS, { kind: 'longText' })],
      set: (world) => {
        world.sorts[CHARTS] = { kind: 'skill-check', asked: true, taps: ['Tidewater', 'Seamark'] };
      },
    });
    const taps = () => application(made.app.seen()).ownTaps;
    expect(taps()).toEqual({ e5: { is: 'unread' } });

    // Its card shows as their AI is held, before the look that follows, and again after it.
    const writing = made.app.chooseNoAi('myself');
    made.app.readCard('e5');
    await writing;
    await settled();
    made.app.readCard('e5');
    await settled();
    expect(made.world.sortsAsked).toEqual([]);
    expect(taps()).toEqual({});

    await made.app.chooseNoAi('their-ai');
    await settled();
    expect(taps()).toEqual({ e5: { is: 'unread' } });
    made.app.readCard('e5');
    await settled();
    await settled();
    expect(made.world.sortsAsked).toEqual([CHARTS]);
    expect(taps()).toEqual({ e5: { is: 'read', onResume: [], others: ['Tidewater', 'Seamark'] } });
  });

  it('asks for an opinion card’s views once they choose their AI, and offers them no more once they write their own', async () => {
    const { app, world } = await looked({
      posting: RULE,
      form: OPINION(),
      set: (each) => {
        each.views = ['For it, with limits'];
      },
    });
    await app.fill();
    await settled();
    const views = () => application(app.seen()).tap?.asks.some(({ id }) => id === 'view');
    expect([world.viewsAsked.length, views()]).toEqual([0, false]);

    world.noAiChosen['Harbour Ferries'] = 'their-ai';
    world.changed();
    await settled();
    expect([world.viewsAsked.length, views()]).toEqual([1, true]);

    world.noAiChosen['Harbour Ferries'] = 'myself';
    world.changed();
    await settled();
    expect([world.viewsAsked.length, views()]).toEqual([1, false]);
  });

  it('asks for a how-you-work card’s ways of working once they choose their AI, and offers them no more once they write their own', async () => {
    const { app, world } = await looked({
      posting: RULE,
      form: [
        field('e1', 'First name'),
        field('e5', 'How do you prioritise when everything is urgent?', {
          kind: 'longText',
          required: true,
        }),
      ],
      set: (each) => {
        each.ways = { does: ['Sort by deadline', 'Ask what matters most'], uses: [] };
      },
    });
    await app.fill();
    await settled();
    const ways = () => application(app.seen()).tap?.asks.some(({ id }) => id === 'what');
    expect([world.waysAsked.length, ways()]).toEqual([0, false]);

    world.noAiChosen['Harbour Ferries'] = 'their-ai';
    world.changed();
    await settled();
    expect([world.waysAsked.length, ways()]).toEqual([1, true]);

    world.noAiChosen['Harbour Ferries'] = 'myself';
    world.changed();
    await settled();
    expect([world.waysAsked.length, ways()]).toEqual([1, false]);
  });

  it('shows nothing their AI gives once they choose to write their own while it was on its way', async () => {
    const hooks: (() => void)[] = [];
    const reads: (() => void)[] = [];
    const runs: (() => void)[] = [];
    const why = await looked({
      posting: RULE,
      chose: 'their-ai',
      form: WHY(),
      set: (world) => {
        offered(world);
        world.siteReads[ADDRESS] = { read: true, hooks: [WEEK], planted: [] };
        world.searchRuns[ADDRESS] = { read: true, hooks: [WEEK], planted: [] };
        world.hooksHeld = hooks;
        world.sitesHeld = reads;
        world.searchesHeld = runs;
      },
    });
    why.app.readSite();
    why.app.searchWeb();
    await settled();
    why.world.noAiChosen['Harbour Ferries'] = 'myself';
    why.world.changed();
    await settled();
    // Their AI's hooks, its site's and its search's come; the posting's own in code are still read.
    for (const go of [hooks[0], ...reads, ...runs]) go?.();
    await settled();
    const tap = application(why.app.seen()).tap;
    expect([tap?.hooks, tap?.site, tap?.search]).toEqual(['reading', undefined, undefined]);

    const views: (() => void)[] = [];
    const opinion = await looked({
      posting: RULE,
      chose: 'their-ai',
      form: OPINION(),
      set: (world) => {
        world.views = ['For it, with limits'];
        world.viewsHeld = views;
      },
    });
    await opinion.app.fill();
    await settled();
    opinion.world.noAiChosen['Harbour Ferries'] = 'myself';
    opinion.world.changed();
    await settled();
    for (const go of views) go();
    await settled();
    expect(application(opinion.app.seen()).tap?.asks.some(({ id }) => id === 'view')).toBe(false);
  });

  it('has their AI write a question’s draft once they choose it, and puts back the story’s own words once they write their own', async () => {
    // As the form is read, and with the question's own card up.
    for (const isUp of [false, true]) {
      const { app, world } = await looked({
        posting: RULE,
        form: DISAGREED(),
        set: (each) => {
          each.bank = [STORY];
        },
      });
      const draft = () => application(app.seen()).drafts.find(({ id }) => id === 'e5');
      if (isUp) await app.fill();
      expect(draft()).toMatchObject({ state: 'own', words: TOLD });

      world.noAiChosen['Harbour Ferries'] = 'their-ai';
      world.changed();
      await settled();
      expect(draft()?.state).toBe('waiting');
      await app.writeDraft('e5');
      expect(draft()).toMatchObject({ state: 'written', words: 'I swapped the ferry rota round.' });

      world.noAiChosen['Harbour Ferries'] = 'myself';
      world.changed();
      await settled();
      await app.writeDraft('e5');
      expect(draft()).toMatchObject({ state: 'own', words: TOLD });
      expect(world.writings).toHaveLength(1);
    }
  });

  it('lets go of a draft their AI is writing once they choose to write their own, and keeps what comes off the card', async () => {
    const writes: (() => void)[] = [];
    const { app, world } = await looked({
      posting: RULE,
      chose: 'their-ai',
      form: DISAGREED(),
      set: (each) => {
        each.bank = [STORY];
        each.writingsHeld = writes;
        // Their AI answers even once it's let go, as a request already sent may.
        each.writtenLate = true;
      },
    });
    const draft = () => application(app.seen()).drafts.find(({ id }) => id === 'e5');
    const writing = app.writeDraft('e5');
    await settled();
    expect(draft()?.state).toBe('writing');

    world.noAiChosen['Harbour Ferries'] = 'myself';
    world.changed();
    await settled();
    for (const go of writes) go();
    await writing;
    await settled();

    expect(world.writings.map(({ signal }) => signal.aborted)).toEqual([true]);
    expect(draft()).toMatchObject({ state: 'own', words: TOLD });
  });

  it('keeps a reason given on their AI’s draft off the card once they choose to write their own', async () => {
    const reasons: (() => void)[] = [];
    const { app, world } = await looked({
      posting: RULE,
      chose: 'their-ai',
      form: DISAGREED(),
      set: (each) => {
        each.bank = [STORY];
        each.reasonsHeld = reasons;
      },
    });
    const draft = () => application(app.seen()).drafts.find(({ id }) => id === 'e5');
    await app.writeDraft('e5');
    const giving = app.notQuite('e5', 'much');
    await settled();

    world.noAiChosen['Harbour Ferries'] = 'myself';
    world.changed();
    await settled();
    for (const go of reasons) go();
    await giving;
    await settled();

    expect(draft()).toMatchObject({ state: 'own', words: TOLD });
  });

  it('keeps the draft of a story told on its card through a look where their AI is as it was', async () => {
    const { app, world } = await looked({
      form: DISAGREED(),
      set: (each) => {
        each.storiesInBank = true;
      },
    });
    expect(application(app.seen()).story).toMatchObject({ id: 'e5' });
    const started = { words: TOLD, by: 'them' } as const;
    await app.tellStory({ started, did: null, ended: null }, undefined);

    world.changed();
    await settled();
    await app.writeDraft('e5');

    // Still the draft of the story told there, known to answer the question.
    expect(world.writings.map(({ answering }) => answering.answersIt)).toEqual([true]);
  });
});

describe('their choice where an employer asks for no AI (SPEC 2.4; DESIGN 6)', () => {
  it('keeps “Write my own answers” for the company, and holds their AI', async () => {
    const made = await looked({ posting: RULE });

    await made.app.chooseNoAi('myself');
    await settled();

    expect(made.world.noAiKept).toEqual([['Harbour Ferries', 'myself']]);
    expect(application(made.app.seen()).noAi).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'myself',
    });
    expect(await toned(made)).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('keeps “Use my AI anyway” for the company, and lets their AI write', async () => {
    const made = await looked({ posting: RULE });

    await made.app.chooseNoAi('their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([['Harbour Ferries', 'their-ai']]);
    expect(application(made.app.seen()).canTone).toBe(true);
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('holds their AI as soon as they choose to write their own, before the page is looked at again', async () => {
    const made = await looked({ posting: RULE, chose: 'their-ai' });

    const choosing = made.app.chooseNoAi('myself');
    expect(await toned(made)).toBeUndefined();
    await choosing;

    expect(made.world.writings).toEqual([]);
  });

  it('lets no look begun before their choice say anything over it, at another of the company’s applications', async () => {
    const made = await looked({ posting: RULE, chose: 'their-ai' });
    // The page moves to another of the company's applications, which asks the same. Its look is
    // still on its way as they write their own, and their choice is still being kept.
    const here = made.world.beside;
    if (here.is !== 'application') throw new Error('The panel isn’t at an application.');
    const there = { ...here, address: OTHER };
    made.world.companies[OTHER] = { name: 'Harbour Ferries', names: ['Harbour Ferries'] };
    made.world.noAiSaid[OTHER] = RULE;
    made.world.beside = there;
    let land: () => void = () => undefined;
    made.world.pending.push(
      new Promise((go) => {
        land = () => {
          go(there);
        };
      }),
    );
    made.world.changed();
    const keeping: (() => void)[] = [];
    made.world.noAiKeepHeld = keeping;
    const choosing = made.app.chooseNoAi('myself');
    land();
    await settled();

    expect(await toned(made)).toBeUndefined();

    for (const go of keeping) go();
    await choosing;
    await settled();
    expect(made.world.noAiKept).toEqual([['Harbour Ferries', 'myself']]);
    expect(application(made.app.seen()).noAi?.chose).toBe('myself');
    expect(await toned(made)).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('holds the choice for that application alone where its company isn’t known', async () => {
    const made = await looked({
      posting: RULE,
      set: (world) => {
        world.companies = {};
        world.noAiSaid[OTHER] = RULE;
      },
    });

    await made.app.chooseNoAi('their-ai');
    await settled();
    expect(made.world.noAiKept).toEqual([]);
    expect(application(made.app.seen()).noAi).toEqual({ said: RULE, chose: 'their-ai' });
    expect(await toned(made)).toEqual(made.world.written);

    const { beside } = made.world;
    if (beside.is === 'application') made.world.beside = { ...beside, address: OTHER };
    made.world.changed();
    await settled();
    expect(application(made.app.seen()).noAi).toEqual({ said: RULE });
    expect(application(made.app.seen()).canTone).toBe(false);
  });

  it('names no company, and holds the choice for that application alone, where its name has no words', async () => {
    const made = await looked({
      posting: RULE,
      set: (world) => {
        world.companies[ADDRESS] = { name: '—', names: ['—'] };
      },
    });
    expect(application(made.app.seen()).noAi).toEqual({ said: RULE });

    await made.app.chooseNoAi('their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([]);
    expect(application(made.app.seen()).noAi).toEqual({ said: RULE, chose: 'their-ai' });
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('holds the choice at the application where keeping it for the company fails', async () => {
    const made = await looked({
      posting: RULE,
      set: (world) => {
        world.cannotKeep = true;
      },
    });

    await made.app.chooseNoAi('their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([]);
    expect(application(made.app.seen()).noAi?.chose).toBe('their-ai');
    // That it holds here alone is said.
    expect(application(made.app.seen()).said?.what).toBe('choice-unkept');
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('follows the company’s choice made at another of its applications, once it’s kept', async () => {
    const made = await looked({ posting: RULE });
    await made.app.chooseNoAi('myself');
    await settled();

    // At another application of theirs they changed it, and it was kept for the company.
    made.world.noAiChosen['Harbour Ferries'] = 'their-ai';
    made.world.changed();
    await settled();

    expect(application(made.app.seen()).noAi?.chose).toBe('their-ai');
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('shows both choices again at “Change”, their AI as it was until they press one, then keeps the new one in place of the old', async () => {
    const made = await looked({ posting: RULE, chose: 'their-ai' });

    made.app.changeNoAi();
    expect(application(made.app.seen()).noAi).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'their-ai',
      changing: true,
    });
    made.world.changed();
    await settled();
    expect(application(made.app.seen()).noAi?.changing).toBe(true);
    expect(await toned(made)).toEqual(made.world.written);

    await made.app.chooseNoAi('myself');
    await settled();
    expect(application(made.app.seen()).noAi).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'myself',
    });
    expect(made.world.noAiChosen).toEqual({ 'Harbour Ferries': 'myself' });
    expect(await toned(made)).toBeUndefined();
    expect(made.world.writings).toHaveLength(1);
  });

  it('has nothing to choose or change where nothing asks for no AI', async () => {
    const made = await looked();
    const before = made.app.seen();

    made.app.changeNoAi();
    await made.app.chooseNoAi('myself');
    await settled();

    expect(made.app.seen()).toBe(before);
    expect(made.world.noAiKept).toEqual([]);
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('keeps a choice made where the agent’s run stopped for the company it named, and the panel follows it', async () => {
    const made = await looked({ posting: RULE });

    await made.app.chooseNoAiFor(ADDRESS, 'Harbour Ferries', 'their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([['Harbour Ferries', 'their-ai']]);
    expect(application(made.app.seen()).noAi?.chose).toBe('their-ai');
    expect(await toned(made)).toEqual(made.world.written);
  });

  it('keeps it for the page alone where the agent’s run named no company, for the run to read there', async () => {
    const made = await looked({
      posting: RULE,
      set: (world) => {
        world.companies = {};
      },
    });

    await made.app.chooseNoAiFor(ADDRESS, undefined, 'their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([]);
    expect(made.app.noAiChosenHere(ADDRESS)).toBe('their-ai');
    expect(application(made.app.seen()).noAi?.chose).toBe('their-ai');
  });

  it('has nothing to choose once the panel has left the application that asked', async () => {
    const made = await looked({ posting: RULE });
    made.world.beside = { is: 'elsewhere' };
    made.world.changed();
    await settled();

    await made.app.chooseNoAi('their-ai');
    await settled();

    expect(made.world.noAiKept).toEqual([]);
    expect(made.app.seen()).toEqual({ is: 'elsewhere' });
  });
});
