import { describe, expect, it } from 'vitest';
import { runTask } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { EXAMPLES } from '../examples';
import { SHAPES } from './shapes';
import { endsBadly, FITS, tellTask, type Telling } from './telling';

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

const SENTENCE = { text: 'It sailed.', from: [3], added: '', without: '', instead: [] };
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
    const { task, user, versions } = await sent();
    expect(task.needs).toMatchObject({ strong: true, structured: true });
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
    expect(user).toContain('in other plain words than theirs');
  });

  it('keeps their order and their words where that’s how they like it', async () => {
    const { user } = await sent({ isClose: true });
    expect(user).toContain('Tell it in the order they did');
    expect(user).not.toContain('what was on your mind');
  });

  it('shows who’s telling it and who reads it, and nothing of what isn’t known', async () => {
    const plain = await sent();
    for (const source of [
      'the job',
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
    expect(user).toContain('source="the job: Night Mate at Kelp Ferries"');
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

  it('names a job page with no company, or no title, by what it has', async () => {
    const page = async (title: string, company: string) =>
      (await sent({ job: { title, company, posting: 'Nights.' } })).user;
    expect(await page('Night Mate', '')).toContain('source="the job: Night Mate"');
    expect(await page('', 'Kelp Ferries')).toContain('source="the job: Kelp Ferries"');
    expect(await page('', '')).toContain('source="the job"');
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
    for (const bad of ['it sailed an hour late', 'They weren’t happy.', 'we only got half of it'])
      expect(endsBadly(ended(bad)), bad).toBe(true);
    expect(endsBadly(ended('it sailed on the hour'))).toBe(false);
    // How it started is no ending.
    expect(endsBadly([{ tells: 'started', text: 'it was late' }])).toBe(false);
    expect((await sent({ facts: ended('it sailed an hour late') })).user).toContain(
      'an honest one',
    );
    expect((await sent()).user).not.toContain('an honest one');
  });

  it('is in the question’s language', async () => {
    expect((await sent({ language: 'de' })).user).toContain('German');
  });

  it('asks for no more than it needs, whatever kind of story it is', () => {
    for (const shape of Object.values(SHAPES).flat())
      expect(tellTask({ ...TELLING, shape }).needs.inputTokens, shape.id).toBeLessThan(2_200);
  });
});
