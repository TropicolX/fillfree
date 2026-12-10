import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { BankEntry } from '../bank/entry';
import { checkedAnswer, writeAnswer, writeTwo } from './checked';
import { openingOf, openingsFor } from './openings';
import type { Answering, Told } from './write';

/*
 * Every draft the panel writes, without its tell-tales (SPEC 4.14): a made-up deckhand's story,
 * drafts written by a scripted AI, and the request that rewrites the sentences that trip.
 */

const STORY = 'The night rota kept breaking, so I redrew it, ran it and trained the new starters.';
const QUESTION = 'Tell us about a time you kept a project on track to a deadline.';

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

const answering = (fields: Record<string, unknown> = {}, more: Partial<Answering> = {}) => ({
  question: QUESTION,
  entry: entry(fields),
  ...more,
});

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

const FIRST = 'I ran the night rota at Harbour Ferries.';
const LAST = 'That winter was calm.';
/** The draft with each pattern, a sentence each, between two that trip nothing. */
const TRIPPED = [
  'I’m passionate about safe crossings.',
  'I’m excited to keep learning.',
  'I not only redrew the rota but also trained the new starters.',
  'Every crossing sailed on time!',
  'The crew — all of them — stayed.',
  'I checked the radar, the lights and the radio.',
  'I briefed the crew, the cook and the mate.',
];
const DRAFT = [FIRST, ...TRIPPED, LAST].join(' ');
const REWRITES = [
  'Safe crossings matter to me.',
  'I want to keep learning.',
  'I redrew the rota and trained the new starters.',
  'Every crossing sailed on time.',
  'All of the crew stayed.',
  'I checked the radar and the radio.',
  'I briefed the crew and the mate.',
];

describe('a draft without its tell-tales', () => {
  it('has only the sentences that tripped rewritten, in one more request, and its rules read again', async () => {
    const asked = answering({}, { maxLength: DRAFT.length - 20 });
    // Over the field's limit as written; within it once rewritten.
    const written = checkedAnswer({ parts: [DRAFT] }, asked);
    expect(written.ok && written.broken.length).toBe(1);
    const wrote = theirAi([{ value: { parts: [DRAFT] } }, { value: { sentences: REWRITES } }]);
    expect(await writeAnswer(asked, wrote.ask)).toEqual({
      ok: true,
      words: [FIRST, ...REWRITES, LAST].join(' '),
      broken: [],
    });
    expect(wrote.provider.requests).toHaveLength(2);
    expect(wrote.provider.requests[1]?.messages[1]?.content).toContain(
      'Rewrite these 7 sentences, each on its own:',
    );
  });

  it('mends what code can where the request to rewrite fails, and keeps the draft', async () => {
    const wrote = theirAi([
      {
        value: {
          parts: [`${FIRST} Every crossing sailed on time! The crew — all of them — stayed.`],
        },
      },
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);
    expect(await writeAnswer(answering(), wrote.ask)).toEqual({
      ok: true,
      words: `${FIRST} Every crossing sailed on time. The crew, all of them, stayed.`,
      broken: [],
    });
  });

  it('sends nothing more for a sentence they wrote themselves, or a buzzword they gave', async () => {
    // Their words, a fact, a tap and a hook they ticked: in another case, apostrophe or spacing.
    const theirs = answering(
      {
        words: `${STORY} We'd never  been late!`,
        facts: [{ id: 'fact-1', text: 'every crossing sailed on time!', confirmed: true }],
        taps: ['I thrive on night shifts'],
      },
      { ticked: ['a fast-paced harbour'] },
    );
    const draft = `${FIRST} We’d never been late! Every crossing sailed on time! I thrive at night. I like a fast-paced harbour.`;
    const wrote = theirAi([{ value: { parts: [draft] } }]);
    expect(await writeAnswer(theirs, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
    expect(wrote.provider.requests).toHaveLength(1);
  });

  it('takes their sentence with someone in it as theirs, as the request said it', async () => {
    const theirs = answering({ words: `${STORY} My manager, Priya, said we'd never been late!` });
    const draft = `${FIRST} My manager said we’d never been late!`;
    const wrote = theirAi([{ value: { parts: [draft] } }]);
    expect(await writeAnswer(theirs, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
    expect(wrote.provider.requests).toHaveLength(1);
    expect(JSON.stringify(wrote.provider.requests)).not.toContain('Priya');
  });

  it('takes no buzzword as theirs from a fact they haven’t confirmed', async () => {
    const drawn = answering({
      facts: [{ id: 'fact-1', text: 'Passionate about safe crossings', confirmed: false }],
    });
    const wrote = theirAi([
      { value: { parts: [`${FIRST} I’m passionate about safe crossings.`] } },
      { value: { sentences: ['Safe crossings matter to me.'] } },
    ]);
    expect(await writeAnswer(drawn, wrote.ask)).toEqual({
      ok: true,
      words: `${FIRST} Safe crossings matter to me.`,
      broken: [],
    });
  });

  it('refuses a draft, or a rewrite, that copies a sum made general as it was sent', async () => {
    const saved = answering({ words: 'We saved £240k on fuel that winter.' });
    // Refused as it's written: no rewrite is asked of a draft that can't be taken.
    const copied = 'We saved [a sum in the hundreds of thousands of pounds] on fuel!';
    const wrote = theirAi([{ value: { parts: [copied] } }, { value: { sentences: ['x'] } }]);
    expect(await writeAnswer(saved, wrote.ask)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
    expect(wrote.provider.requests).toHaveLength(1);
    const rewrote = theirAi([
      { value: { parts: ['We saved on fuel that winter!'] } },
      { value: { sentences: ['We saved [a sum in the hundreds of thousands of pounds].'] } },
    ]);
    expect(await writeAnswer(saved, rewrote.ask)).toEqual({
      ok: false,
      why: 'a figure they never gave',
    });
  });

  it('sends nothing more for a word of fillfree’s cards the question or its hint gives', async () => {
    const asked = answering(
      { shelf: 'why', words: 'I grew up near the fab.', taps: ['The product'] },
      {
        question: 'Why do you want to work on our chips?',
        hint: 'Tell us what you’d tap into here.',
      },
    );
    const draft = 'I grew up near the fab. Your chips are what I’d want to tap into.';
    const wrote = theirAi([{ value: { parts: [draft] } }]);
    expect(await writeAnswer(asked, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
    expect(wrote.provider.requests).toHaveLength(1);
  });

  it('takes a rewrite that keeps a word of the question’s', async () => {
    const asked = answering(
      { shelf: 'why', words: 'I grew up near the fab.', taps: ['The product'] },
      { question: 'What drew you to chips?' },
    );
    const wrote = theirAi([
      { value: { parts: ['I grew up near the fab. I tapped chips as the reason!'] } },
      { value: { sentences: ['Chips are what drew me.'] } },
    ]);
    expect(await writeAnswer(asked, wrote.ask)).toEqual({
      ok: true,
      words: 'I grew up near the fab. Chips are what drew me.',
      broken: [],
    });
  });

  it('takes a rewrite that keeps a buzzword they gave', async () => {
    const wrote = theirAi([
      { value: { parts: [`${FIRST} I thrive at night!`] } },
      { value: { sentences: ['At night I thrive.'] } },
    ]);
    expect(await writeAnswer(answering({ taps: ['I thrive on night shifts'] }), wrote.ask)).toEqual(
      { ok: true, words: `${FIRST} At night I thrive.`, broken: [] },
    );
  });

  it('rewrites each of two versions that trips, and sends nothing for one that doesn’t', async () => {
    const tripping = `${FIRST} Every crossing sailed on time!`;
    const clean = `${FIRST} ${LAST}`;
    for (const [first, second] of [
      [tripping, clean],
      [clean, tripping],
    ]) {
      const wrote = theirAi([
        { value: { first: { parts: [first] }, second: { parts: [second] } } },
        { value: { sentences: ['Every crossing sailed on time.'] } },
      ]);
      const told = (words = '') => ({
        ok: true,
        words: words === tripping ? `${FIRST} Every crossing sailed on time.` : words,
        broken: [],
      });
      expect(
        await writeTwo(answering(), ['Uses contractions.', 'Writes words out in full.'], wrote.ask),
      ).toEqual([told(first), told(second)]);
      expect(wrote.provider.requests).toHaveLength(2);
    }
  });
});

describe('the same question at another application', () => {
  // Their answer to it at Harbour Ferries, as the form held it.
  const SENT = `${FIRST} ${LAST}`;
  const before = [
    {
      address: 'https://jobs.example.com/harbour-ferries/apply/1',
      updatedAt: 1,
      answers: [
        {
          question: 'Tell us about a time you kept a crossing on track to a deadline.',
          answer: SENT,
        },
      ],
    },
  ];
  const HERE = 'https://jobs.example.com/coastal-crossings/apply/2';
  const elsewhere = (fields: Record<string, unknown> = {}, question = QUESTION) =>
    answering(fields, { openings: openingsFor(before, question, HERE) });

  it('opens differently: a draft that opens the same way has its first sentence rewritten', async () => {
    const wrote = theirAi([
      { value: { parts: [`${FIRST} The new starters all stayed.`] } },
      { value: { sentences: ['At Harbour Ferries, I ran the night rota.'] } },
    ]);
    const told = await writeAnswer(elsewhere(), wrote.ask);
    expect(told).toEqual({
      ok: true,
      words: 'At Harbour Ferries, I ran the night rota. The new starters all stayed.',
      broken: [],
    });
    expect(openingOf(told?.ok === true ? told.words : SENT)).not.toBe(openingOf(SENT));
    expect(wrote.provider.requests).toHaveLength(2);
    // What they told another employer is never sent: the draft's own first words are.
    const [writing, rewriting] = wrote.provider.requests.map(({ messages }) =>
      messages.map(({ content }) => content).join('\n'),
    );
    expect(writing?.toLowerCase()).not.toContain('i ran the night');
    expect(writing).not.toContain(LAST);
    expect(rewriting).toContain('begin it differently, not with "I ran the night"');
  });

  it('keeps its first sentence where the rewrite opens the same way, as code can’t change it', async () => {
    const wrote = theirAi([
      { value: { parts: [`${FIRST} The new starters all stayed.`] } },
      { value: { sentences: ['I ran the night rota at Harbour Ferries then.'] } },
    ]);
    expect(await writeAnswer(elsewhere(), wrote.ask)).toEqual({
      ok: true,
      words: `${FIRST} The new starters all stayed.`,
      broken: [],
    });
  });

  it('sends nothing more for their own sentence, a later one, or a question of another kind', async () => {
    for (const [asked, draft] of [
      [elsewhere({ words: `${FIRST} ${STORY}` }), SENT],
      [elsewhere(), `${LAST} ${FIRST}`],
      [elsewhere({}, 'Why do you want to work at Coastal Crossings?'), SENT],
    ] as const) {
      const wrote = theirAi([{ value: { parts: [draft] } }]);
      expect(await writeAnswer(asked, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
      expect(wrote.provider.requests).toHaveLength(1);
    }
  });
});

describe('a claim stronger than theirs', () => {
  // A fact they confirmed, that they helped; the draft has them leading. The question's "led" is
  // the employer's word, never theirs.
  const helped = () =>
    answering(
      {
        words: 'The skipper was ill, so I helped the mate with the night crossing.',
        facts: [{ id: 'fact-1', text: 'Helped the mate with the night crossing', confirmed: true }],
      },
      { question: 'Tell us about a time you led a crew.' },
    );
  const LED = 'I led the night crossing when the skipper was ill.';
  const HELPED = 'I helped the mate with the night crossing when the skipper was ill.';
  const requestText = ({ messages }: { messages: readonly { content: string }[] }) =>
    messages.map(({ content }) => content).join('\n');

  it('is flagged: a draft that turns a fact’s “helped” into “led” has it rewritten as they said it', async () => {
    const wrote = theirAi([
      { value: { parts: [`${LED} ${LAST}`] } },
      { value: { sentences: [HELPED] } },
    ]);
    expect(await writeAnswer(helped(), wrote.ask)).toEqual({
      ok: true,
      words: `${HELPED} ${LAST}`,
      broken: [],
    });
    const rewriting = requestText(wrote.provider.requests[1] ?? { messages: [] });
    expect(rewriting).toContain('Rewrite this sentence:\n1. I led the night crossing');
    expect(rewriting).toContain('as their own words do, and no more strongly, not "led"');
    // What they told fillfree goes with it, so the rewrite can say it as they did.
    expect(rewriting).toContain('Helped the mate with the night crossing');
  });

  it('refuses the draft where the claim stays, or the request to rewrite it fails', async () => {
    const seconds: ScriptStep[] = [
      { value: { sentences: ['Back then, I led the night crossing.'] } },
      { value: { sentences: ['Back then, the night crossing was mine to lead.'] } },
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ];
    for (const second of seconds) {
      const wrote = theirAi([{ value: { parts: [`${LED} ${LAST}`] } }, second]);
      expect(await writeAnswer(helped(), wrote.ask)).toEqual({
        ok: false,
        why: 'a claim stronger than theirs',
      });
    }
  });

  it('sends nothing more for a claim they made, an aim, a cause, “my own”, or someone else’s', async () => {
    for (const [asked, draft] of [
      [answering(), FIRST],
      [helped(), 'I helped the mate. I’d like to lead a crossing one day.'],
      [helped(), 'I helped the mate, which led to a calm crossing.'],
      [helped(), 'I helped the mate in my own way.'],
      [helped(), 'I helped the mate. The skipper led us home.'],
    ] as const) {
      const wrote = theirAi([{ value: { parts: [draft] } }]);
      expect(await writeAnswer(asked, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
      expect(wrote.provider.requests).toHaveLength(1);
    }
  });
});

describe('a job they’ve left, told as theirs now', () => {
  // They've left Harbour Ferries for Coastal Crossings; the story's at Harbour Ferries.
  const jobs = { now: ['Coastal Crossings'], left: ['Harbour Ferries'] };
  const left = (fields: Record<string, unknown> = {}, more: Partial<Answering> = { jobs }) =>
    answering({ where: { kind: 'job', name: 'Harbour Ferries' }, ...fields }, more);
  const NOW = 'I run the night rota and train the new starters.';
  const THEN = 'I ran the night rota and trained the new starters.';

  it('has the sentence rewritten in the past (SPEC 4.14: a story from a past job is told in the past tense)', async () => {
    const wrote = theirAi([
      { value: { parts: [`${NOW} ${LAST}`] } },
      { value: { sentences: [THEN] } },
    ]);
    expect(await writeAnswer(left(), wrote.ask)).toEqual({
      ok: true,
      words: `${THEN} ${LAST}`,
      broken: [],
    });
    expect(wrote.provider.requests[1]?.messages[1]?.content).toContain(
      `Rewrite this sentence:\n1. ${NOW}\n   Why: tells a job they’ve left as if they’re still there: say what they did there in the past tense.`,
    );
  });

  it('rewrites it where it’s their own words, as the request said to tell it in the past', async () => {
    const wrote = theirAi([{ value: { parts: [NOW] } }, { value: { sentences: [THEN] } }]);
    expect(await writeAnswer(left({ words: NOW }), wrote.ask)).toEqual({
      ok: true,
      words: THEN,
      broken: [],
    });
  });

  it('refuses the draft where the rewrite keeps it in the present, or the request fails', async () => {
    const seconds: ScriptStep[] = [
      { value: { sentences: ['At Harbour Ferries, I run the night rota and train starters.'] } },
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ];
    for (const second of seconds) {
      const wrote = theirAi([{ value: { parts: [`${NOW} ${LAST}`] } }, second]);
      expect(await writeAnswer(left(), wrote.ask)).toEqual({
        ok: false,
        why: 'a job left, told as now',
      });
    }
  });

  it('sends nothing more at the job they’re in, with no profile to say, or for a moment now', async () => {
    for (const [asked, draft] of [
      [left({ where: { kind: 'job', name: 'Coastal Crossings' } }), NOW],
      [left({}, {}), NOW],
      [left(), `${THEN} Now I check every rota twice.`],
    ] as const) {
      const wrote = theirAi([{ value: { parts: [draft] } }]);
      expect(await writeAnswer(asked, wrote.ask)).toEqual({ ok: true, words: draft, broken: [] });
      expect(wrote.provider.requests).toHaveLength(1);
    }
  });
});
