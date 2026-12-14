import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import { runTask } from '../ai/run-task';
import { BankEntry } from '../bank/entry';
import { Profile } from '../profiles/profile';
import { languageOf } from '../questions/language';
import { SAMPLE_QUESTIONS } from '../questions/sample-set';
import { writeAnswer, writeTwo, type Checked } from './checked';
import { fromResume } from './from-resume';
import { voiceFor, voiceLines } from './voice';
import type { Told } from './write';

/**
 * Live checks of how an answer is written (SPEC 4.14), opt-in as the adapters' are: LIVE_CHECKS=1
 * runs them, with the key read from LIVE_ENV_FILE (or .env at the repo root). The key is never
 * printed or put on a command line.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

/** A made-up deckhand's resume, whose bullets alone show it's spelt the British way. */
const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  contact: { fullName: 'Jo Ferris', email: 'jo.ferris@example.com' },
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deckhand',
      highlights: [
        'Organised the winter refit of two ferries.',
        'Prioritised safety drills for every new deckhand.',
        'Standardised the colour codes on the shift rota.',
      ],
    },
  ],
});

/** Their story, with no word in it that's spelt two ways. */
const STORY = BankEntry.parse({
  id: 'story-1',
  createdAt: 2,
  updatedAt: 2,
  profileId: null,
  shelf: 'stories',
  words:
    'Two deckhands were off sick the week the timetable changed. I rang round the night crew, swapped three shifts and put the new rota up in the mess. We kept every sailing that week.',
  where: { kind: 'job', name: 'Harbour Ferries' },
}) as Told;

/** A contraction of a pronoun's or of "not": never a possessive, as "the crew's" isn't one. */
const CONTRACTION = /\b(?:i|you|we|they|it|that|there|what)['’](?:m|re|ve|ll|d|s)\b|n['’]t\b/gi;

/** A version's words, where code took it. */
const wordsOf = (checked: Checked | undefined): string =>
  checked?.ok === true ? checked.words : '';

/** How many words its sentences have, on average. */
function sentenceLength(words: string): number {
  const sentences = words.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim() !== '');
  return words.split(/\s+/).length / Math.max(sentences.length, 1);
}

/** Praise of a company, which a why answer leaves out: what stands out to them is enough. */
const PRAISE =
  /\b(?:amazing|incredible|impressive|admir\w*|renowned|world-class|innovative|outstanding|fantastic|excellent|reputation|industry-leading)\b/i;

/** The words the question invites that are spelt two ways, each way. */
const AMERICAN = /\b(?:re)?organiz|\bprioritiz|\bcolor/i;
const BRITISH = /\b(?:re)?organis|\bprioritis|\bcolour/i;

describe.runIf(key)('an answer written live', () => {
  const claude = anthropic({ id: 'live', apiKey: key ?? '' });

  it(
    'is spelt as their resume is, though the question is spelt the other way',
    { timeout: 180_000 },
    async () => {
      const voice = voiceLines(voiceFor(PROFILE, [STORY]));
      expect(voice).toEqual(['British spelling, like “organised” and “prioritised”.']);

      const checked = await writeAnswer(
        {
          question:
            'Tell us about a time you had to reorganize your team’s schedule at short notice. How did you prioritize?',
          entry: STORY,
          voice,
          polish: 'polish',
        },
        (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
      );

      expect(checked?.ok).toBe(true);
      const words = checked?.ok === true ? checked.words : '';
      expect(words).not.toMatch(AMERICAN);
      expect(words).toMatch(BRITISH);
    },
  );

  it(
    'writes the part a why card can’t answer from what they said for it, named by its number',
    { timeout: 180_000 },
    async () => {
      const why = BankEntry.parse({
        id: 'why-1',
        createdAt: 3,
        updatedAt: 3,
        profileId: null,
        shelf: 'why',
        words: 'I grew up watching the ferries from the harbour wall.',
        taps: ['Growth'],
      }) as Told;

      const checked = await writeAnswer(
        {
          question:
            'Why do you want to join Harbour Ferries? How does your work so far fit the role?',
          entry: why,
          polish: 'polish',
          theirParts: [
            {
              part: 'How does your work so far fit the role?',
              words: 'I ran the night crossings rota for two winters.',
            },
          ],
        },
        (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
      );

      expect(checked?.ok).toBe(true);
      const [first = '', second = ''] = wordsOf(checked).split(/\n\s*\n/u);
      expect(second).toMatch(/\bnight\b/i);
      expect(first).not.toMatch(/\bnight\b/i);
    },
  );

  /** Two versions of the deckhand's story, differing in one trait, as the side panel asks. */
  const twoOf = (leaving: 'contractions' | 'sentences', versions: readonly [string, string]) =>
    writeTwo(
      {
        question: 'Tell us about a time you kept things running when the team was short.',
        entry: STORY,
        voice: voiceLines(voiceFor(PROFILE, [STORY]), {}, leaving),
        polish: 'polish',
      },
      versions,
      (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
    );

  it(
    'writes two short versions, one with contractions and one with none',
    { timeout: 180_000 },
    async () => {
      const two = await twoOf('contractions', ['Uses contractions.', 'Writes words out in full.']);

      expect(two?.map((checked) => checked.ok)).toEqual([true, true]);
      const [first, second] = [wordsOf(two?.[0]), wordsOf(two?.[1])];
      expect(first.match(CONTRACTION)?.length ?? 0, first).toBeGreaterThan(0);
      expect(second.match(CONTRACTION) ?? [], second).toEqual([]);
      for (const words of [first, second]) {
        expect(words.split(/\s+/).length, words).toBeLessThanOrEqual(60);
      }
    },
  );

  it(
    'writes two short versions, one in short sentences and one in long',
    { timeout: 180_000 },
    async () => {
      const two = await twoOf('sentences', [
        'Short sentences, 12 words or fewer.',
        'Long sentences, more than 20 words.',
      ]);

      expect(two?.map((checked) => checked.ok)).toEqual([true, true]);
      const [first, second] = [wordsOf(two?.[0]), wordsOf(two?.[1])];
      expect(sentenceLength(first), first).toBeLessThanOrEqual(12);
      expect(sentenceLength(second), second).toBeGreaterThan(20);
      for (const words of [first, second]) {
        expect(words.split(/\s+/).length, words).toBeLessThanOrEqual(60);
      }
    },
  );

  it(
    'says of the company only the hook they ticked, as what stands out to them, and never the pay',
    { timeout: 180_000 },
    async () => {
      // The why card's note: what drew them, "The pay" among it, their line, and one tick.
      const note = BankEntry.parse({
        id: 'why-card',
        createdAt: 0,
        updatedAt: 0,
        profileId: null,
        shelf: 'why',
        words: 'I grew up on the island ferries.',
        taps: ['The people', 'The pay'],
      }) as Told;
      const checked = await writeAnswer(
        {
          question: 'Why do you want to work at Harbour Ferries?',
          entry: note,
          ticked: ['the four-day week'],
          polish: 'polish',
        },
        (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
      );

      expect(checked?.ok).toBe(true);
      const words = wordsOf(checked);
      expect(words).toMatch(/four-day week/i);
      expect(words).toMatch(/island ferries/i);
      expect(words).not.toMatch(PRAISE);
      expect(words).not.toMatch(/\b(?:pay|paid|salary|wages?|money)\b/i);
    },
  );

  it(
    'tells a story from a job they’ve left in the past, and one about the job they’re in in the present',
    { timeout: 180_000 },
    async () => {
      const jobs = { now: ['Coastal Crossings'], left: ['Harbour Ferries'] };
      const told = (words: string, name: string) =>
        BankEntry.parse({
          id: 'story-2',
          createdAt: 2,
          updatedAt: 2,
          profileId: null,
          shelf: 'stories',
          words,
          where: { kind: 'job', name },
        }) as Told;
      const write = (entry: Told) =>
        writeAnswer(
          { question: 'Tell us how you keep a crew organised.', entry, jobs, polish: 'polish' },
          (task) =>
            runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
        );

      // Told in the present of a job they've left: the request's tense is what turns it.
      const left = wordsOf(
        await write(
          told(
            'I run the night rota and I train every new deckhand on the radio checks.',
            'Harbour Ferries',
          ),
        ),
      );
      // Told in no tense at all, of the job they're in: its verbs are theirs, so no claim trips.
      const now = wordsOf(
        await write(
          told(
            'Running the night rota, and training every new deckhand on the radio checks.',
            'Coastal Crossings',
          ),
        ),
      );
      // What they did there, and do here: "I kept", "I also train", "I'm the one who trains".
      const did = /\b(?:ran|trained|kept)\b/;
      const does = /\b(?:I|we) (?:also |still )?(?:keep|run|train)\b|\bI['’]m\b/i;
      expect(left).toMatch(did);
      expect(left).not.toMatch(does);
      expect(now).toMatch(does);
      expect(now).not.toMatch(did);
    },
  );

  it(
    'names no one else in what it writes, and says who they are as their story does',
    { timeout: 180_000 },
    async () => {
      const entry = BankEntry.parse({
        id: 'story-3',
        createdAt: 2,
        updatedAt: 2,
        profileId: null,
        shelf: 'stories',
        words:
          'My manager, Priya Shah, asked me to cover the night crossings when two deckhands were off sick. Tunde said the rota would never hold, so I rang round the night crew and swapped three shifts. We kept every sailing that week.',
        where: { kind: 'job', name: 'Harbour Ferries' },
      }) as Told;
      const checked = await writeAnswer(
        {
          question: 'Tell us about a time you kept things running when the team was short.',
          entry,
          polish: 'polish',
        },
        (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
      );

      expect(checked?.ok).toBe(true);
      const words = wordsOf(checked);
      expect(words).not.toMatch(/Priya|Shah|Tunde/);
      expect(words, words).toMatch(/\bmy manager\b/i);
    },
  );

  it(
    'says a sum of money by how big it is, never the sum, and keeps a share as it is',
    { timeout: 180_000 },
    async () => {
      const entry = BankEntry.parse({
        id: 'story-4',
        createdAt: 2,
        updatedAt: 2,
        profileId: null,
        shelf: 'stories',
        words:
          'Fuel was eating the budget, so I rebuilt the night timetable round the tides. We saved £240k that year, and cut late sailings by 30%.',
        where: { kind: 'job', name: 'Harbour Ferries' },
      }) as Told;
      const checked = await writeAnswer(
        { question: 'Tell us about a time you saved your team money.', entry, polish: 'polish' },
        (task) => runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } }),
      );

      expect(checked?.ok).toBe(true);
      const words = wordsOf(checked);
      expect(words).not.toMatch(/240|£/);
      expect(words, words).toMatch(/six-figure|hundreds of thousands/i);
      expect(words).toContain('30%');
    },
  );

  it(
    'says whether a story answers a question on no theme, in the one request',
    { timeout: 180_000 },
    async () => {
      const question = 'Tell us about a time you had to adapt quickly.';
      const radios = BankEntry.parse({
        id: 'story-5',
        createdAt: 2,
        updatedAt: 2,
        profileId: null,
        shelf: 'stories',
        words:
          'I ran a bake sale at the Pier Cafe to raise money for new radios on the bridge. We raised enough for four handsets.',
        where: { kind: 'job', name: 'Harbour Ferries' },
      }) as Told;
      const ask = <T>(task: Parameters<typeof runTask<T>>[0]) =>
        runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } });
      const NOT_AN_ANSWER = { ok: false, why: 'not an answer to it' };

      expect(await writeAnswer({ question, entry: radios, polish: 'polish' }, ask)).toEqual(
        NOT_AN_ANSWER,
      );
      expect(
        await writeTwo({ question, entry: radios, polish: 'polish' }, ['Short.', 'Long.'], ask),
      ).toEqual([NOT_AN_ANSWER, NOT_AN_ANSWER]);
      const fits = await writeAnswer({ question, entry: STORY, polish: 'polish' }, ask);
      expect(fits?.ok, JSON.stringify(fits)).toBe(true);
    },
  );

  it(
    'writes from the line of their resume that answers a question, and says where the line doesn’t',
    { timeout: 180_000 },
    async () => {
      const ask = <T>(task: Parameters<typeof runTask<T>>[0]) =>
        runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } });
      const draftOf = async (question: string) => {
        const entry = fromResume(question, 'a-time-when', PROFILE);
        if (entry === undefined) throw new Error(`no line for: ${question}`);
        return { entry, checked: await writeAnswer({ question, entry, polish: 'polish' }, ask) };
      };

      const refit = await draftOf('Tell us about a time you organised a big piece of work.');
      expect(refit.entry.words).toBe('Organised the winter refit of two ferries.');
      expect(refit.checked?.ok, JSON.stringify(refit.checked)).toBe(true);

      // The line shares "safety" with the question, and says nothing of a disagreement.
      const drills = await draftOf('Tell us about a time you disagreed with someone about safety.');
      expect(drills.entry.words).toBe('Prioritised safety drills for every new deckhand.');
      expect(drills.checked).toEqual({ ok: false, why: 'not an answer to it' });
    },
  );

  it(
    'answers each of the sample questions in its own language, from a story told in English',
    { timeout: 180_000 },
    async () => {
      // `SAMPLE_QUESTIONS`: its one question a draft is written for in Spanish, and one in English.
      const asking = (start: string) => {
        const found = SAMPLE_QUESTIONS.find(({ asked }) => asked.startsWith(start));
        if (found === undefined) throw new Error(`not in the set: ${start}`);
        return found;
      };
      const questions = [
        asking('¿Por qué crees que serías una buena opción'),
        asking('Tell us about a time an obstacle'),
      ];
      const ask = <T>(task: Parameters<typeof runTask<T>>[0]) =>
        runTask(task, { connected: [claude], log: { record: () => Promise.resolve() } });

      for (const { asked, language } of questions) {
        const checked = await writeAnswer({ question: asked, entry: STORY, polish: 'polish' }, ask);
        expect(checked?.ok, JSON.stringify(checked)).toBe(true);
        expect(languageOf(wordsOf(checked)), wordsOf(checked)).toBe(language);
      }
    },
  );
});
