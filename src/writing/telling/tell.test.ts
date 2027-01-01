import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { BankEntry, UNNAMED_PLACES } from '../../bank/entry';
import { EXAMPLES } from '../examples';
import type { Answering, Told } from '../write';
import { tellingOf, tellsStory, tellStory } from './tell';
import type { Sentence } from './telling';

/* A story they've told, written as an answer (SPEC 4.14), on a made-up deckhand's own words. */

const WORDS =
  'Nobody was down to open the ramp on Friday night. I asked the day crew who could stay and we swapped two of the breaks. It sailed on the hour.';
const QUESTION = 'Tell us about a time you kept something on track.';

function entry(fields: Record<string, unknown> = {}): Told {
  return BankEntry.parse({
    id: 'story-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    words: WORDS,
    ...fields,
  }) as Told;
}

const answering = (more: Partial<Answering> = {}, fields: Record<string, unknown> = {}) => ({
  question: QUESTION,
  entry: entry(fields),
  ...more,
});

const say = (text: string, part?: number): Sentence => ({
  text,
  from: [1],
  ...(part === undefined ? {} : { part }),
});
const GOOD = {
  sentences: [
    say('Nobody was down to open the ramp on Friday night.'),
    say('I asked the day crew who could stay, as people were waiting, and we swapped two breaks.'),
    say('It still sailed on the hour that night.'),
  ],
};
const MADE_UP = { sentences: [...GOOD.sentences.slice(0, 2), say('My manager was impressed.')] };

/** The answer from an AI that says each of these in turn, and what it was asked each time. */
async function told(from: Answering, ...said: readonly unknown[]) {
  const provider = scriptedProvider(
    said.map((one) =>
      one instanceof ProviderError ? { error: one } : { value: { fits: true, ...(one as object) } },
    ),
  );
  const answer = await tellStory(from, <T>(task: Task<T>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    }),
  );
  return { answer, asked: provider.requests.map(({ messages }) => messages[1]?.content ?? '') };
}

describe('what’s told as a story', () => {
  it('is a story of theirs, whole', () => {
    expect(tellsStory(answering())).toBe(true);
    expect(tellsStory(answering({ question: 'What went well? Answer in bullet points.' }))).toBe(
      true,
    );
    for (const [other, why] of [
      [answering({}, { shelf: 'how-i-work' }), 'a note on how they work'],
      [answering({}, { id: 'resume:0' }), 'a line of their resume'],
      [answering({}, { id: 'tapped:0' }), 'a few taps'],
      [answering({ tone: 'brief and positive' }), 'one said again in a tone'],
      [answering({ theirParts: [{ part: 'Why?', words: 'I like it.' }] }), 'one with a part apart'],
      [answering({ leftToThem: ['Why?'] }), 'one with a part left to them'],
    ] as const)
      expect(tellsStory(other), why).toBe(false);
  });
});

describe('what a story is told from', () => {
  it('is their words, what they confirmed that those don’t say, and how it ended', () => {
    const { facts } = tellingOf(
      answering(
        {},
        {
          facts: [
            { id: 'f1', text: 'swapped two of the breaks', confirmed: true },
            { id: 'f2', text: 'four deckhands stayed', confirmed: true },
            { id: 'f3', text: 'two of them were new', confirmed: false },
            { id: 'f4', text: 'the cook helped too', confirmed: true },
          ],
          taps: ['It didn’t work and I learned something'],
        },
      ),
    );
    expect(facts).toEqual([
      { tells: 'said', text: WORDS },
      { tells: 'detail', text: 'four deckhands stayed' },
      { tells: 'detail', text: 'the cook helped too' },
      { tells: 'ended', text: 'It didn’t work' },
    ]);
  });

  it('is only what they tapped, where they said nothing', () => {
    const { facts } = tellingOf(answering({}, { words: '', taps: ['It worked'] }));
    expect(facts).toEqual([{ tells: 'ended', text: 'It worked' }]);
  });

  it('is each step they tapped, and says which is in their own words', () => {
    const steps = {
      started: { words: 'The ramp was iced over and the ferry was due', by: 'tap' },
      did: { words: 'I asked Femi to salt it', by: 'them' },
      ended: { words: 'They held it, and nobody minded', by: 'tap' },
    };
    const words =
      'The ramp was iced over and the ferry was due. I asked Femi to salt it. They held it, and nobody minded.';
    const people = [{ name: 'Femi', as: 'someone' }];
    const facts = [
      { tells: 'started', text: 'The ramp was iced over and the ferry was due' },
      { tells: 'did', text: 'I asked someone to salt it', isTheirs: true },
      { tells: 'ended', text: 'They held it, and nobody minded' },
    ];
    expect(tellingOf(answering({}, { words, steps, people })).facts).toEqual(facts);
    expect(
      tellingOf(
        answering(
          {},
          {
            words: words.replace(' I asked Femi to salt it.', ''),
            steps: { ...steps, did: null },
          },
        ),
      ).facts,
    ).toEqual([facts[0], facts[2]]);
    // Once they've written over it, it's a story in their own words.
    expect(tellingOf(answering({}, { words: WORDS, steps })).facts).toEqual([
      { tells: 'said', text: WORDS },
    ]);
  });

  it('runs about as long as they told it, and longer where they only tapped', () => {
    const thirty = (word: string) => Array.from({ length: 30 }, () => word).join(' ');
    const ninety = ['rope', 'deck', 'buoy'].map(thirty);
    expect(tellingOf(answering({}, { words: ninety.join(' ') })).length).toEqual([85, 110]);
    // ... with something of it tapped as well.
    const both = {
      words: ninety.join(' '),
      facts: [{ id: 'f', text: 'four stayed', confirmed: true }],
    };
    expect(tellingOf(answering({}, both)).length).toEqual([85, 110]);
    const tapped = ninety.map((text, i) => ({ id: `f${String(i)}`, text, confirmed: true }));
    expect(tellingOf(answering({}, { words: '', facts: tapped })).length).toEqual([96, 120]);
  });

  it('is never a private one', () => {
    expect(() => tellingOf(answering({}, { private: true }))).toThrow('never sent');
  });

  it('has the parts a story answers, where it was, and when', () => {
    const { parts, where, also } = tellingOf(
      answering(
        { question: 'Tell us about a time it went wrong. What did you do, and how did it end?' },
        {
          where: { kind: 'job', name: 'Kelp Ferries' },
          when: { start: '2023', end: '2023' },
        },
      ),
    );
    expect(parts).toEqual(['What did you do', 'How did it end?']);
    expect(where).toBe('Kelp Ferries');
    expect(also?.join('\n')).toContain('When: 2023');
  });

  it('has how to tell it: the tense, what they found wrong, and a sum or a number held back', () => {
    const job = { where: { kind: 'job', name: 'Kelp Ferries' } };
    const left = answering({ jobs: { now: [], left: ['Kelp Ferries'] } }, job);
    expect(tellingOf(left)).toMatchObject({
      also: ['Tell it in the past tense: they no longer work there.'],
      unsent: { hasLeft: true },
    });
    const now = answering({ jobs: { now: ['Kelp Ferries'], left: [] } }, job);
    expect(tellingOf(now).unsent?.hasLeft).toBe(false);
    // What happened is over, wherever they work now.
    const since = answering({}, { when: { start: '2022', end: null } });
    for (const going of [now, since])
      expect(tellingOf(going).also).toContainEqual(
        expect.stringMatching(/happened in the past tense, and only what’s still so today in the/u),
      );
    expect(tellingOf(answering({ found: 'long' })).also).toEqual([
      expect.stringContaining('too long'),
    ]);
    const spent = answering({}, { words: 'I spent £42,000 on a ramp.' });
    expect(tellingOf(spent).also).toEqual([expect.stringContaining('how big a sum')]);
    const unsure = answering(
      {},
      {
        words: 'I trained 14 deckhands.',
        facts: [{ id: 'f1', text: 'trained 14 deckhands', confirmed: false }],
      },
    );
    expect(tellingOf(unsure).also).toEqual([expect.stringContaining('didn’t confirm')]);
    expect(tellingOf(answering()).also).toEqual([]);
  });

  it('asks for no place to be named where they only said what kind it was', () => {
    const at = (kind: string, name: string) => {
      const { where, also } = tellingOf(answering({}, { where: { kind, name } }));
      return { where, also };
    };
    for (const [kind, name] of Object.entries(UNNAMED_PLACES))
      expect(at(kind, name)).toEqual({ where: undefined, also: [`Where it happened: ${name}.`] });
    expect(at('school', 'Saltmarsh University')).toEqual({
      where: 'Saltmarsh University',
      also: [],
    });
    // A company can be called anything.
    expect(at('job', 'Volunteering').where).toBe('Volunteering');
  });

  it('has the job, the examples and how their answers opened', () => {
    const job = { title: 'Purser', company: 'Kelpline', posting: 'You’ll run the desk.' };
    const telling = tellingOf(answering({ shown: { job }, openings: ['When the ramp stuck'] }));
    expect(telling).toMatchObject({
      job,
      examples: EXAMPLES,
      unsent: { openings: ['When the ramp stuck'] },
    });
  });

  it('shows two more stories at most, never this one nor a private one', () => {
    const story = (id: string, more: Record<string, unknown> = {}) =>
      entry({ id, words: `Story ${id}.`, ...more });
    const { stories } = tellingOf(
      answering({
        shown: {
          stories: [
            story('story-1'),
            story('a', { private: true }),
            story('b'),
            story('c'),
            story('d'),
          ],
        },
      }),
    );
    expect(stories).toEqual(['Story b.', 'Story c.']);
  });

  it('shows no story with nothing said in it', () => {
    const empty = (id: string) => entry({ id, words: '', taps: ['It worked'] });
    const desk = entry({ id: 'c', words: 'I fixed the desk.' });
    expect(
      tellingOf(answering({ shown: { stories: [empty('a'), empty('b'), desk] } })).stories,
    ).toEqual(['I fixed the desk.']);
  });

  it('shows the last four answers on the form', () => {
    const beside = ['One.', 'Two.', 'Three.', 'Four.', 'Five.'];
    expect(tellingOf(answering({ shown: { beside } })).beside).toEqual(beside.slice(1));
  });

  it('keeps the names of their jobs and what’s on their profile, in their other stories too', () => {
    const shown = {
      stories: [entry({ id: 'b', words: 'I rang Harrow about it. I rang Pike too.' })],
    };
    const { stories } = tellingOf(
      answering({ shown, jobs: { now: ['Harrow'], left: [] }, named: ['Pike'] }),
    );
    expect(stories).toEqual(['I rang Harrow about it. I rang Pike too.']);
  });

  it('says no name and no sum, in the story, their other stories or the answers beside it', () => {
    const { facts, stories, beside, unsent } = tellingOf(
      answering(
        {
          shown: {
            stories: [entry({ id: 'b', words: 'My manager Femi gave me £42,000 to spend.' })],
            beside: ['My manager Femi asked me to stay on £42,000.'],
          },
        },
        { words: 'My manager Femi was off, so I spent the £42,000 on a ramp.' },
      ),
    );
    const sent = JSON.stringify([facts, stories, beside]);
    expect(sent).not.toContain('Femi');
    expect(sent).not.toContain('42,000');
    expect(sent).toContain('My manager');
    // Kept for code, which is never sent.
    expect(unsent?.theirs).toContain('£42,000');
  });

  it('knows a person from any part of it in every other', () => {
    const shown = {
      stories: [entry({ id: 'b', words: 'Working beside Femi, I fixed the desk with Ada.' })],
      beside: ['I covered the desk while Femi and Ada were away.'],
    };
    for (const from of [
      answering({ shown }, { words: 'My manager Femi was off. My cousin Ada opened the ramp.' }),
      answering(
        { shown },
        {
          people: [
            { name: 'Femi', as: 'my manager' },
            { name: 'Ada', as: 'my cousin' },
          ],
        },
      ),
      answering(
        { shown: { ...shown, beside: [...shown.beside, 'My manager Femi and my cousin Ada.'] } },
        { words: 'Femi was off, so Ada opened the ramp.' },
      ),
      answering(
        { shown },
        {
          facts: [{ id: 'f1', text: 'asked my manager Femi and my cousin Ada', confirmed: true }],
        },
      ),
      answering({
        shown: {
          ...shown,
          stories: [
            ...shown.stories,
            entry({
              id: 'c',
              people: [
                { name: 'Femi', as: 'my manager' },
                { name: 'Ada', as: 'my cousin' },
              ],
            }),
          ],
        },
      }),
    ]) {
      const { facts, stories, beside } = tellingOf(from);
      expect(JSON.stringify([facts, stories, beside])).not.toMatch(/Femi|Ada/);
    }
  });

  it('takes the place another story was in for a place, and nothing from a private one', () => {
    const at = entry({
      id: 'b',
      words: 'I rang Harrow about it.',
      where: { kind: 'job', name: 'Harrow' },
    });
    expect(tellingOf(answering({ shown: { stories: [at] } })).stories).toEqual([at.words]);
    const hidden = entry({ id: 'c', words: 'My cousin Kelp was there.', private: true });
    const { facts } = tellingOf(
      answering({ shown: { stories: [hidden] } }, { words: 'I rang Kelp about the ramp.' }),
    );
    expect(facts[0]?.text).not.toContain('cousin');
  });

  it('keeps a name in the one story they said to, and says who it is in every other', () => {
    const asked = 'Ruby asked me to open the ramp.';
    const ruby = (as: string | null) => [{ name: 'Ruby', as }];
    const words = 'I wrote it in Ruby.';
    for (const as of [null, 'Ruby']) {
      const other = entry({ id: 'b', words, people: ruby(as) });
      const of = (people: ReturnType<typeof ruby>) => {
        const { facts, stories } = tellingOf(
          answering({ shown: { stories: [other] } }, { words: asked, people }),
        );
        return [facts[0]?.text, stories];
      };
      expect(of(ruby('my manager'))).toEqual(['My manager asked me to open the ramp.', [words]]);
      expect(of(ruby(as))).toEqual([asked, [words]]);
      // Nothing said of them in this one, so nobody's name is kept in it.
      expect(of([])).toEqual(['Someone asked me to open the ramp.', [words]]);
    }
  });

  it('says two people of one name by who each is in the story they’re in', () => {
    const femi = (as: string) => [{ name: 'Femi', as }];
    const other = entry({ id: 'b', words: 'I rang Femi.', people: femi('my cousin') });
    const { facts, stories } = tellingOf(
      answering(
        { shown: { stories: [other] } },
        { words: 'I asked Femi.', people: femi('my manager') },
      ),
    );
    expect([facts[0]?.text, stories]).toEqual(['I asked my manager.', ['I rang my cousin.']]);
  });

  it('says who somebody is, though another story keeps part of their name', () => {
    const other = entry({
      id: 'b',
      words: 'I rang Femi.',
      people: [{ name: 'Femi', as: 'Femi' }],
    });
    for (const story of [
      {
        words: 'Femi Bello asked me to open the ramp.',
        people: [{ name: 'Femi Bello', as: 'my manager' }],
      },
      { words: 'My manager Femi asked me to open the ramp.' },
    ]) {
      const { facts, stories } = tellingOf(answering({ shown: { stories: [other] } }, story));
      expect(facts[0]?.text).toBe('My manager asked me to open the ramp.');
      expect(stories).toEqual(['I rang Femi.']);
    }
  });

  it('keeps no name a story does in what isn’t a story', () => {
    const resume = 'Reported to Femi Bello.';
    const beside = ['My manager Ruby asked me to stay late.'];
    const people = [
      { name: 'Ruby', as: null },
      { name: 'Femi', as: 'Femi' },
    ];
    const words = 'I wrote it in Ruby and rang Femi.';
    const telling = tellingOf(answering({ shown: { beside }, resume }, { words, people }));
    expect(telling.facts[0]?.text).toBe(words);
    expect(telling.beside).toEqual(['My manager asked me to stay late.']);
    expect(telling.resume).toBe('Reported to someone.');
  });

  it('hides a name on the resume, and never changes a story by what’s read as one there', () => {
    const resume = 'I coached Kelp pickers.\nReported to Femi Bello.\nCrew Manager, Harrow';
    const words = 'The ramp stuck, so I asked our Duty Manager and moved the Kelp cars.';
    const telling = tellingOf(answering({ resume }, { words }));
    expect(telling.facts[0]?.text).toBe(words);
    expect(telling.resume).toBe(
      'I coached someone pickers.\nReported to someone else.\nCrew Manager, Harrow',
    );
    // Somebody the story says who they are is said so on the resume too.
    const known = answering({ resume }, { words: 'My manager Femi Bello had the key.' });
    expect(tellingOf(known).resume).toContain('Reported to my manager.');
  });

  it('never takes the company it’s for for a person', () => {
    const words = 'The ramp stuck, so I moved the Kelpline cars first.';
    const said = 'Kelpline trained my sister, and I want to join Kelpline.';
    const job = { title: 'Purser', company: 'Kelpline', posting: '' };
    const { facts, beside } = tellingOf(answering({ shown: { job, beside: [said] } }, { words }));
    expect(facts[0]?.text).toBe(words);
    expect(beside).toEqual([said]);
  });

  it('keeps a story’s sums as told where it says to, and no other’s', () => {
    const paid = 'I spent £42,000 on it.';
    const from = (isFirst: boolean) =>
      tellingOf(
        answering(
          {
            shown: {
              stories: [entry({ id: 'b', words: paid, exactFigures: !isFirst })],
              beside: [paid],
            },
            resume: paid,
            voice: [paid],
            changes: [{ drafted: paid, filled: paid }],
          },
          { words: paid, exactFigures: isFirst },
        ),
      );
    const first = from(true);
    expect(first.facts[0]?.text).toBe(paid);
    expect(JSON.stringify({ ...first, facts: [], unsent: {} })).not.toContain('42,000');
    const other = from(false);
    expect(other.stories).toEqual([paid]);
    expect(JSON.stringify({ ...other, stories: [], unsent: {} })).not.toContain('42,000');
  });

  it('gives a number they corrected, where their words still have the old one', () => {
    const { facts } = tellingOf(
      answering(
        {},
        {
          words: 'I trained 12 deckhands on the 2 new ramps before the season started.',
          facts: [
            {
              id: 'f1',
              text: 'trained 14 deckhands on the 2 new ramps before the season',
              confirmed: true,
            },
          ],
        },
      ),
    );
    expect(facts.map(({ text }) => text)).toEqual([
      expect.not.stringContaining('12'),
      'trained 14 deckhands on the 2 new ramps before the season',
    ]);
  });

  it('gives a sum they corrected, said by how big it is', () => {
    const rest =
      'on fuel by moving the late Friday crossing over to the smaller ramp before the summer season';
    const { facts } = tellingOf(
      answering(
        {},
        {
          words: `I saved the ferry company £5,000 ${rest} started.`,
          facts: [{ id: 'f1', text: `saved the ferry company £50,000 ${rest}`, confirmed: true }],
        },
      ),
    );
    expect(facts.map(({ text }) => text)).toEqual([
      expect.not.stringContaining('5,000'),
      `saved the ferry company [a sum in the tens of thousands of pounds] ${rest}`,
    ]);
  });

  it('says no name and no sum in what they confirmed, their resume, how they write or what they changed', () => {
    const paid = 'My manager Femi gave me £42,000 to spend.';
    const telling = tellingOf(
      answering(
        { resume: paid, voice: [paid], changes: [{ drafted: paid, filled: paid }] },
        { facts: [{ id: 'f1', text: paid, confirmed: true }] },
      ),
    );
    const { facts, resume, voice, changes, unsent } = telling;
    for (const sent of [
      facts[1]?.text,
      resume,
      voice?.[0],
      changes?.[0]?.drafted,
      changes?.[0]?.filled,
    ]) {
      expect(sent).toContain('My manager');
      expect(sent).not.toMatch(/Femi|42,000/);
    }
    expect(unsent?.theirs).toContain(paid);
  });

  it('is told in another order each time, and told close where that’s how they like it', () => {
    const first = tellingOf(answering()).shape.id;
    const next = tellingOf(answering({ shown: { used: [first] } })).shape.id;
    expect(next).not.toBe(first);
    expect(tellingOf(answering({ polish: 'close' })).isClose).toBe(true);
    expect(tellingOf(answering({ polish: 'polish' })).isClose).toBe(false);
  });
});

describe('a story as an answer', () => {
  it('is the best of three, in one request', async () => {
    const { answer, asked } = await told(answering(), { versions: [MADE_UP, GOOD] });
    expect(answer).toEqual({
      ok: true,
      words: GOOD.sentences.map(({ text }) => text).join(' '),
      broken: [],
      shape: tellingOf(answering()).shape.id,
      left: [],
    });
    expect(asked).toHaveLength(1);
  });

  it('is the first that’s good as it is, with nobody waiting for the others', async () => {
    const never = new Promise(() => undefined);
    const typed = JSON.stringify({ fits: true, versions: [MADE_UP, GOOD] });
    const provider = scriptedProvider([{ typed: [typed.slice(0, -2), never] }]);
    const answer = await tellStory(answering(), async (task) => (await task.run(provider)).value);
    expect(answer).toMatchObject({
      ok: true,
      words: GOOD.sentences.map(({ text }) => text).join(' '),
    });
  });

  it('is asked for once more where none can be taken, saying what was wrong', async () => {
    const { answer, asked } = await told(
      answering(),
      { versions: [MADE_UP, MADE_UP] },
      { versions: [GOOD] },
    );
    expect(answer).toMatchObject({ ok: true });
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('- “manager”: nobody like that was in it\n');
    // Once, though two versions had it, and whether it fits is asked no more.
    expect(asked[1]?.match(/nobody like that was in it/g)).toHaveLength(1);
    expect(asked[1]).not.toContain('"fits"');
  });

  it('says eight things that were wrong at most', async () => {
    const numbers = ['11', '12', '13', '14', '15', '16', '17', '18', '19'];
    const invented = { sentences: numbers.map((number) => say(`I asked ${number} deckhands.`)) };
    const { asked } = await told(answering(), { versions: [invented] }, { versions: [GOOD] });
    const [, wrong = ''] = asked[1]?.split('none of this again:\n') ?? [];
    expect(wrong.split('\n\n')[0]?.split('\n')).toHaveLength(8);
  });

  it('is none after two tries, and none where the second fails', async () => {
    const none = { ok: false, why: 'none good enough' };
    const twice = await told(answering(), { versions: [MADE_UP] }, { versions: [MADE_UP] });
    expect(twice.answer).toEqual(none);
    expect(twice.asked).toHaveLength(2);
    const failed = await told(
      answering(),
      { versions: [MADE_UP] },
      new ProviderError('unavailable', 'down'),
    );
    expect(failed.answer).toEqual(none);
  });

  it('is nothing at all where the first request fails', async () => {
    const { answer } = await told(answering(), new ProviderError('unavailable', 'down'));
    expect(answer).toBeUndefined();
  });

  it('is no answer where their AI says the story isn’t one', async () => {
    const { answer, asked } = await told(answering(), { fits: false, versions: [] });
    expect(answer).toEqual({ ok: false, why: 'not an answer to it' });
    expect(asked).toHaveLength(1);
  });

  it('is the best that breaks a rule and nothing else, with the rule, where all do', async () => {
    const short = answering({ question: `${QUESTION} (10 words max)` });
    const { answer } = await told(short, { versions: [MADE_UP, GOOD] }, { versions: [GOOD] });
    expect(answer).toMatchObject({
      ok: true,
      words: GOOD.sentences.map(({ text }) => text).join(' '),
      broken: [expect.anything()],
    });
  });

  it('is the one of those that costs least, with the parts it leaves to them', async () => {
    const question = `${QUESTION} What did you do, and what would you change? (10 words max)`;
    const ending = (last: string) => ({
      sentences: [...GOOD.sentences.slice(0, 2), say(last)].map((one) => ({ ...one, part: 1 })),
    });
    // Both run over, and one stops dead on a sentence of five words.
    const good = ending('It still sailed on the hour that night.');
    const curt = ending('It sailed on the hour.');
    for (const versions of [
      [curt, good],
      [good, curt],
    ]) {
      const { answer } = await told(answering({ question }), { versions }, { versions });
      expect(answer).toMatchObject({
        ok: true,
        words: good.sentences.map(({ text }) => text).join(' '),
        left: [expect.stringContaining('What would you change?')],
      });
    }
  });

  it('has the parts nothing they said answers, for them to add', async () => {
    const question = `${QUESTION} What did you do, how did it end, and what would you change?`;
    const parts = [1, 1, 2];
    const { answer } = await told(answering({ question }), {
      versions: [
        { sentences: GOOD.sentences.map((one, at) => ({ ...one, part: parts[at] ?? 1 })) },
      ],
    });
    expect(answer).toMatchObject({ ok: true, left: ['What would you change?'] });
  });
});
