import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { BankEntry } from '../bank/entry';
import { opensStock } from './as-a-letter';
import { checkedAnswer, writeAnswer } from './checked';
import { SUMS_WORDS, UNCONFIRMED } from './figures';
import { fromSteps } from './from-taps';
import { typedOnCard, type Answering, type Told } from './write';

/** A made-up deck officer's story, as the story card keeps one. */
const STORY = 'Two of the crew left in launch week, so I ran the handover and we sailed on time.';
const ONE_PART = 'Tell us about a time you kept a project on track to a deadline.';
const TWO_PARTS =
  'Tell us about a time you kept a project on track to a deadline. What did you learn?';

function entry(fields: Record<string, unknown> = {}): Told {
  return BankEntry.parse({
    id: 'story-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    words: STORY,
    ...fields,
  }) as Told;
}

const answering = (question: string, fields: Record<string, unknown> = {}): Answering => ({
  question,
  entry: entry(fields),
});

const check = (parts: string[], to: Answering = answering(ONE_PART)) =>
  checkedAnswer({ parts }, to);

describe('a draft as code takes it', () => {
  it('takes a passage a part as plain text, joined by a blank line', () => {
    expect(
      check(
        [
          '**When** two of the  crew left,   I ran the handover.',
          '“I learned to ask for help early.”',
        ],
        answering(TWO_PARTS),
      ),
    ).toEqual({
      ok: true,
      words: 'When two of the crew left, I ran the handover.\n\nI learned to ask for help early.',
      broken: [],
    });
  });

  it('takes bold off only where it’s a pair round words', () => {
    const code = 'I wrote the __init__ method and passed **kwargs through.';
    expect(check([code])).toMatchObject({ ok: true, words: code });
  });

  it('takes no draft that leaves a part out', () => {
    expect(check(['I ran the handover.'], answering(TWO_PARTS))).toEqual({
      ok: false,
      why: 'a part left out',
    });
    expect(check(['I ran the handover.', ' '], answering(TWO_PARTS))).toEqual({
      ok: false,
      why: 'a part left out',
    });
  });

  it('holds a draft to the parts not left for them to write', () => {
    const left = { ...answering(TWO_PARTS), leftToThem: ['What did you learn?'] };
    expect(check(['I ran the handover.'], left)).toMatchObject({ ok: true });
  });

  it('takes a figure from what they said for a part as theirs', () => {
    const why = answering('Why us? How many crossings have you run?', {
      shelf: 'why',
      words: '',
      taps: ['Growth'],
    });
    const parts = ['I want to grow.', 'I’ve run 40 crossings.'];
    expect(check(parts, why)).toEqual({ ok: false, why: 'a figure they never gave' });
    const told = {
      ...why,
      theirParts: [{ part: 'How many crossings have you run?', words: 'about 40 crossings' }],
    };
    expect(check(parts, told)).toMatchObject({ ok: true });
  });

  it('takes a sum they gave for a part said by its size', () => {
    const why = answering('Why us? What have you run?', {
      shelf: 'why',
      words: '',
      taps: ['Growth'],
    });
    const told = {
      ...why,
      theirParts: [{ part: 'What have you run?', words: 'a £250,000 refit' }],
    };
    expect(check(['I want to grow.', 'I ran a six-figure refit.'], told)).toMatchObject({
      ok: true,
    });
  });

  it('takes a letter’s greeting, opening and sign-off off, and no draft that’s only a letter', () => {
    const letter = [
      'Dear Berth 7 Ferries team,',
      'I am writing to apply for the deck officer role. When two of the crew left in launch week, I ran the handover.',
      '',
      'Thank you for reading about my time on the crossing.',
      '',
      'Best regards,',
      'Jo Ferris',
    ].join('\n');
    expect(check([letter])).toEqual({
      ok: true,
      words: 'When two of the crew left in launch week, I ran the handover.',
      broken: [],
    });
    expect(check(['I’m excited to apply! Thank you for the opportunity.'])).toEqual({
      ok: false,
      why: 'only a letter',
    });
    // A last line that only starts as a sign-off does is the answer's.
    const kept = 'We sailed on time.\nThanks to that night, I always plan the handover first.';
    expect(check([kept])).toMatchObject({ ok: true, words: kept });
  });

  it('takes a greeting off whole, with a title or whom it’s to, and keeps the answer after it', () => {
    for (const greeted of [
      'Dear Mr. Pennant,\nI ran the handover.',
      'Hello, hiring team! I ran the handover.',
      'Hi there. I ran the handover.',
      'Dear team, I ran the handover.',
      'Hello, I ran the handover.',
    ]) {
      expect([greeted, check([greeted])]).toEqual([
        greeted,
        { ok: true, words: 'I ran the handover.', broken: [] },
      ]);
    }
    // Only a word that says who is taken after a greeting's comma, so the answer's start stays.
    const kept: readonly (readonly [greeted: string, answer: string])[] = [
      ['Hi, I’m Jo, and I ran the handover.', 'I’m Jo, and I ran the handover.'],
      ['Hello, In March, I ran the handover.', 'In March, I ran the handover.'],
      ['Hello, I lead a team, and I ran the handover.', 'I lead a team, and I ran the handover.'],
      ['Hello, I led a small team: we sailed on time.', 'I led a small team: we sailed on time.'],
      ['Dear team, In launch week, I ran the handover.', 'In launch week, I ran the handover.'],
      ['Hello, Berth 7 Ferries team! I ran the handover.', 'I ran the handover.'],
      // Whom it's to only after a greeting that's its word alone: this one has named them.
      [
        'Dear Ms. Rowe, The Harbour Ferries team: I led it through launch week.',
        'The Harbour Ferries team: I led it through launch week.',
      ],
      // And after a comma only where a new sentence follows.
      ['Hello, our team, which I led, sailed on time.', 'Our team, which I led, sailed on time.'],
      // A greeting is names and words that say who: at any other word, nothing is taken.
      [
        'Hi everyone I ran the handover when two of the crew left.',
        'Hi everyone I ran the handover when two of the crew left.',
      ],
      [
        'Hi everyone I ran the handover. We sailed on time.',
        'Hi everyone I ran the handover. We sailed on time.',
      ],
      ['Hi I’m Jo. I ran the handover.', 'Hi I’m Jo. I ran the handover.'],
      ['Dear Sir or Madam,\nI ran the handover.', 'I ran the handover.'],
    ];
    for (const [greeted, answer] of kept) {
      expect([greeted, check([greeted])]).toMatchObject([greeted, { words: answer }]);
    }
  });

  it('says whether a passage opens as a letter or a stock reply, as code takes off', () => {
    for (const stock of [
      'I am writing to apply for the deck officer role. I ran the handover.',
      'Dear hiring team, I ran the handover.',
      'Of course, I ran the handover.',
      'Thank you for asking. I ran the handover.',
      'As an experienced deck officer, I ran the handover.',
    ]) {
      expect(opensStock(stock), stock).toBe(true);
    }
    for (const answer of [STORY, 'I am the one who ran the handover.', 'Dear to me is the crew.']) {
      expect(opensStock(answer), answer).toBe(false);
    }
  });

  it('takes a stock lead-in off the first sentence, and keeps the rest of it', () => {
    const led: readonly (readonly [written: string, answer: string])[] = [
      [
        'Of course, the radar failed in launch week, so I ran the handover. We sailed on time.',
        'The radar failed in launch week, so I ran the handover. We sailed on time.',
      ],
      [
        'As an experienced deck officer, I ran the handover when two of the crew left.',
        'I ran the handover when two of the crew left.',
      ],
      ['Sure, I ran the handover.', 'I ran the handover.'],
      ['With 10 years at sea, I ran the handover.', 'I ran the handover.'],
      ['Certainly! I’m excited to apply. I ran the handover.', 'I ran the handover.'],
    ];
    for (const [written, answer] of led) {
      expect([written, check([written])]).toEqual([
        written,
        { ok: true, words: answer, broken: [] },
      ]);
    }
  });

  it('takes the question’s premise said back off the first sentence, where the rest reads alone', () => {
    const saidBack: readonly (readonly [written: string, answer: string])[] = [
      [
        'I think I’d be a good fit for this role because I like clear data. I ran the reports.',
        'I like clear data. I ran the reports.',
      ],
      ["I'm a great fit because I ran the handover.", 'I ran the handover.'],
      ['I think I would fit in well here, because the team is small.', 'The team is small.'],
      ['Creo que encajo bien porque aquí puedo seguir creciendo.', 'Aquí puedo seguir creciendo.'],
      [
        'Creo que encajo bien en este puesto porque me gusta trabajar con datos claros.',
        'Me gusta trabajar con datos claros.',
      ],
      [
        'Je pense être un bon candidat pour ce poste car j’ai mené la passation.',
        'J’ai mené la passation.',
      ],
      ['Je suis la bonne personne parce qu’il faut du calme à bord.', 'Il faut du calme à bord.'],
      [
        'Acho que sou uma boa opção para esta vaga porque gosto de dados claros.',
        'Gosto de dados claros.',
      ],
      [
        'Penso di essere la persona giusta per questo ruolo perché amo i dati chiari.',
        'Amo i dati chiari.',
      ],
    ];
    for (const [written, answer] of saidBack) {
      expect([written, check([written])]).toEqual([
        written,
        { ok: true, words: answer, broken: [] },
      ]);
    }
    const kept = [
      'I think the radar failed because nobody owned it.',
      'I’d be a good fit for a smaller team, and this is one.',
      // "Because of" is a preposition: what follows it isn't a sentence.
      'I’m a great fit for this role because of my time at sea.',
      'I think I’d fit in well here because of the small team.',
      'Creo que el radar falló porque nadie lo revisaba.',
      // German puts the verb last after "weil", so what follows can't stand alone.
      'Ich glaube, ich passe gut zu dieser Stelle, weil ich gern mit Daten arbeite.',
    ];
    for (const written of kept) {
      expect([written, check([written])]).toEqual([
        written,
        { ok: true, words: written, broken: [] },
      ]);
    }
  });

  it('puts passages past the question’s parts on its last part, and drops none', () => {
    expect(check(['I ran the handover.', 'We sailed on time.'])).toEqual({
      ok: true,
      words: 'I ran the handover.\n\nWe sailed on time.',
      broken: [],
    });
    expect(check(['Dear team,', 'I ran the handover.'])).toEqual({
      ok: true,
      words: 'I ran the handover.',
      broken: [],
    });
    expect(
      check(
        ['I ran the handover.', 'I learned to ask early.', 'And to plan the handover first.'],
        answering(TWO_PARTS),
      ),
    ).toEqual({
      ok: true,
      words: 'I ran the handover.\n\nI learned to ask early.\n\nAnd to plan the handover first.',
      broken: [],
    });
  });

  it('takes no list unless the question asks for bullet points', () => {
    const points = '- Checked the radar\n- Briefed the crew';
    expect(check([points])).toEqual({ ok: false, why: 'a list' });
    expect(
      check([points], answering('List the checks you make before a crossing, in bullet points.')),
    ).toEqual({ ok: true, words: points, broken: [] });
  });

  it('takes no draft that leaves a gap in brackets for them to fill, in any language', () => {
    for (const gap of [
      'I ran the handover for [the vessel’s name] and we sailed on time.',
      'I ran the handover for [X] and we sailed on time.',
      'I ran the handover and we sailed on time. [Add how it ended here.]',
      'Llevé el relevo y zarpamos a tiempo. [Aquí falta un reto concreto de tu experiencia.]',
    ]) {
      expect(check([gap]), gap).toEqual({ ok: false, why: 'a gap left for them' });
    }
  });

  it('takes brackets on a word, as code has them, a cut in a quote, and brackets they gave', () => {
    const indexed = 'I fixed the rota[i] lookup, and we sailed on time.';
    expect(check([indexed])).toEqual({ ok: true, words: indexed, broken: [] });
    const cut = 'The skipper said the rota […] would hold, and we sailed on time.';
    expect(check([cut])).toEqual({ ok: true, words: cut, broken: [] });
    const theirs = 'I ran the handover [as acting mate] and we sailed on time.';
    expect(
      check([theirs], answering(ONE_PART, { words: `${STORY} I did it [as acting mate].` })),
    ).toEqual({ ok: true, words: theirs, broken: [] });
  });

  it('takes no figure they never gave: from the facts they confirmed where it has facts, else from their words', () => {
    const heard = answering(ONE_PART, {
      words:
        'Four of the crew were off sick, so I rewrote the rota and we kept 30 crossings a day.',
      facts: [
        { id: 'f1', text: 'kept 30 crossings a day', confirmed: true },
        { id: 'f2', text: '4 of the crew off sick', confirmed: false },
      ],
    });
    expect(check(['I rewrote the rota, and we kept 30 crossings a day.'], heard)).toMatchObject({
      ok: true,
    });
    expect(check(['With 4 of the crew off sick, I rewrote the rota.'], heard)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });

    const told = answering(ONE_PART, {
      words: 'Two weeks before the timetable changed, I rewrote the rota.',
    });
    expect(check(['With 2 weeks to go, I rewrote the rota.'], told)).toMatchObject({ ok: true });
    expect(check(['With three weeks to go, I rewrote the rota.'], told)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });

    // A sum sent by how big it is may be said so, unless they keep their sums as told.
    const saved = answering(ONE_PART, { words: 'We saved £30k on fuel that winter.' });
    expect(check(['We saved a five-figure sum on fuel.'], saved)).toMatchObject({ ok: true });
    expect(check(['We saved £31k on fuel.'], saved)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
    // Only as a size: a count made up that matches a sum's figures is still refused.
    const crew = answering(ONE_PART, { words: 'We saved £240k on fuel and trained 4 deckhands.' });
    expect(check(['We saved a six-figure sum and trained 4 deckhands.'], crew)).toMatchObject({
      ok: true,
    });
    expect(check(['We saved a six-figure sum and trained 6 deckhands.'], crew)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
    expect(check(['We saved a seven-figure sum and trained 4 deckhands.'], crew)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
    const exact = answering(ONE_PART, {
      words: 'We saved £30k on fuel that winter.',
      exactFigures: true,
    });
    expect(check(['We saved a five-figure sum on fuel.'], exact)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });

    // The question's own figures, where and when it happened and what they tapped are theirs too,
    // and "one" is too common a word to be a claim.
    const dated = answering('Tell us about a time you had 2 days to fix something.', {
      words: 'The radar failed before the winter timetable, and I got it fixed.',
      when: { start: '2023', end: null },
      where: { kind: 'job', name: 'Berth 7 Ferries' },
      taps: ['About 12 hours'],
    });
    expect(
      check(
        [
          'In 2023 at Berth 7 Ferries I had 2 days, about 12 hours of it at sea, and one night spare.',
        ],
        dated,
      ),
    ).toMatchObject({ ok: true });

    // The company's hooks they ticked on a why card, in its own words, as its figures.
    const why: Answering = {
      ...answering('Why do you want to work here?', {
        shelf: 'why',
        words: 'I grew up on the ferries.',
      }),
      ticked: ['the four-day week', 'We keep 12 islands connected all year.'],
    };
    expect(
      check(['A 4-day week and 12 islands kept connected stand out to me.'], why),
    ).toMatchObject({ ok: true });
    expect(check(['A four-day week on 14 islands stands out to me.'], why)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
  });

  it('reads "the two" that points back at what it named as no figure, and "the two crews" as one', () => {
    const told = answering(ONE_PART, { words: 'I rewrote the rota and the handover notes.' });
    for (const back of [
      'I rewrote the rota and the handover notes, and the two go together.',
      'The rota and the notes: I kept the two in step.',
      'I had to choose between the two.',
      'The rota, the notes and the timetable: these three were mine.',
    ])
      expect(check([back], told), back).toMatchObject({ ok: true });
    for (const count of [
      'I rewrote the rota for the two crews.',
      'The two of us rewrote the rota.',
      'I rewrote the rota in two weeks.',
      'I led the ten in my team.',
      'I hired the twelve and trained them.',
      'I led the ten.',
    ])
      expect(check([count], told), count).toEqual({ ok: false, why: 'a figure they never gave' });
  });

  it('takes no draft that copies a figure held back as it was sent', () => {
    const told = answering(ONE_PART, {
      words: 'Two researchers ran the review, and I rewrote it.',
      facts: [{ id: 'f1', text: 'Rewrote the review', confirmed: true }],
    });
    expect(check([`${UNCONFIRMED} researchers ran the review, and I rewrote it.`], told)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
    expect(check(['The researchers ran the review, and I rewrote it.'], told)).toMatchObject({
      ok: true,
    });
  });

  it('holds a draft to the figures they confirmed as their language writes them', () => {
    const contado = answering(ONE_PART, {
      words: 'Lanzamos el juego en México y llegamos a 200.000 descargas, un 12,5 % más.',
      facts: [
        { id: 'f1', text: '200.000 descargas en el primer mes', confirmed: true },
        { id: 'f2', text: 'Un 12,5 % más que en Chile', confirmed: true },
      ],
    });
    expect(
      check(['We reached 200,000 downloads, 12.5% more than in Chile.'], contado),
    ).toMatchObject({ ok: true });
    expect(check(['We reached 200 downloads, 125 more than in Chile.'], contado)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
  });

  it('says which of the question’s rules the draft breaks', () => {
    expect(
      check(
        ['I kept calm. I called the harbour. We sailed on time.'],
        answering('In two sentences, tell us about a time you kept calm.'),
      ),
    ).toEqual({
      ok: true,
      words: 'I kept calm. I called the harbour. We sailed on time.',
      broken: [{ rule: { kind: 'most-sentences', count: 2 }, why: '3 sentences, over 2' }],
    });
  });
});

describe('a draft in a tone, as code takes it (SPEC 2.4)', () => {
  const GAP = 'Please explain any gaps in your employment history.';
  const THEIRS =
    'I took eight months off in 2024 to look after my dad after his operation. I did a first aid course while I was off, and I am ready to get back to work now.';
  const toned = (question = GAP, words = THEIRS): Answering => ({
    question,
    entry: typedOnCard(words),
    tone: 'brief and positive',
  });

  it('takes one no longer than their answer that names nothing they didn’t', () => {
    const draft =
      'In 2024 I took eight months off to care for my dad after his operation. I did a first aid course meanwhile, and I’m ready to get back to work.';
    expect(check([draft], toned())).toEqual({ ok: true, words: draft, broken: [] });
  });

  it('takes none longer than their answer, which brief never is', () => {
    expect(check([`${THEIRS} It taught me a lot.`], toned())).toEqual({
      ok: false,
      why: 'longer than theirs',
    });
  });

  it('takes none that names a place, an employer or a person they didn’t', () => {
    for (const draft of [
      'I took eight months off in 2024 to care for my dad in Bristol.',
      'I left Harbour Ferries in 2024 to care for my dad.',
      'In 2024 I cared for my dad, with help from Dr Okafor.',
    ]) {
      expect(check([draft], toned())).toEqual({ ok: false, why: 'a name they never gave' });
    }
  });

  it('takes a word with a capital that only starts a sentence, and a name they or the question give', () => {
    const question = 'Before you join Practice Studio, please explain any gaps in your employment.';
    const theirs =
      'I left Coastal Crossings in 2024 to look after my dad, and I am ready to work again.';
    const draft =
      'Caring for my dad came first. I left Coastal Crossings for it, and I’m ready for Practice Studio.';
    expect(check([draft], toned(question, theirs))).toMatchObject({ ok: true });
  });

  it('takes none with a figure they never gave, as every draft', () => {
    expect(check(['I took six months off in 2024 to care for my dad.'], toned())).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
  });

  it('holds only a draft in a tone to their answer’s length and names', () => {
    const draft = `${STORY} The crossing was to Bristol, and it went well for everyone on it.`;
    expect(check([draft])).toMatchObject({ ok: true });
  });
});

describe('writing an answer', () => {
  /** A note of theirs, as a story is told another way (`telling/tell.ts`). */
  const NOTE = { shelf: 'how-i-work' };
  function theirAi(steps: ScriptStep[]) {
    const provider = scriptedProvider(steps);
    const ask = <T>(task: Task<T>) =>
      runTask(task, {
        connected: [provider],
        log: { record: () => Promise.resolve() },
        retry: { sleep: () => Promise.resolve(), random: () => 0 },
      });
    return { provider, ask };
  }

  it('asks their AI once and checks what it gives; nothing where the request fails', async () => {
    const wrote = theirAi([{ value: { parts: ['Dear team, I ran the handover. I ran it.'] } }]);
    const noted = { ...answering(ONE_PART, NOTE), answersIt: true };
    expect(await writeAnswer(noted, wrote.ask)).toEqual({
      ok: true,
      words: 'I ran the handover. I ran it.',
      broken: [],
    });
    expect(wrote.provider.requests).toHaveLength(1);

    const failed = theirAi([{ error: new ProviderError('unavailable', 'The model was removed.') }]);
    expect(await writeAnswer(noted, failed.ask)).toBeUndefined();
  });

  it('holds a tone’s draft to their answer again once its tell-tales are rewritten', async () => {
    const question = 'What would you say is your greatest weakness?';
    const toned: Answering = {
      question,
      entry: typedOnCard(
        'I take on too much and then rush, so now I plan my week before I say yes.',
      ),
      tone: 'brief and positive',
    };
    // Its buzzword is rewritten in more words than their answer leaves room for.
    const wrote = theirAi([
      { value: { parts: ['I take on too much and rush. Now I plan my week and leverage it.'] } },
      {
        value: {
          sentences: ['Now I plan out my whole week with care before I say yes to more.'],
        },
      },
    ]);
    expect(await writeAnswer(toned, wrote.ask)).toEqual({ ok: false, why: 'longer than theirs' });
    expect(wrote.provider.requests).toHaveLength(2);
  });

  it('holds a tone’s draft to a rule the hint under the question sets', async () => {
    const toned: Answering = {
      question: 'What would you say is your greatest weakness?',
      hint: 'In no more than 10 words.',
      entry: typedOnCard(
        'I take on too much and then rush, so now I plan my week before I say yes.',
      ),
      tone: 'brief and positive',
    };
    const draft = 'I take on too much, so now I plan my week first.';
    const wrote = theirAi([{ value: { parts: [draft] } }]);
    expect(await writeAnswer(toned, wrote.ask)).toEqual({
      ok: true,
      words: draft,
      broken: [{ rule: { kind: 'most-words', count: 10 }, why: '12 words, over 10' }],
    });
  });

  it('checks and rewrites a tone’s draft against only what was sent, not hooks it left out', async () => {
    const weakness = (ticked: string) => ({
      question: 'What would you say is your greatest weakness?',
      entry: typedOnCard(
        'I take on too much and then rush, so now I plan my week before I say yes.',
      ),
      tone: 'brief and positive' as const,
      ticked: [ticked],
    });
    // A figure only a ticked hook gives isn't one they gave here.
    const figured = theirAi([
      { value: { parts: ['I take on too much, so I plan my week across all 12 sites.'] } },
    ]);
    expect(await writeAnswer(weakness('You run 12 sites on the coast.'), figured.ask)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });

    // Nor does a hook vouch for a claim, and the rewrite is sent their answer alone.
    const HOOK = 'I led the night rota at Pier Cafe for a year.';
    const claimed = theirAi([
      { value: { parts: ['I take on too much, so now I led a plan for each week.'] } },
      { value: { sentences: ['I take on too much, so now I plan each week.'] } },
    ]);
    expect(await writeAnswer(weakness(HOOK), claimed.ask)).toEqual({
      ok: true,
      words: 'I take on too much, so now I plan each week.',
      broken: [],
    });
    expect(claimed.provider.requests).toHaveLength(2);
    expect(JSON.stringify(claimed.provider.requests)).not.toContain('night rota');
  });

  it('takes nothing where their AI says the note doesn’t answer the question, and asks no more', async () => {
    const adapted = answering('How do you adapt when a plan changes?', NOTE);
    const one = theirAi([{ value: { fits: false, parts: [] } }]);
    expect(await writeAnswer(adapted, one.ask)).toEqual({
      ok: false,
      why: 'not an answer to it',
    });
    expect(one.provider.requests).toHaveLength(1);
    // Where it answers it, it's written as any draft is.
    const fits = theirAi([{ value: { fits: true, parts: ['I rebuilt the rota overnight.'] } }]);
    expect(await writeAnswer(adapted, fits.ask)).toMatchObject({ ok: true });
  });

  it('sends nobody’s name and no sum as told for a card’s taps, and lets one be said by its size', async () => {
    const said =
      'My manager wanted to cut the early crossing. It was a six-figure cost and it lost money every year. I had a look at the user list in Knotwise and it was mostly the school run, so I asked for it to be kept.';
    const wrote = theirAi([{ value: { versions: [{ answer: said }] } }]);
    const steps = [
      {
        prompt: 'Which of these happened?',
        tapped: [
          {
            name: 'Ada kept the early crossing',
            scene: 'It lost £30k a year. Knotwise, a user list, said it was the school run.',
          },
          { name: 'Knotwise told us first' },
        ],
        typed: 'My manager, Ada Pike, wanted to cut the early crossing, which cost £150k.',
      },
    ];
    const given: Answering = {
      question: 'How do you weigh up what a crossing costs?',
      // Held by the entry a card's draft is, with the taps' names in it.
      entry: fromSteps(steps, undefined),
      resume:
        'Looked after a £240k budget. Rebuilt the timetable with Ada Pike. Reported to Femi Lind.',
      voice: ['Says “as Bo said” a lot.'],
      shown: { beside: ['I asked Bo about the £12k refit.'] },
      tapped: { at: 0, steps },
    };
    expect(await writeAnswer(given, wrote.ask)).toMatchObject({ ok: true, words: said });
    const asked = wrote.provider.requests[0]?.messages.map(({ content }) => content).join('\n');
    for (const words of ['Ada', 'Pike', 'Bo', 'Femi', '£', '240', '150k', '30k', '12k'])
      expect(asked, words).not.toContain(words);
    for (const words of [
      'My manager wanted to cut the early crossing',
      'My manager kept the early crossing',
      'Rebuilt the timetable with my manager',
      '[a sum in the hundreds of thousands of pounds]',
      // A tool a tap names is nobody, whatever comes after it.
      'Knotwise, a user list',
      'Knotwise told us first',
      SUMS_WORDS,
    ])
      expect(asked, words).toContain(words);
  });

  it('writes one from a card’s taps from what they gave at each step, and not from the entry', async () => {
    const question = 'How do you plan the crossings for a busy week?';
    const said =
      'The big crossings go on the board first and the skippers see it before anyone else. They tell me what won’t work and I move things about till it does. One week the list on the wall was a day old, so I wrote it out again.';
    const wrote = theirAi([{ value: { versions: [{ answer: said }] } }]);
    const tapped = {
      at: 1,
      steps: [
        {
          prompt: 'At Kelpline, how did the week get planned?',
          tapped: [{ name: 'the big crossings go on the board first' }],
        },
        {
          prompt: 'Which of these happened?',
          tapped: [{ name: 'Old list', scene: 'The list on the wall was a day old.' }],
        },
      ],
    };
    const given: Answering = {
      question,
      entry: typedOnCard('Only the name its draft is held by.'),
      maxLength: 240,
      hint: 'No more than 3 sentences.',
      resume: 'Fleet Planner at Kelpline.',
      voice: ['short sentences'],
      found: 'formal',
      shown: {
        job: { title: 'Dock Scheduler', company: 'Harbour Ferries', posting: 'Plan crossings.' },
        beside: ['I started on the ferries at sixteen.'],
      },
      tapped,
    };
    expect(await writeAnswer(given, wrote.ask)).toMatchObject({
      ok: true,
      words: said,
      broken: [],
    });
    const asked = wrote.provider.requests[0]?.messages[1]?.content;
    for (const words of [
      question,
      'the big crossings go on the board first',
      'The list on the wall was a day old.',
      'Fleet Planner at Kelpline.',
      'short sentences',
      'found it too formal',
      'Dock Scheduler, at Harbour Ferries',
      'I started on the ferries at sixteen.',
      'The form asks for 3 sentences at most',
      // The second of the form’s answers from a card opens with what happened.
      'what happened first, straight in',
    ]) {
      expect(asked, words).toContain(words);
    }
    expect(asked).not.toContain('Only the name');
    expect(asked).not.toContain(SUMS_WORDS);
    // No longer than its box takes.
    const roomy = theirAi([{ value: { versions: [{ answer: said }] } }]);
    const { maxLength: _, ...boxless } = given;
    await writeAnswer(boxless, roomy.ask);
    const length = (from: string | undefined) => /Each is \d+ to (\d+) words/.exec(from ?? '')?.[1];
    const inBox = Number(length(asked));
    expect(inBox).toBeGreaterThan(0);
    expect(inBox).toBeLessThan(Number(length(roomy.provider.requests[0]?.messages[1]?.content)));

    const failed = theirAi([{ error: new ProviderError('unavailable', 'The model was removed.') }]);
    expect(await writeAnswer(given, failed.ask)).toBeUndefined();
  });

  it('tells a story three ways, and shows the best', async () => {
    const said = (text: string) => ({ text, from: [1] });
    const made = { sentences: [said(STORY), said('My manager was impressed.')] };
    const wrote = theirAi([{ value: { versions: [made, { sentences: [said(STORY)] }] } }]);
    expect(await writeAnswer(answering(ONE_PART), wrote.ask)).toMatchObject({
      ok: true,
      words: STORY,
      left: [],
    });
    expect(wrote.provider.requests).toHaveLength(1);
  });
});
