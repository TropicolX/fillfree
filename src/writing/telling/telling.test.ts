import { describe, expect, it } from 'vitest';
import { runTask } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { EXAMPLES } from '../examples';
import { SHAPES } from './shapes';
import {
  endsBadly,
  FITS,
  isTold,
  tellTask,
  type Fact,
  type Telling,
  type Version,
} from './telling';

/* The one request that tells a story three ways (SPEC 4.14), on a made-up deckhand's night. */

const TELLING: Telling = {
  question: 'Tell us about a time something went wrong.',
  parts: ['Tell us about a time something went wrong.'],
  rules: [],
  language: 'en',
  facts: [
    { tells: 'started', text: 'nobody was down to open the ramp' },
    { tells: 'did', text: 'asked the day crew who could stay' },
    { tells: 'ended', text: 'it sailed on the hour' },
  ],
  shape: {
    id: 'as it went',
    steps: [
      { say: 'what was going on', from: ['started'] },
      { say: 'what was on your mind' },
      { say: 'what you did and how it is now', from: ['did', 'ended'] },
    ],
  },
  length: [40, 90],
  examples: [],
};

const SENTENCE = { text: 'It sailed.', from: [3] };
const VERSIONS = { versions: [{ sentences: [SENTENCE] }] };

/** What their AI is sent, as the scripted provider saw it, and what came back of it. */
async function sent(more: Partial<Telling> = {}, value: unknown = VERSIONS) {
  const provider = scriptedProvider([{ value }]);
  const telling = { ...TELLING, ...more };
  const task = tellTask(telling);
  const versions = await runTask(task, {
    connected: [provider],
    log: { record: () => Promise.resolve() },
    retry: { sleep: () => Promise.resolve(), random: () => 0 },
  });
  expect(provider.requests).toHaveLength(1);
  const [request] = provider.requests;
  return {
    task,
    versions,
    user: request?.messages[1]?.content ?? '',
    all: JSON.stringify(request),
  };
}

const block = (source: string, text: string) =>
  `<page_content source="${source}">\n${text}\n</page_content>`;

describe('the request that tells a story', () => {
  it('asks a strong model once, with the question and each fact by its number, as data', async () => {
    const { task, user, all, versions } = await sent();
    expect(task.needs).toMatchObject({ strong: true, structured: true });
    // It reads its three back itself, so none is thought over first.
    expect(all).toContain('"thinking":"off"');
    expect(user).toContain(block('the question on the form', TELLING.question));
    expect(user).toContain(
      block(
        'the facts: what happened, as they told it',
        [
          '1. How it started: nobody was down to open the ramp',
          '2. What they did: asked the day crew who could stay',
          '3. How it ended: it sailed on the hour',
        ].join('\n'),
      ),
    );
    expect(user).toContain('Between 40 and 90 words');
    expect(user).toContain('Write three versions');
    expect(versions).toEqual(VERSIONS);
  });

  it('gives the order to tell it in, each step with the facts it’s from', async () => {
    const { user } = await sent();
    expect(user).toContain(
      '- what was going on [1]\n- what was on your mind\n- what you did and how it is now [2, 3]',
    );
    // What they said themselves tells any of it.
    const said = await sent({ facts: [{ tells: 'said', text: 'Nobody was down, so I asked.' }] });
    expect(said.user).toContain(
      '- what was going on [1]\n- what was on your mind\n- what you did and how it is now [1]',
    );
    expect(said.user).toContain('1. In their own words: Nobody was down, so I asked.');
    // Their words are kept, and what they tapped, which is fillfree's words, is said in others.
    expect(said.user).toContain('keep the ones that sound like them');
    expect(said.user).toContain('joined to what they chose to do');
    expect(user).toContain('in other plain words than theirs');
    expect(user).not.toContain('what’s in their own words');
  });

  it('says which step of a tapped story is in their own words, which tells any of it', async () => {
    const theirs = { text: 'I asked and we sailed on the hour', isTheirs: true };
    const facts: Fact[] = [
      { tells: 'started', text: 'nobody was down to open the ramp' },
      { tells: 'did', ...theirs },
    ];
    const { user } = await sent({ facts });
    expect(user).toContain(
      '1. How it started: nobody was down to open the ramp\n2. What they did, in their own words: I asked and we sailed on the hour',
    );
    expect(user).toContain('- what was going on [1, 2]');
    expect(user).toContain('what you did and how it is now [2]');
    expect(user).toContain('in other plain words than theirs');
    expect(user).toContain('But what’s in their own words is the best there is');
    // Told in their own words throughout, it's as any story of theirs is.
    const all = await sent({ facts: facts.map((fact) => ({ ...fact, isTheirs: true })) });
    expect(all.user).toContain('Every other sentence is theirs');
    expect(all.user).not.toContain('in other plain words than theirs');
  });

  it('is told in their own words where they said it all themselves', () => {
    const tap: Fact = { tells: 'did', text: 'asked the day crew' };
    const theirs: Fact = { tells: 'ended', text: 'we sailed on the hour', isTheirs: true };
    expect(isTold([tap, theirs])).toBe(false);
    expect(isTold([theirs])).toBe(true);
    expect(isTold([{ tells: 'said', text: 'We sailed.' }, tap])).toBe(true);
    expect(isTold([])).toBe(false);
    // A fact they confirmed beside it changes neither.
    const detail = { tells: 'detail', text: 'It took ten minutes.' } as const;
    expect(isTold([theirs, detail])).toBe(true);
    expect(isTold([tap, detail])).toBe(false);
    expect(isTold([detail])).toBe(false);
  });

  it('asks for no more than they told only where the length has room for that', async () => {
    const facts = [{ tells: 'said' as const, text: 'rope '.repeat(80) }];
    const cap = 'no longer than they told it';
    expect((await sent({ facts, length: [75, 100] })).user).toContain(cap);
    expect((await sent({ facts, length: [100, 120] })).user).toContain(cap);
    // A form that asks for 150 words of somebody who told 80.
    const more = (await sent({ facts, length: [156, 195] })).user;
    expect(more).not.toContain(cap);
    expect(more).toContain('Every other sentence is theirs, told once.');
  });

  it('leaves out a step told from something they never gave', async () => {
    const { user } = await sent({ facts: TELLING.facts.slice(0, 1) });
    expect(user).toContain('- what was going on [1]\n- what was on your mind\n\n');
    expect(user).not.toContain('how it is now');
  });

  it('keeps their order and their words where that’s how they like it, and they’re theirs', async () => {
    const said = [{ tells: 'said' as const, text: 'Nobody was down, so I asked.' }];
    const { user } = await sent({ isClose: true, facts: said });
    expect(user).toContain('Tell it in the order they did');
    expect(user).not.toContain('what was on your mind');
    // What they tapped is in fillfree's words.
    const tapped = (await sent({ isClose: true })).user;
    expect(tapped).not.toContain('Tell it in the order they did');
    expect(tapped).toContain('what was on your mind');
  });

  it('says the question’s rules that a number of words doesn’t carry', async () => {
    const { user } = await sent({
      rules: [
        { kind: 'most-sentences', count: 4 },
        { kind: 'fewest-sentences', count: 2 },
        { kind: 'bullets' },
        { kind: 'most-words', count: 77 },
      ],
    });
    expect(user).toContain('4 sentences at most');
    expect(user).toContain('at least 2 sentences');
    expect(user).toContain('starts with "- "');
    expect(user).not.toContain('77');
    const words = await sent({ rules: [{ kind: 'most-words', count: 77 }] });
    expect(words.user).not.toContain('The form asks for');
  });

  it('shows who’s telling it and who reads it, and nothing of what isn’t known', async () => {
    const plain = await sent();
    for (const source of [
      'the job',
      'what its posting says',
      'their resume',
      'other things',
      'their answers already',
      'how they write',
      'draft 1',
      'answers by other people',
      'split into its parts',
    ])
      expect(plain.user, source).not.toContain(`source="${source}`);

    const { user } = await sent({
      job: {
        title: 'Night Mate',
        company: 'Kelp Ferries',
        posting: `Nights. ${'x'.repeat(9_000)}`,
      },
      resume: 'Deckhand at Harbour Ferries',
      stories: ['I kept the log.', 'I fixed the tannoy.'],
      beside: ['I like nights.'],
      voice: ['Short sentences.'],
      changes: [{ drafted: 'I assisted.', filled: 'I helped.' }],
      examples: EXAMPLES,
      where: 'Harbour Ferries',
      also: ['When: March 2024.'],
    });
    expect(user).toContain(block('the job', 'Night Mate, at Kelp Ferries'));
    expect(user).toContain('source="what its posting says"');
    expect(user).not.toContain('x'.repeat(5_001));
    expect(user).toContain(block('their resume', 'Deckhand at Harbour Ferries'));
    expect(user).toContain('I kept the log.\n\nI fixed the tannoy.');
    expect(user).toContain(block('their answers already on this form', 'I like nights.'));
    expect(user).toContain('don’t repeat a sentence, a reason or an opening from them');
    expect(user).toContain('Short sentences.');
    expect(user).toContain(block('draft 1, for a question like this one', 'I assisted.'));
    expect(user).toContain(block('draft 1, as they changed it before filling it in', 'I helped.'));
    for (const { words } of EXAMPLES) expect(user).toContain(words);
    expect(user).toContain('none of their words, phrases or facts can appear in yours');
    expect(user).toContain('Where it happened: Harbour Ferries.');
    expect(user).toContain('When: March 2024.');
  });

  it('names the job by what’s known of it, as page text and no longer than a name is', async () => {
    const page = async (title: string, company: string, posting = 'Nights.') =>
      (await sent({ job: { title, company, posting } })).user;
    expect(await page('Night Mate', '')).toContain(block('the job', 'Night Mate'));
    expect(await page('', 'Kelp Ferries')).toContain(block('the job', 'Kelp Ferries'));
    expect(await page('', '')).not.toContain('source="the job"');
    expect(await page('Night Mate', 'Kelp Ferries', '')).toContain(
      block('the job', 'Night Mate, at Kelp Ferries'),
    );
    expect(await page('Night Mate', '', '')).not.toContain('source="what its posting says"');
    expect(await page('x'.repeat(900), '')).not.toContain('x'.repeat(301));
  });

  it('never sends what’s kept for code to read', async () => {
    const { all } = await sent({
      unsent: { theirs: 'Femi was paid £42,000.', openings: ['last march the'], hasLeft: true },
    });
    for (const kept of ['Femi', '42,000', 'last march the']) expect(all).not.toContain(kept);
  });

  it('asks for each part of a question that has several, and for none made up', async () => {
    const parts = ['What went wrong', 'What did you do?'];
    const { user, versions } = await sent(
      { parts },
      { versions: [{ sentences: [{ ...SENTENCE, part: 2 }] }] },
    );
    expect(user).toContain(
      block('the question, split into its parts', '1. What went wrong\n2. What did you do?'),
    );
    expect(user).toContain('The question has 2 parts.');
    expect(user).toContain('never make an answer up for it');
    expect(versions.versions[0]?.sentences[0]?.part).toBe(2);
    expect((await sent()).user).not.toContain('parts');
  });

  it('asks first whether it answers the question only where that isn’t known', async () => {
    const asked = await sent({ asksFit: true }, { fits: false, versions: [] });
    expect(asked.user).toContain(FITS);
    expect(asked.versions).toEqual({ fits: false, versions: [] });
    const parts = ['What went wrong', 'What did you do?'];
    const inParts = await sent(
      { asksFit: true, parts },
      { fits: true, versions: [{ sentences: [{ ...SENTENCE, part: 1 }] }] },
    );
    expect(inParts.versions.fits).toBe(true);
    expect((await sent()).user).not.toContain('"fits"');
  });

  it('says what was wrong with the last three, where it’s asked again', async () => {
    const wrong = ['“40”: they gave no such number', 'it was a list'];
    const { user } = await sent({ wrong });
    expect(user).toContain(
      'none of this again:\n- “40”: they gave no such number\n- it was a list',
    );
    expect((await sent()).user).not.toContain('turned down');
  });

  it('asks for an honest thought only where it didn’t all end well', async () => {
    const ended = (text: string) => [{ tells: 'ended' as const, text }];
    for (const bad of [
      'it sailed an hour late',
      'They weren’t happy.',
      'we only got half of it',
      'I went along with it',
      'we did it but had to send one on the next day',
      'it still didn’t open',
      'it was wrong for a week and we fixed it',
      'I’d have done it differently',
      'The ferry stopped and they were annoyed.',
      'It didn’t go well in the end',
      'it never turned out as planned',
      'it didn’t end well',
      'it didn’t go to plan',
      'It didn’t go very well',
      'it didn’t go as well as we hoped',
      'it hasn’t gone all that well',
    ])
      expect(endsBadly(ended(bad)), bad).toBe(true);
    for (const good of [
      'it sailed on the hour',
      'It never happened again.',
      'They still use it today.',
      'Nothing broke.',
      'it went well in the end',
      'it didn’t take long and it went really well',
      'we didn’t lose the customer',
      'it cut the cost by a third',
      'nobody was annoyed',
      'There were no complaints.',
      'It was never late again.',
      'complaints dropped by half',
      'We had fewer complaints.',
      'late sailings went down',
      'we stopped getting it wrong',
      'we got the lost bags back',
      'it didn’t take long to get it sorted',
      'we didn’t have to change anything',
    ])
      expect(endsBadly(ended(good)), good).toBe(false);
    // How it started is no ending.
    expect(endsBadly([{ tells: 'started', text: 'it was late' }])).toBe(false);
    expect((await sent({ facts: ended('it sailed an hour late') })).user).toContain(
      'an honest one',
    );
    expect((await sent()).user).not.toContain('an honest one');
    // Told in their own words there's room for one thought, which is that one and not why they did it.
    const inTheirWords = { tells: 'said' as const, text: 'I asked for an hour more.' };
    const late = (await sent({ facts: [inTheirWords, ...ended('it sailed an hour late')] })).user;
    expect(late).toContain('the honest one about how it ended');
    expect(late).not.toContain('joined to what they chose to do');
  });

  it('gives back the first version that’s enough as the last of it is typed, and not before', async () => {
    const one = (text: string) => ({ sentences: [{ ...SENTENCE, text }] });
    const json = JSON.stringify({
      versions: [one('Late.'), one('It sailed.'), one('In the end.')],
    });
    const at = json.indexOf(',{"sentences":[{"text":"In');
    const [rest, used] = [
      Promise.withResolvers<undefined>(),
      { inputTokens: 900, outputTokens: 3 },
    ];
    const asked: string[] = [];
    const isEnough = ({ sentences: [first] }: Version) => {
      asked.push(first?.text ?? '');
      return first?.text !== 'Late.';
    };
    const typing = (...typed: (string | Promise<unknown>)[]) =>
      tellTask(TELLING, isEnough).run(scriptedProvider([{ typed, usage: used }]));

    const early = await typing(...json.slice(0, at).split(/(?<=,)/u), rest.promise, json.slice(at));
    expect(early.value).toEqual({ versions: [one('Late.'), one('It sailed.')] });
    // Each was read once, and the third's for nobody to wait for.
    expect(asked).toEqual(['Late.', 'It sailed.']);
    rest.resolve(undefined);
    expect(await early.ends).toMatchObject({ model: 'scripted', usage: used });

    // Nothing's given back early where none is enough, or none's in the shape asked for.
    asked.length = 0;
    const none = { versions: [one('Late.'), one('Late.')] };
    expect(await typing(JSON.stringify(none))).toEqual({
      value: none,
      model: 'scripted',
      usage: used,
    });
    const other = typing('{"versions":[{"sentences":"It sailed."}', ']}');
    await expect(other).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(asked).toEqual(['Late.']);
  });

  it('gives none back early where it says the facts are no answer, or hasn’t said they are', async () => {
    const asked: string[] = [];
    const isEnough = ({ sentences: [first] }: Version) => {
      asked.push(first?.text ?? '');
      return true;
    };
    const { versions } = VERSIONS;
    for (const said of [
      { fits: false, versions },
      { versions, fits: true },
    ]) {
      const json = JSON.stringify(said);
      const provider = scriptedProvider([{ typed: [json.slice(0, -1), json.slice(-1)] }]);
      const { value } = await tellTask({ ...TELLING, asksFit: true }, isEnough).run(provider);
      expect(value.versions).toEqual(versions);
      expect(value.fits).not.toBe(!said.fits);
    }
    // The second's only once it has said so, last of all.
    expect(asked).toEqual(['It sailed.']);
  });

  it('reads one that’s typed again from its start', async () => {
    const isEnough = ({ sentences }: Version) => sentences.length === 2;
    const provider = scriptedProvider([]);
    const json = (count: number) =>
      JSON.stringify({ versions: [{ sentences: Array.from({ length: count }, () => SENTENCE) }] });
    const again = await tellTask(TELLING, isEnough).run({
      ...provider,
      structured: ({ onText }) => {
        for (const soFar of [json(1), '{', json(2)]) onText?.(soFar);
        return new Promise(() => undefined);
      },
    });
    expect(again.value.versions).toEqual([{ sentences: [SENTENCE, SENTENCE] }]);
  });

  it('reads none early that lacks which part a sentence answers, where there are two', async () => {
    const asked: Version[] = [];
    const isEnough = (version: Version) => {
      asked.push(version);
      return true;
    };
    const two = { ...TELLING, parts: ['What happened?', 'What did you do?'] };
    const typing = (sentence: object) =>
      tellTask(two, isEnough).run(
        scriptedProvider([
          { typed: [JSON.stringify({ versions: [{ sentences: [sentence] }] }).slice(0, -1), '}'] },
        ]),
      );
    await expect(typing(SENTENCE)).rejects.toMatchObject({ kind: 'invalid-output' });
    expect(asked).toEqual([]);
    const { value } = await typing({ ...SENTENCE, part: 1 });
    expect(asked).toEqual(value.versions);
  });

  it('is in the question’s language', async () => {
    expect((await sent({ language: 'de' })).user).toContain('German');
  });

  it('asks for no more than it needs, whatever kind of story it is', () => {
    for (const shape of Object.values(SHAPES).flat())
      expect(tellTask({ ...TELLING, shape }).needs.inputTokens, shape.id).toBeLessThan(2_200);
  });
});
