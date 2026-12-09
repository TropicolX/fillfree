import { describe, expect, it } from 'vitest';
import { runTask } from '../ai/run-task';
import { scriptedProvider } from '../ai/scripted-provider';
import { BankEntry } from '../bank/entry';
import { writeTask, type Answering, type Told } from '../writing/write';
import { LANGUAGES, answerLanguage, writeIn, type Language } from './language';
import { SAMPLE_QUESTIONS } from './sample-set';

/*
 * SPEC 4.14's languages, on `SAMPLE_QUESTIONS`: each one a draft is written for is answered
 * in its own language, as its words tell it, whatever language the story was told in, and one too
 * short to tell takes its posting's. That the drafts come back in it is the live check's, in
 * `src/writing/write.live.test.ts`.
 */

/**
 * The set's questions a draft is written from a story for: asked in words, and neither a fact the
 * profile holds nor one left to the person.
 */
const DRAFTED = SAMPLE_QUESTIONS.filter(
  ({ field, kind }) =>
    (field === 'text' || field === 'longText') && kind !== 'factual' && kind !== 'sensitive',
);

/** The same made-up story, told in English and in German. */
const TOLD = [
  'Two deckhands were off sick the week the timetable changed. I rang round the night crew, and we kept every sailing.',
  'Zwei Matrosen waren krank, als sich der Fahrplan änderte. Ich habe die Nachtschicht angerufen, und wir haben jede Fahrt gehalten.',
] as const;

const story = (words: string): Told =>
  BankEntry.parse({
    id: 'story-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    words,
  }) as Told;

/** What their AI is told to write it from: the request's user message. */
async function requestFor(answering: Answering): Promise<string> {
  const provider = scriptedProvider([{ value: { fits: true, parts: ['I rang round the crew.'] } }]);
  await runTask(writeTask(answering), {
    connected: [provider],
    log: { record: () => Promise.resolve() },
    retry: { sleep: () => Promise.resolve(), random: () => 0 },
  });
  return provider.requests[0]?.messages[1]?.content ?? '';
}

/** A made-up posting in each language a question too short to tell is asked in. */
const POSTING: Partial<Record<Language, string>> = {
  de: 'Wir suchen eine Person, die mit uns und unseren Kunden arbeitet.',
  es: 'Buscamos una persona para trabajar con nosotros y con los equipos de la flota.',
};

describe('the language of the sample questions’ answers', () => {
  it('tells the language of each question a draft is written for, from its own words', () => {
    expect(DRAFTED).toHaveLength(22);
    expect(DRAFTED.map(({ asked }) => [asked, answerLanguage(asked)])).toEqual(
      DRAFTED.map(({ asked, language }) => [asked, language]),
    );
    expect([...new Set(DRAFTED.map(({ language }) => language))]).toEqual(['en', 'es']);
  });

  it('asks for each answer in the question’s language, whatever language the story was told in', async () => {
    for (const { asked, hint, language } of DRAFTED) {
      for (const words of TOLD) {
        const user = await requestFor({
          question: asked,
          ...(hint === undefined ? {} : { hint }),
          entry: story(words),
        });
        expect(user, asked).toContain(writeIn(language));
        for (const other of LANGUAGES.filter((one) => one !== language)) {
          expect(user, asked).not.toContain(writeIn(other));
        }
      }
    }
  });

  it('takes its posting’s language for a question too short to tell', () => {
    // Each says too few of its language's everyday words; none is a draft's.
    const short = SAMPLE_QUESTIONS.filter(
      ({ asked, language }) => language !== 'en' && answerLanguage(asked) === 'en',
    );
    expect(short.map(({ asked }) => asked)).toEqual([
      '¿Cómo es tu nivel de inglés?',
      'Deine Gehaltsvorstellung?',
      'Welchem Geschlecht fühlst Du Dich zugehörig?',
    ]);
    for (const { asked, language } of short) {
      expect(answerLanguage(asked, POSTING[language]), asked).toBe(language);
    }
  });
});
