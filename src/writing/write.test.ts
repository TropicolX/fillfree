import { describe, expect, it } from 'vitest';
import { PAGE_TEXT_RULE } from '../ai/prompt';
import { runTask } from '../ai/run-task';
import { scriptedProvider } from '../ai/scripted-provider';
import { BankEntry } from '../bank/entry';
import { THE_PAY } from '../bank/pay';
import {
  asksFit,
  CHANGES_WORDS,
  FIT_WORDS,
  FOUND_WORDS,
  NOTE_FIT_WORDS,
  TAPPED_WORDS,
  TICKED_WORDS,
  TIMING_WORDS,
  TONE_SYSTEM,
  TONE_WORDS,
  twoFit,
  typedOnCard,
  WRITE_SYSTEM,
  writeTask,
  writeTwoTask,
  type Answering,
  type Told,
} from './write';
import { SUMS_WORDS, UNCONFIRMED, UNCONFIRMED_WORDS } from './figures';

/** A made-up deck officer's story, as the story card keeps one. */
const STORY = 'Two of the crew left in launch week, so I ran the handover and we sailed on time.';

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

/** What the person's AI is asked, as the scripted provider saw it: the system and user messages. */
async function asked(answering: Answering) {
  // "fits" is read only where the request asks it (`asksFit`).
  const provider = scriptedProvider([{ value: { fits: true, parts: ['I ran the handover.'] } }]);
  await runTask(writeTask(answering), {
    connected: [provider],
    log: { record: () => Promise.resolve() },
    retry: { sleep: () => Promise.resolve(), random: () => 0 },
  });
  expect(provider.requests).toHaveLength(1);
  const [system, user] = provider.requests[0]?.messages ?? [];
  return { system: system?.content ?? '', user: user?.content ?? '' };
}

/** What "Polish it", the polish setting's default, asks. */
const POLISHED =
  'Polish it: keep their meaning and, where you can, their own words. Fix the grammar.';

const block = (source: string, text: string) =>
  `<page_content source="${source}">\n${text}\n</page_content>`;

describe('the request that writes an answer', () => {
  it('asks a strong model once, with the question and the one entry as data, and only the facts they confirmed', async () => {
    const answering: Answering = {
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({
        facts: [
          { id: 'f1', text: 'ran the handover', confirmed: true },
          { id: 'f2', text: 'saved £30k', confirmed: false },
        ],
        taps: ['Shipped on time'],
        where: { kind: 'job', name: 'Harbour Ferries' },
        when: { start: '2023', end: '2023' },
      }),
    };

    const { system, user } = await asked(answering);

    expect(writeTask(answering).needs).toMatchObject({ strong: true, structured: true });
    expect(system).toBe(`${WRITE_SYSTEM}\n\n${PAGE_TEXT_RULE}`);
    expect(user).toContain(
      [
        block('the question on the application form', answering.question),
        // No fact they confirmed gives the crew's "two", so it's held back.
        block('what they told fillfree, in their own words', STORY.replace('Two', UNCONFIRMED)),
        block('what they tapped on fillfree’s cards', 'Shipped on time'),
        block('facts they confirmed', 'ran the handover'),
      ].join('\n\n'),
    );
    expect(user).not.toContain('£30k');
    expect(user.split('</page_content>').at(-1)?.trim().split('\n')).toEqual([
      'Where it happened: their job at Harbour Ferries.',
      'When: 2023.',
      'Tell it in the past tense: it’s over.',
      // The question is on no theme, so their AI says first whether the story answers it.
      FIT_WORDS,
      'The question asks one thing: write one passage.',
      'Keep it short: a few sentences for each part, and no more than it takes.',
      `${POLISHED} Spell as they do.`,
      UNCONFIRMED_WORDS,
      'Write the answer in English, whatever language their own words are in.',
      'Write the answer.',
    ]);
  });

  it('says the tense to tell it in, and why: from when it happened and the jobs on their profile', async () => {
    const question = 'Tell us about a time you kept a project on track.';
    const jobs = { now: ['Coastal Crossings'], left: ['Harbour Ferries'] };
    const tenseOf = async (fields: Record<string, unknown>, known: typeof jobs | null = jobs) => {
      const { user } = await asked({
        question,
        entry: entry(fields),
        ...(known === null ? {} : { jobs: known }),
      });
      return user.split('\n').filter((line) => line.startsWith('Tell it in the'));
    };
    // SPEC 4.14's test: a story from a past job, and one about the current job.
    expect(await tenseOf({ where: { kind: 'job', name: 'Harbour Ferries' } })).toEqual([
      TIMING_WORDS.left,
    ]);
    expect(await tenseOf({ where: { kind: 'job', name: 'Coastal Crossings' } })).toEqual([
      'Tell it in the present tense, as what they do in the job they have now. A single moment in it that’s over can be in the past.',
    ]);
    expect(await tenseOf({ when: { start: '2024', end: '2024' } })).toEqual([
      'Tell it in the past tense: it’s over.',
    ]);
    expect(await tenseOf({ when: { start: '2024', end: null } })).toEqual([
      'Tell it in the present tense: it’s still going on.',
    ]);
    expect(TIMING_WORDS.left).toBe('Tell it in the past tense: they no longer work there.');
    // Nothing says where there's no date and no profile to know the job by.
    expect(await tenseOf({ where: { kind: 'job', name: 'Harbour Ferries' } }, null)).toEqual([]);
    expect(await tenseOf({})).toEqual([]);
  });

  it('asks for as much change to their words as they chose: polished, or close to how they said it', async () => {
    const question = 'Tell us about a time you kept a project on track.';
    const polished = await asked({ question, entry: entry(), polish: 'polish' });
    const close = await asked({ question, entry: entry(), polish: 'close' });

    expect(polished.user).toContain(POLISHED);
    expect(polished.user).not.toContain('Keep it close');
    expect(close.user).toContain(
      'Keep it close to how they said it: their words, their sentences and their order, as far as the question allows. Fix only what’s wrong, like the grammar or a word left out. Spell as they do.',
    );
    expect(close.user).not.toContain('Polish it');
  });

  it('sends how they write, from their own writing, after what they told fillfree, and nothing of it where there’s none', async () => {
    const voice = ['Short sentences, about 8 words each.', 'British spelling, like “organised”.'];
    const { system, user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry(),
      voice,
    });
    expect(system).toContain('Where how they write is given, it comes first');
    expect(user).toContain(
      [
        block('what they told fillfree, in their own words', STORY),
        block('how they write, from their own writing and their choices', voice.join('\n')),
      ].join('\n\n'),
    );

    const none = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry(),
      voice: [],
    });
    expect(none.user).not.toContain('how they write');
  });

  it('sends their latest changes to drafts like this one after how they write, and says to take only how they changed each', async () => {
    const question = 'Tell us about a time you kept a project on track.';
    const fog = {
      drafted: 'I led the crossing through thick fog, steering by radar alone.',
      filled: 'I took us across in thick fog. Radar only.',
    };
    const ill = {
      drafted: 'When the skipper fell ill, I stepped in and took the night crossing.',
      filled: 'The skipper was ill. I took the night crossing.',
    };
    const voice = ['Short sentences, about 8 words each.'];
    const { user } = await asked({ question, entry: entry(), voice, changes: [fog, ill] });

    expect(user).toContain(
      [
        block('how they write, from their own writing and their choices', voice.join('\n')),
        block('draft 1, as fillfree wrote it for a question like this one', fog.drafted),
        block('draft 1, as they changed it before filling it in', fog.filled),
        block('draft 2, as fillfree wrote it for a question like this one', ill.drafted),
        block('draft 2, as they changed it before filling it in', ill.filled),
      ].join('\n\n'),
    );
    const task = user.split('</page_content>').at(-1)?.trim().split('\n') ?? [];
    expect(task.slice(-3)).toEqual([
      CHANGES_WORDS,
      'Write the answer in English, whatever language their own words are in.',
      'Write the answer.',
    ]);

    const none = await asked({ question, entry: entry(), voice, changes: [] });
    expect(none.user).not.toContain('as they changed it');
    expect(none.user).not.toContain(CHANGES_WORDS);
  });

  it('says what they found wrong with the last draft, where “Not quite me” has it written again', async () => {
    const question = 'Tell us about a time you kept a project on track.';
    for (const found of ['formal', 'long', 'much'] as const) {
      const { user } = await asked({ question, entry: entry(), found });
      const task = user.split('</page_content>').at(-1)?.trim().split('\n') ?? [];
      expect(task.slice(-3)).toEqual([
        FOUND_WORDS[found],
        'Write the answer in English, whatever language their own words are in.',
        'Write the answer.',
      ]);
    }
    expect(FOUND_WORDS.formal).toBe(
      'They found the last draft too formal. Write this one in everyday words, as they would say it.',
    );

    const first = await asked({ question, entry: entry() });
    expect(first.user).not.toContain('They found the last draft');
  });

  it('spells as how they write says, where it says, so a spelling they chose isn’t lost', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({ words: 'I organised the handover and we sailed on time.' }),
      voice: ['American spelling.'],
      polish: 'close',
    });
    expect(user).toContain(
      'Fix only what’s wrong, like the grammar or a word left out. Spell as how they write says, or where it doesn’t say, as they do.',
    );
  });

  it('never sends “The pay”, and names where it happened as it’s kept', async () => {
    const { user } = await asked({
      question: 'Why do you want to work here?',
      entry: entry({
        shelf: 'why',
        words: 'I use their tide app every morning.',
        taps: ['The product', THE_PAY],
        where: { kind: 'school', name: 'Harbourline Academy' },
      }),
    });

    expect(user).toContain(block('what they tapped on fillfree’s cards', 'The product'));
    expect(user).not.toContain(THE_PAY);
    expect(user).toContain('Where it happened: Harbourline Academy.');
  });

  it('says other people by who they are, never by name: in their words, facts and changed drafts', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({
        words:
          'My manager, Priya Shah, asked me to run the handover. Tunde said it would never hold. ' +
          'Coastal Crossings asked to see it, and Harbour Ferries said yes.',
        facts: [{ id: 'f1', text: 'helped Priya plan the handover', confirmed: true }],
        where: { kind: 'job', name: 'Harbour Ferries' },
      }),
      changes: [{ drafted: 'I ran it with my manager.', filled: 'I ran it with Priya.' }],
      jobs: { now: ['Coastal Crossings'], left: ['Harbour Ferries'] },
    });

    expect(user).not.toMatch(/Priya|Shah|Tunde/);
    expect(user).toContain(
      block(
        'what they told fillfree, in their own words',
        'My manager asked me to run the handover. Someone said it would never hold. ' +
          'Coastal Crossings asked to see it, and Harbour Ferries said yes.',
      ),
    );
    expect(user).toContain(block('facts they confirmed', 'helped my manager plan the handover'));
    expect(user).toContain(
      block('draft 1, as they changed it before filling it in', 'I ran it with my manager.'),
    );
    expect(user).toContain('Where it happened: their job at Harbour Ferries.');
  });

  it('says what the question names as it is, as no one', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you used Kubernetes under pressure.',
      entry: entry({ words: 'I told Kubernetes to restart every pod.' }),
    });
    expect(user).toContain('I told Kubernetes to restart every pod.');
  });

  it('says what their profile names as it is, as no one', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({
        words:
          'I asked Coastal College to check it, and Radar Club agreed. ' +
          'At Tola Foods, my manager, Tola, showed me round.',
      }),
      named: ['Coastal College', 'Radar Club', 'Tola Foods'],
    });
    expect(user).toContain(
      'I asked Coastal College to check it, and Radar Club agreed. ' +
        'At Tola Foods, my manager showed me round.',
    );
  });

  it('says someone whose name holds one they said is no one, and leaves that one as it is', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({
        words: 'I wrote it in Ruby, and my manager, Ruby Okafor, reviewed it.',
        people: [{ name: 'Ruby', as: null }],
      }),
    });
    expect(user).toContain('I wrote it in Ruby, and my manager reviewed it.');
    expect(user).not.toContain('Okafor');
  });

  it('holds back from their words a figure no fact they confirmed gives, where they have facts', async () => {
    const words =
      'Two researchers spent most of each Friday on the review. It takes under an hour now, ' +
      'and we saved £30k.';
    const heard = await asked({
      question: 'Tell us about a time you automated something.',
      entry: entry({
        words,
        facts: [
          {
            id: 'f1',
            text: 'The review takes under an hour, down from most of a Friday',
            confirmed: true,
          },
          { id: 'f2', text: 'Saved £30k a year', confirmed: true },
          { id: 'f3', text: '2 researchers on it', confirmed: false },
        ],
      }),
    });
    expect(heard.user).toContain(
      `${UNCONFIRMED} researchers spent most of each Friday on the review. It takes under an ` +
        'hour now, and we saved [a sum in the tens of thousands of pounds].',
    );
    expect(heard.user).toContain(UNCONFIRMED_WORDS);

    // One the question gives is theirs to say, and with no facts, every figure in their words is.
    const asking = await asked({
      question: 'Tell us about a time two of you shared the work.',
      entry: entry({ words, facts: [{ id: 'f1', text: 'Took under an hour', confirmed: true }] }),
    });
    expect(asking.user).toContain('Two researchers spent most of each Friday');
    const told = await asked({
      question: 'Tell us about a time you automated something.',
      entry: entry({ words }),
    });
    expect(told.user).toContain('Two researchers spent most of each Friday');
    expect(told.user).not.toContain(UNCONFIRMED_WORDS);
  });

  it('sends their sums of money by how big they are, unless they keep them as told', async () => {
    const story = 'We saved £30k on fuel that winter, a 30% cut.';
    const general = await asked({
      question: 'Tell us about a saving.',
      entry: entry({ words: story }),
    });
    expect(general.user).toContain(
      'We saved [a sum in the tens of thousands of pounds] on fuel that winter, a 30% cut.',
    );
    expect(general.user).toContain(SUMS_WORDS);
    expect(general.user).not.toContain('£30k');

    const exact = await asked({
      question: 'Tell us about a saving.',
      entry: entry({ words: story, exactFigures: true }),
    });
    expect(exact.user).toContain(story);
    expect(exact.user).not.toContain(SUMS_WORDS);
  });

  it('says people as they said who they are, where they did', async () => {
    const { user } = await asked({
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({
        words: 'I covered for Tunde when the rota broke.',
        people: [{ name: 'Tunde', as: 'a colleague' }],
      }),
    });
    expect(user).toContain(
      block(
        'what they told fillfree, in their own words',
        'I covered for a colleague when the rota broke.',
      ),
    );
  });

  it('says the company’s hooks they ticked as all the answer says of it, where it has some', async () => {
    const question = 'Why do you want to work here?';
    const ticked = ['We keep 12 islands connected all year.', 'a four-day week'];
    const why = entry({ shelf: 'why', words: 'I grew up on the islands.', taps: ['The mission'] });
    const { user } = await asked({ question, entry: why, ticked });

    expect(user).toContain(
      block('what they ticked about the company as true for them', ticked.join('\n')),
    );
    expect(user.split('</page_content>').at(-1)).toContain(TICKED_WORDS);

    const none = await asked({ question, entry: why });
    expect(none.user).not.toContain('what they ticked about the company');
    expect(none.user).not.toContain(TICKED_WORDS);
  });

  it('says a tap their own words say once, in theirs, where they said why in their own words', async () => {
    const question = 'Why do you want this internship?';
    const task = async (why: Parameters<typeof entry>[0]) =>
      (await asked({ question, entry: entry({ shelf: 'why', ...why }) })).user
        .split('</page_content>')
        .at(-1);
    const line = 'Now I want to see how the routes get planned.';

    expect(await task({ words: line, taps: ['Growth'] })).toContain(TAPPED_WORDS);
    expect(await task({ words: '', taps: ['Growth'] })).not.toContain(TAPPED_WORDS);
    expect(await task({ words: line, taps: ['The pay'] })).not.toContain(TAPPED_WORDS);
    expect(await task({ words: line, taps: [] })).not.toContain(TAPPED_WORDS);
  });

  describe('on a why card whose question asks something else too', () => {
    const question =
      'Why do you want to join Berth 7 Ferries? How does your work so far fit the role?';
    const fit = 'How does your work so far fit the role?';
    const why = entry({ shelf: 'why', words: 'I grew up on the islands.', taps: ['Growth'] });
    /** What the request says outside the page text: its task, and each block's source. */
    const unmarked = (user: string) =>
      [
        user.split('</page_content>').at(-1) ?? '',
        ...[...user.matchAll(/<page_content source="([^"]*)">/gu)].map(([, source]) => source),
      ].join('\n');

    it('writes that part from what they said for it alone, as their own words', async () => {
      const { user } = await asked({
        question,
        entry: why,
        theirParts: [{ part: fit, words: 'My manager, Priya, gave me the night crossings.' }],
      });
      expect(user).toContain(
        block(
          'what they said for part 2, in their own words',
          'My manager gave me the night crossings.',
        ),
      );
      expect(user).not.toContain('Priya');
      const task = user.split('</page_content>').at(-1) ?? '';
      expect(task).toContain('Write the passage for part 2 from what they said for it alone.');
      expect(task).toContain('The question has 2 parts');
      // The form's words go only in its marked text: the parts, numbered as the task names them.
      expect(user).toContain(`2. ${fit}`);
      expect(unmarked(user)).not.toContain('fit the role');
    });

    it('asks no passage for a part left to them', async () => {
      const { user } = await asked({ question, entry: why, leftToThem: [fit] });
      const task = user.split('</page_content>').at(-1) ?? '';
      expect(task).toContain('The question asks one thing: write one passage.');
      expect(task).toContain(
        'Write nothing for the parts of the question they’ll answer themselves.',
      );
      expect(user).toContain(block('the parts of the question they’ll answer themselves', fit));
      expect(user).not.toContain('the question, split into its parts');
      expect(user).toContain(block('the question on the application form', question));
      expect(unmarked(user)).not.toContain('fit the role');
    });
  });

  it('says their own answer to a delicate question again in a tone, sending only it and the question', async () => {
    const answering: Answering = {
      question: 'Please explain any gaps in your employment history.',
      entry: typedOnCard(
        'I took eight months off to look after my dad, Femi Bello, after his operation.',
      ),
      tone: 'brief and positive',
      // The hint's rules are kept, as the field asks them of any answer.
      hint: 'In no more than 60 words.',
      // In a tone, none of these is sent: only what they said is (SPEC 2.4).
      voice: ['Short sentences.'],
      changes: [{ drafted: 'I ran it.', filled: 'I ran the handover.' }],
      ticked: ['Night crossings'],
      polish: 'close',
    };

    const { system, user } = await asked(answering);

    expect(system).toBe(`${TONE_SYSTEM}\n\n${PAGE_TEXT_RULE}`);
    expect(user).toContain(block('the question on the application form', answering.question));
    expect(user).toContain(
      '<page_content source="their own answer to the question, as they wrote it">\nI took eight months off',
    );
    expect(user.match(/<page_content /g)).toHaveLength(2);
    expect(user).toContain('At most 54 words in all.');
    expect(user).toContain(TONE_WORDS);
    // Someone in their answer is said by who they are, as in every request.
    expect(user).not.toMatch(/Femi|Bello/);
    for (const unsent of ['Short sentences', 'I ran', 'Night crossings', 'Keep it close']) {
      expect(user).not.toContain(unsent);
    }
  });

  it('makes no request with an entry they keep private', () => {
    const provider = scriptedProvider([{ value: { parts: ['I ran the handover.'] } }]);
    const writing = () =>
      runTask(writeTask({ question: 'Tell us about a time.', entry: entry({ private: true }) }), {
        connected: [provider],
        log: { record: () => Promise.resolve() },
      });

    expect(writing).toThrow('A private entry is never sent to a model.');
    expect(provider.requests).toEqual([]);
  });

  it('says the question’s parts, its rules and its language', async () => {
    const twoParts = await asked({
      question:
        'Tell us, in no more than 150 words, about a time you disagreed with your captain. What did you learn?',
      maxLength: 900,
      entry: entry(),
    });
    expect(twoParts.user).toContain('<page_content source="the question, split into its parts">');
    expect(twoParts.user).toContain(
      'The question has 2 parts: write one passage for each, in order.',
    );
    // A tenth less than a limit on words or characters, as their AI counts neither exactly.
    expect(twoParts.user).toContain('At most 135 words in all.');
    // A blank line between the two passages takes two of the field's characters.
    expect(twoParts.user).toContain('At most 808 characters in all, spaces included.');
    expect(twoParts.user).not.toContain('Keep it short');

    // A rule in the hint under the question is the question's too, and the hint is no part of it.
    const hinted = await asked({
      question: 'Why Harbour Ferries?',
      hint: 'Please limit your response to max 120 words.',
      entry: entry(),
    });
    expect(hinted.user).toContain('At most 108 words in all.');
    expect(hinted.user).toContain('The question asks one thing: write one passage.');

    // A range is both its ends.
    const range = await asked({
      question: 'In 3-4 sentences, why Harbour Ferries?',
      entry: entry(),
    });
    expect(range.user).toContain('At least 3 sentences in all.');
    expect(range.user).toContain('At most 4 sentences in all.');

    // The room under a range of words is never below its middle, so both ends can be kept.
    const narrow = await asked({
      question: 'In 140-150 words, why Harbour Ferries?',
      entry: entry(),
    });
    expect(narrow.user).toContain('At least 140 words in all.');
    expect(narrow.user).toContain('At most 145 words in all.');
    const wide = await asked({
      question: 'In 100-150 words, why Harbour Ferries?',
      entry: entry(),
    });
    expect(wide.user).toContain('At least 100 words in all.');
    expect(wide.user).toContain('At most 135 words in all.');

    const bullets = await asked({
      question: 'List the checks you make before a crossing, in bullet points.',
      entry: entry(),
    });
    expect(bullets.user).toContain(
      'Write each passage as bullet points, each line starting with "- ".',
    );
    expect(twoParts.user).not.toContain('bullet points');

    const german = await asked({
      question: 'Erzählen Sie uns von einer Situation, in der Sie ein Team geführt haben.',
      entry: entry(),
    });
    expect(german.user).toContain(
      'Write the answer in German, whatever language their own words are in.',
    );
  });
});

describe('whether a story answers the question (the fit check)', () => {
  const ADAPTED = 'Tell us about a time you had to adapt quickly.';

  it('is asked first on a question with no theme, as code can’t tell', async () => {
    const answering: Answering = { question: ADAPTED, entry: entry() };
    expect(asksFit(answering)).toBe(true);
    expect((await asked(answering)).user).toContain(FIT_WORDS);
  });

  it('isn’t asked on a question with a theme, of a story told for it, of a why or of their own answer in a tone', async () => {
    const themed: Answering = {
      question: 'Tell us about a time you disagreed with your captain.',
      entry: entry(),
    };
    expect(asksFit(themed)).toBe(false);
    expect((await asked(themed)).user).not.toContain(FIT_WORDS);
    expect(asksFit({ question: ADAPTED, entry: entry(), answersIt: true })).toBe(false);
    // A why is kept for this very job's why; a tone says again what they typed for the question.
    const why = entry({ shelf: 'why', words: 'The routes run all year.' });
    expect(asksFit({ question: 'Why do you want to work here?', entry: why })).toBe(false);
    const typed = typedOnCard('I want to stay closer to home.');
    const toned: Answering = {
      question: 'Why are you leaving?',
      entry: typed,
      tone: 'brief and positive',
    };
    expect(asksFit(toned)).toBe(false);
  });

  it('is asked of a note about them or how they work, on any question, in a note’s words', async () => {
    const STUDY = 'Why do you want to do this course?';
    for (const shelf of ['about-me', 'how-i-work'] as const) {
      const note: Answering = {
        question: STUDY,
        entry: entry({ shelf, words: 'I studied navigation at night school.' }),
      };
      expect(asksFit(note)).toBe(true);
      const { user } = await asked(note);
      expect(user).toContain(NOTE_FIT_WORDS);
      expect(user).not.toContain(FIT_WORDS);
      // Known to answer it, as one written on the question before, it isn't asked again.
      expect(asksFit({ ...note, answersIt: true })).toBe(false);
    }
  });
});

describe('the request that writes two versions', () => {
  /** What the person's AI is asked for two versions, and the two it gives back, in order. */
  async function askedTwo(answering: Answering, versions: readonly [string, string]) {
    const provider = scriptedProvider([
      {
        value: {
          fits: true,
          first: { parts: ['I’m the one who ran it.'] },
          second: { parts: ['I ran it.'] },
        },
      },
    ]);
    const two = await runTask(writeTwoTask(answering, versions), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
    expect(provider.requests).toHaveLength(1);
    const [system, user] = provider.requests[0]?.messages ?? [];
    return { two, system: system?.content ?? '', user: user?.content ?? '' };
  }

  it('asks a strong model once for two short versions that differ only in how each sounds', async () => {
    const answering: Answering = {
      question: 'Tell us about a time you kept a project on track.',
      entry: entry({ where: { kind: 'job', name: 'Harbour Ferries' } }),
      voice: ['British spelling.'],
    };

    const { two, system, user } = await askedTwo(answering, [
      'Uses contractions.',
      'Writes words out in full.',
    ]);

    expect(two).toEqual({
      fits: true,
      first: { parts: ['I’m the one who ran it.'] },
      second: { parts: ['I ran it.'] },
    });
    expect(writeTwoTask(answering, ['a', 'b']).needs).toMatchObject({
      strong: true,
      structured: true,
    });
    expect(system).toBe(`${WRITE_SYSTEM}\n\n${PAGE_TEXT_RULE}`);
    // How they write is as given: the trait the two differ in is the caller's to leave out.
    expect(user).toContain(
      block('how they write, from their own writing and their choices', 'British spelling.'),
    );
    expect(user.split('</page_content>').at(-1)?.trim().split('\n')).toEqual([
      'Where it happened: their job at Harbour Ferries.',
      FIT_WORDS,
      'The question asks one thing: write one passage in each version.',
      'Write it twice, each version 60 words at most in all. They differ only in how they sound. The first: Uses contractions. The second: Writes words out in full. Everything else is the same in both: the story, its facts and their order, and the rest of how they write.',
      `${POLISHED} Spell as how they write says, or where it doesn’t say, as they do.`,
      'Write the answer in English, whatever language their own words are in.',
      'Write both versions.',
    ]);
  });

  it('says each part in each version, and keeps the question’s own rules', async () => {
    const { user } = await askedTwo(
      {
        question:
          'Tell us, in no more than 40 words, about a time you disagreed with your captain. What did you learn?',
        entry: entry(),
      },
      ['Short sentences, 12 words or fewer.', 'Long sentences, more than 20 words.'],
    );
    expect(user).toContain(
      'The question has 2 parts: write one passage for each, in order, in each version.',
    );
    expect(user).toContain('At most 36 words in all.');
    expect(user).toContain(
      'The first: Short sentences, 12 words or fewer. The second: Long sentences, more than 20 words.',
    );
    expect(user).not.toContain('Keep it short');
  });

  it('fits a question that asks for 60 words or fewer, or says nothing of how many', () => {
    const asking = (question: string) => twoFit({ question, entry: entry() });
    expect(asking('Tell us about a time you kept a project on track.')).toBe(true);
    expect(asking('Tell us about a time you kept a project on track (100 words max).')).toBe(true);
    expect(asking('Tell us about a time you kept a project on track, in at least 60 words.')).toBe(
      true,
    );
    expect(asking('Tell us about a time you kept a project on track, in at least 150 words.')).toBe(
      false,
    );
    // 60 words hold about four sentences.
    expect(asking('Tell us about a time you kept a project on track, in 3-4 sentences.')).toBe(
      true,
    );
    expect(asking('Tell us about a time you kept a project on track, in 5-6 sentences.')).toBe(
      false,
    );
    expect(asking('Describe it in at least 8 sentences.')).toBe(false);
  });
});
