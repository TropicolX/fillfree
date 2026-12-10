import { describe, expect, it } from 'vitest';
import { runTask } from '../ai/run-task';
import { scriptedProvider } from '../ai/scripted-provider';
import { BankEntry } from '../bank/entry';
import { mended, REWRITE_SYSTEM, rewriteTask, theirsIn, withRewrites } from './rewrite';
import { withOpening } from './openings';
import { alsoTripped, tellTalesIn } from './tell-tales';
import { claiming } from './claims';
import type { Answering, Told } from './write';

/* A made-up deckhand's draft, its tell-tale sentences rewritten by a scripted AI and checked. */

const DRAFT =
  'I ran the night rota for a year. I’m passionate about safe crossings!\nThe crew kept the rota. I helped the mate train two new deckhands — and both passed.';

const block = (source: string, text: string) =>
  `<page_content source="${source}">\n${text}\n</page_content>`;

describe('the request that rewrites tell-tale sentences', () => {
  it('asks a light model once, with the whole answer as data and each sentence numbered with why', async () => {
    const tripped = tellTalesIn(DRAFT);
    const task = rewriteTask(DRAFT, tripped);
    expect(task.needs.strong).toBeUndefined();
    expect(task.needs).toMatchObject({ structured: true });
    const provider = scriptedProvider([{ value: { sentences: ['a', 'b'] } }]);
    const value = await runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
    expect(value).toEqual({ sentences: ['a', 'b'] });
    expect(provider.requests).toHaveLength(1);
    const [system, user] = provider.requests[0]?.messages ?? [];
    expect(system?.content).toContain(REWRITE_SYSTEM);
    expect(user?.content).toContain(
      [
        'Rewrite these 2 sentences, each on its own:',
        '1. I’m passionate about safe crossings!',
        '   Why: a buzzword: say it in plain words; an exclamation mark: end it with a full stop.',
        '2. I helped the mate train two new deckhands — and both passed.',
        '   Why: a dash: use a comma, or make it two sentences.',
      ].join('\n'),
    );
    expect(user?.content).toContain(block('the whole answer, as written', DRAFT));
  });

  it('asks for a sentence that names fillfree or a tap to say the thing itself', async () => {
    const draft = 'I tapped the people as the reason. I grew up on the island ferries.';
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(draft, tellTalesIn(draft, 'The people')), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    expect(provider.requests[0]?.messages[1]?.content).toContain(
      '1. I tapped the people as the reason.\n   Why: names fillfree or what they tapped on it, which the employer never sees: say what drew them or what they did, not how they told fillfree.',
    );
  });

  it('asks for no more of their gender than the sentence shows', () => {
    expect(REWRITE_SYSTEM).toContain(
      'and the same person speaking, saying no more of their gender than the sentence does.',
    );
  });

  it('asks for one sentence as one', async () => {
    const draft = 'I ran the rota. Every crossing sailed on time!';
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(draft, tellTalesIn(draft)), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    expect(provider.requests[0]?.messages[1]?.content).toContain(
      'Rewrite this sentence:\n1. Every crossing sailed on time!\n   Why: an exclamation mark: end it with a full stop.',
    );
  });

  it('says how a first sentence opened before, by its own first words, and asks it begun otherwise', async () => {
    const draft = 'I ran the night rota at Harbour Ferries! It was calm.';
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(draft, withOpening(tellTalesIn(draft), draft, ['i ran the night'])), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    expect(provider.requests[0]?.messages[1]?.content).toContain(
      'Rewrite this sentence:\n1. I ran the night rota at Harbour Ferries!\n   Why: an exclamation mark: end it with a full stop; their answer to a question like this at another application opened the same way: begin it differently, not with "I ran the night".',
    );
  });
});

describe('a draft with its rewrites', () => {
  const tripped = tellTalesIn(DRAFT);

  it('takes each rewrite that says what its sentence did, and leaves the rest of the draft as it was', () => {
    expect(
      withRewrites(DRAFT, tripped, [
        // Spaces round a rewrite aren't kept.
        '  Safe crossings matter to me. ',
        'I helped the mate train two new deckhands, and both passed.',
      ]),
    ).toBe(
      'I ran the night rota for a year. Safe crossings matter to me.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.',
    );
  });

  it('mends the sentence instead where a rewrite adds a figure, a stronger claim, or a tell-tale of its own', () => {
    const second = 'I helped the mate train two new deckhands, and both passed.';
    const mendedFirst = 'I’m passionate about safe crossings.';
    const mendedSecond = 'I helped the mate train two new deckhands, and both passed.';
    // A figure the sentence never gave.
    expect(
      withRewrites(DRAFT, tripped, ['Safe crossings matter to me, all 40 of them.', second]),
    ).toBe(`I ran the night rota for a year. ${mendedFirst}\nThe crew kept the rota. ${second}`);
    // "Helped" made "led".
    expect(
      withRewrites(DRAFT, tripped, [
        'Safe crossings matter to me.',
        'I led the training of two new deckhands, and both passed.',
      ]),
    ).toBe(
      `I ran the night rota for a year. Safe crossings matter to me.\nThe crew kept the rota. ${mendedSecond}`,
    );
    // Still a buzzword, an exclamation mark, or a dash.
    for (const rewrite of [
      'I thrive on safe crossings.',
      'Safe crossings matter to me!',
      'Safe crossings — they matter.',
    ]) {
      expect(withRewrites(DRAFT, tripped, [rewrite, second])).toBe(
        `I ran the night rota for a year. ${mendedFirst}\nThe crew kept the rota. ${second}`,
      );
    }
  });

  it('mends where a rewrite drops a number or a name the sentence gave', () => {
    // "two" is dropped.
    expect(
      withRewrites(DRAFT, tripped, [
        'Safe crossings matter to me.',
        'I helped the mate train new deckhands, and both passed.',
      ]),
    ).toBe(
      'I ran the night rota for a year. Safe crossings matter to me.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.',
    );
    const named = 'I’m passionate about Harbour Ferries! I joined in May.';
    const one = tellTalesIn(named);
    expect(withRewrites(named, one, ['The company matters to me.'])).toBe(
      'I’m passionate about Harbour Ferries. I joined in May.',
    );
    expect(withRewrites(named, one, ['Harbour Ferries matters to me.'])).toBe(
      'Harbour Ferries matters to me. I joined in May.',
    );
    // A capital that starts the sentence, and "I", aren't names to keep.
    const ran = 'Every crossing I ran sailed on time!';
    expect(withRewrites(ran, tellTalesIn(ran), ['All my crossings sailed on time.'])).toBe(
      'All my crossings sailed on time.',
    );
  });

  it('mends where a rewrite comes back in another language than the answer’s, and asks for its own', () => {
    expect(REWRITE_SYSTEM).toContain('in the language the answer is written in');
    expect(REWRITE_SYSTEM).not.toContain('English');
    const spanish =
      'Llevé el turno de noche — y todo salió bien. Lo planeé con el equipo de la noche.';
    const dashed = tellTalesIn(spanish);
    expect(dashed.map(({ why }) => why)).toEqual([['a dash']]);
    const rest = 'Lo planeé con el equipo de la noche.';
    // An English one that would stand in an English answer: no claim, number or name of its own.
    expect(
      withRewrites(spanish, dashed, ['It was the night shift, and all of it went well.']),
    ).toBe(`${mended(dashed[0]?.words ?? '', ['a dash'])} ${rest}`);
    expect(withRewrites(spanish, dashed, ['Llevé el turno de noche y todo salió bien.'])).toBe(
      `Llevé el turno de noche y todo salió bien. ${rest}`,
    );
  });

  it('mends where a rewrite is two sentences, runs on, falls short, is empty, or never came', () => {
    const mendedDraft =
      'I ran the night rota for a year. I’m passionate about safe crossings.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.';
    for (const first of [
      'Safe crossings matter to me. They always have.',
      `Safe crossings matter to me${' and to the crew'.repeat(5)}.`,
      // A fragment: most of what it said is gone.
      'Safe crossings.',
      'x',
      '   ',
    ]) {
      expect(withRewrites(DRAFT, tripped, [first, 'x'.repeat(200)])).toBe(mendedDraft);
    }
    expect(withRewrites(DRAFT, tripped, undefined)).toBe(mendedDraft);
    // Three words are enough.
    expect(withRewrites(DRAFT, tripped, ['Safe crossings matter.', 'x'.repeat(200)])).toBe(
      'I ran the night rota for a year. Safe crossings matter.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.',
    );
  });

  it('takes a rewrite that cuts a padded sentence to well under half its length', () => {
    const padded =
      'I’m so excited about the chance to join the brilliant team at Harbour Ferries this year.';
    const rewrite = 'I want to join Harbour Ferries this year.';
    expect(rewrite.length).toBeLessThan(padded.length / 2);
    expect(withRewrites(padded, tellTalesIn(padded), [rewrite])).toBe(rewrite);
    // A short sentence's rewrite needs only as many words as it has.
    expect(withRewrites('It held!', tellTalesIn('It held!'), ['Held fast.'])).toBe('Held fast.');
    expect(withRewrites('It held!', tellTalesIn('It held!'), ['Held.'])).toBe('It held.');
  });

  it('keeps a buzzword they gave themselves in a rewrite', () => {
    expect(
      withRewrites(
        DRAFT,
        tripped,
        [
          'I’m passionate about crossings that are safe.',
          'I helped the mate train two new deckhands, and both passed.',
        ],
        'I’m passionate about safe crossings, and always was.',
      ),
    ).toBe(
      'I ran the night rota for a year. I’m passionate about crossings that are safe.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.',
    );
  });

  it('takes no rewrite that keeps its spaced dash, where spaced dashes tripped', () => {
    const dashed = 'The rota held - nobody missed a crossing. The crew stayed - all six of them.';
    const both = tellTalesIn(dashed);
    expect(both.map(({ why }) => why)).toEqual([['a dash'], ['a dash']]);
    expect(
      withRewrites(dashed, both, [
        'The rota held - nobody missed a crossing.',
        'All six of the crew stayed.',
      ]),
    ).toBe('The rota held, nobody missed a crossing. All six of the crew stayed.');
  });

  it('takes no rewrite that adds a spaced dash or a list of three its sentence never had', () => {
    // One more in the answer would make two, and both would trip.
    for (const added of [
      'Safe crossings matter to me - they always have.',
      'I care about the crossings, the crew and the mate.',
    ]) {
      expect(
        withRewrites(DRAFT, tripped, [
          added,
          'I helped the mate train two new deckhands, and both passed.',
        ]),
      ).toBe(
        'I ran the night rota for a year. I’m passionate about safe crossings.\nThe crew kept the rota. I helped the mate train two new deckhands, and both passed.',
      );
    }
  });

  it('takes no rewrite that keeps its list of three, where lists of three tripped', () => {
    const threes =
      'I checked the radar, the lights and the radio. I briefed the crew, the cook and the mate. Then we sailed.';
    const listed = tellTalesIn(threes);
    expect(listed).toHaveLength(2);
    expect(
      withRewrites(threes, listed, [
        'I checked the radar and the radio.',
        'I briefed the crew, the cook and the mate first.',
      ]),
    ).toBe(
      'I checked the radar and the radio. I briefed the crew, the cook and the mate. Then we sailed.',
    );
  });
});

describe('a draft whose first sentence opens as an earlier answer did', () => {
  const opened = ['i ran the night'];
  const draft = 'I ran the night rota! Then I ran the night rota again!';
  const tripped = withOpening(tellTalesIn(draft), draft, opened);

  it('takes a rewrite that begins its first sentence otherwise, and holds only the first to it', () => {
    expect(
      withRewrites(
        draft,
        tripped,
        ['The night rota was mine.', 'I ran the night rota again.'],
        '',
        opened,
      ),
    ).toBe('The night rota was mine. I ran the night rota again.');
  });

  it('takes no rewrite of its first sentence that opens the same way, and mends what code can', () => {
    expect(
      withRewrites(draft, tripped, ['I ran the night rota.', 'Then I ran it again.'], '', opened),
    ).toBe('I ran the night rota. Then I ran it again.');
    expect(withRewrites(draft, tripped, ['I Ran The Night rota.'], '', opened)).toBe(
      'I ran the night rota. Then I ran the night rota again.',
    );
  });
});

describe('a first sentence that tripped for its opening alone', () => {
  it('stays as it was, a lone spaced dash too, where no rewrite is taken', () => {
    const dashed = 'I ran the night rota - all year. It was calm.';
    const opened = withOpening(tellTalesIn(dashed), dashed, ['i ran the night']);
    expect(opened).toEqual([
      {
        start: 0,
        end: 32,
        words: 'I ran the night rota - all year.',
        why: ['an opening used before'],
      },
    ]);
    expect(withRewrites(dashed, opened, undefined, '', ['i ran the night'])).toBe(dashed);
  });
});

describe('a bulleted draft whose first item opens as an earlier answer did', () => {
  const points = '- I ran the night rota!\n- I trained starters.';
  const opened = withOpening(tellTalesIn(points), points, ['i ran the night']);

  it('asks for the item’s words alone, and not to begin with its first four', async () => {
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(points, opened), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    expect(provider.requests[0]?.messages[1]?.content).toContain(
      '1. I ran the night rota!\n   Why: an exclamation mark: end it with a full stop; their answer to a question like this at another application opened the same way: begin it differently, not with "I ran the night".',
    );
  });

  it('keeps the bullet, whether or not the rewrite has one of its own', () => {
    for (const rewrite of ['The night rota was mine.', '- The night rota was mine.']) {
      expect(withRewrites(points, opened, [rewrite], '', ['i ran the night'])).toBe(
        '- The night rota was mine.\n- I trained starters.',
      );
    }
    expect(withRewrites(points, opened, undefined, '', ['i ran the night'])).toBe(
      '- I ran the night rota.\n- I trained starters.',
    );
  });
});

describe('a sentence mended in code', () => {
  const mend = (words: string) => mended(words, ['an exclamation mark', 'a dash']);

  it('ends with a full stop for an exclamation mark, and takes a comma for a dash', () => {
    expect(mend('Every crossing sailed on time!')).toBe('Every crossing sailed on time.');
    expect(mend('Every crossing sailed on time!”')).toBe('Every crossing sailed on time.”');
    expect(mend('I swapped the shifts — nobody worked two nights running.')).toBe(
      'I swapped the shifts, nobody worked two nights running.',
    );
    expect(mend('The crew — all six of them — stayed.')).toBe('The crew, all six of them, stayed.');
    expect(mend('It held - the skipper kept it.')).toBe('It held, the skipper kept it.');
    expect(mend('It held —.')).toBe('It held.');
    expect(mend('It held, — the skipper kept it.')).toBe('It held, the skipper kept it.');
    expect(mend('Was it worth it?!')).toBe('Was it worth it?');
    // A buzzword needs a writer: it's left.
    expect(mend('I’m passionate about safe crossings.')).toBe(
      'I’m passionate about safe crossings.',
    );
  });

  it('mends only what it tripped for, and leaves the rest as it was', () => {
    expect(mended('It held - the skipper kept it!', ['an exclamation mark'])).toBe(
      'It held - the skipper kept it.',
    );
    expect(mended('It held - the skipper kept it!', ['a dash'])).toBe(
      'It held, the skipper kept it!',
    );
    expect(mended('I’m passionate - always - about it.', ['a buzzword'])).toBe(
      'I’m passionate - always - about it.',
    );
  });
});

describe('a sentence that says they did more than they told fillfree', () => {
  const theirs = 'The skipper was ill, so I helped the mate with the night crossing.';
  const draft = 'I led the night crossing! It was calm.';
  const claimed = alsoTripped(
    tellTalesIn(draft, theirs),
    claiming(draft, theirs),
    'a stronger claim',
  );

  it('is asked to say it as they did, not with the claim’s words, and their words go with it', async () => {
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(draft, claimed, theirs), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    const user = provider.requests[0]?.messages[1]?.content;
    expect(user).toContain(
      'Rewrite this sentence:\n1. I led the night crossing!\n   Why: an exclamation mark: end it with a full stop; says they did more than they told fillfree: say what they did as their own words do, and no more strongly, not "led".',
    );
    expect(user).toContain(block('what they told fillfree, of what they did', theirs));
  });

  it('sends none of their words where nothing claims more', async () => {
    const plain = 'I helped with the night crossing! It was calm.';
    const provider = scriptedProvider([{ value: { sentences: ['a'] } }]);
    await runTask(rewriteTask(plain, tellTalesIn(plain, theirs), theirs), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
    });
    expect(provider.requests[0]?.messages[1]?.content).not.toContain('what they told fillfree');
  });

  it('takes a rewrite that claims what they did, and none that claims more, with “I” or without', () => {
    expect(
      withRewrites(draft, claimed, ['I helped the mate with the night crossing.'], theirs),
    ).toBe('I helped the mate with the night crossing. It was calm.');
    for (const rewrite of ['I led the night crossing.', 'The night crossing was mine to lead.']) {
      expect(withRewrites(draft, claimed, [rewrite], theirs)).toBe(
        'I led the night crossing. It was calm.',
      );
    }
  });

  it('takes a rewrite back to their own word for what they did, though the sentence didn’t use it', () => {
    const built = 'I built the watch rota with the mate, which led to calmer nights.';
    const created = 'I created the watch rota. It held all winter.';
    const stronger = alsoTripped([], claiming(created, built), 'a stronger claim');
    expect(withRewrites(created, stronger, ['I built the watch rota.'], built)).toBe(
      'I built the watch rota. It held all winter.',
    );
    // Their "led to" says what came of it, so it's no word of theirs for what they did.
    const exclaimed = 'I built the watch rota! It held all winter.';
    expect(
      withRewrites(exclaimed, tellTalesIn(exclaimed, built), ['I led the watch rota.'], built),
    ).toBe('I built the watch rota. It held all winter.');
  });
});

describe('what they gave the request', () => {
  it('counts what they said for a part of the question as theirs', () => {
    const why = BankEntry.parse({
      id: 'why-card',
      createdAt: 0,
      updatedAt: 0,
      profileId: null,
      shelf: 'why',
      words: 'I grew up on the islands.',
      taps: ['Growth'],
    }) as Told;
    const part = 'How does your work so far fit the role?';
    const answering: Answering = {
      question: `Why Berth 7 Ferries? ${part}`,
      entry: why,
      theirParts: [{ part, words: 'I led the night crossings.' }],
    };
    const theirs = theirsIn(answering);
    expect(theirs).toContain('I grew up on the islands.');
    expect(theirs).toContain('I led the night crossings.');
    expect(claiming('I led the night crossings for two years.', theirs)).toEqual([]);
  });
});
