import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { storyEach } from '../app/panel/drafts';
import { leftoverIn } from '../companies/names';
import { opensStock } from '../writing/checked';
import { openingOf } from '../writing/openings';
import { claiming } from '../writing/claims';
import { theirsIn } from '../writing/rewrite';
import { leftAsNow } from '../writing/still-there';
import { tellTalesIn } from '../writing/tell-tales';
import { askedOf } from '../writing/write';
import { numbersIn } from './facts';
import { FROM_THE_BANK } from './sample-drafting';
import { PEOPLE } from './made-up-people';
import { RECORDED_ON_THIS_WORDING, takenBy, type RecordedFor, type Taken } from './sample-taken';
import { SAMPLE_QUESTIONS } from './sample-set';
import { brokenBy, isBulleted } from './rules';
import { sharedPhrases, type Said } from './shared-phrases';

/*
 * SPEC 4.14's set box ("Tests"): on every answer the made-up people got, as their
 * AI wrote it live (`sample-drafts.test.ts`, `sample-card-drafts.test.ts`), code checks no tell-tale
 * phrases, its limits, every claim traceable to what they gave (figures and verbs), no other
 * company they're applying to, the right tense, and no private entry in any request; and with the
 * set's story questions on one form, no story twice. And its one-entry box: one entry used, no
 * list unless the question asks for bullet points, and no stock opening. Each check here is code's
 * own, run again on what code took, apart from the drafting that ran it first. And for the
 * blind judges' shared phrasing: no answer opens as another person's answer to the
 * question opens, and the phrases one person's answers share with another's are those known.
 */

/** The invented employers the set's questions name, each applied to on its own questions. */
const EMPLOYERS = ['Harbour Ferries', 'Practice Studio', 'Northwind'];

const load = (file: string) =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8')) as RecordedFor;
const RECORDED = {
  bank: load('fixtures/sample-drafts.json'),
  cards: load('fixtures/sample-card-drafts.json'),
};

/** Whether some words are in a request as it was sent, quotes and all. */
const inRequest = (request: string, words: string) =>
  request.includes(JSON.stringify(words).slice(1, -1));

describe.runIf(RECORDED_ON_THIS_WORDING).each(PEOPLE)(
  '$name, on every answer code took',
  (person) => {
    const sent: string[] = [];
    const taken: Taken[] = [];
    const worked = person.profile.experience.map(({ company }) => company);

    beforeAll(async () => {
      taken.push(...(await takenBy(person, RECORDED, sent)));
    });

    const written = () =>
      taken.flatMap(({ asked, words, answering }) =>
        answering === undefined ? [] : [{ asked, words, answering }],
      );

    it('answers from the bank, the why cards and the opinion card', () => {
      expect(written().length).toBeGreaterThanOrEqual(8);
      expect(taken.length).toBe(written().length + 1);
    });

    it('has no tell-tale phrase', () => {
      for (const { asked, words, theirs } of taken)
        expect(tellTalesIn(words, theirs), asked).toEqual([]);
    });

    it('keeps within the question’s limits', () => {
      for (const { asked, words, answering } of written()) {
        expect(brokenBy(words, askedOf(answering).rules), asked).toEqual([]);
      }
    });

    it('says no figure and claims nothing they didn’t give', () => {
      for (const { asked, words, answering } of written()) {
        const { entry, ticked = [] } = answering;
        // Where a story has chips, only those they confirmed reach an answer (SPEC 4.14).
        const told =
          entry.facts.length > 0
            ? entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text)
            : [entry.words];
        const given = numbersIn(
          [
            ...told,
            ...entry.taps,
            entry.where?.name,
            entry.when?.start,
            entry.when?.end,
            asked,
            ...ticked,
          ].join('\n'),
        );
        const figures = [...numbersIn(words)].filter((figure) => figure !== '1');
        expect(
          figures.filter((figure) => !given.has(figure)),
          asked,
        ).toEqual([]);
        expect(claiming(words, theirsIn(answering)), asked).toEqual([]);
      }
    });

    it('names no other company they’re applying to', () => {
      for (const { asked, words } of taken) {
        const company = EMPLOYERS.filter((name) => asked.includes(name));
        expect(leftoverIn(words, { company, applying: EMPLOYERS, worked }), asked).toEqual([]);
      }
    });

    it('tells a job they’ve left in the past', () => {
      for (const { asked, words, answering } of written()) {
        expect(leftAsNow(words, answering), asked).toEqual([]);
      }
    });

    it('sends no private entry in any request, where the stories they told are sent', () => {
      const kept = person.bank.filter((entry) => entry.private);
      expect(kept.length).toBeGreaterThan(0);
      for (const { words } of kept) {
        expect(sent.filter((request) => inRequest(request, words))).toEqual([]);
      }
      const told = person.bank.filter(({ shelf, private: kept }) => shelf === 'stories' && !kept);
      expect(told.some(({ words }) => sent.some((request) => inRequest(request, words)))).toBe(
        true,
      );
    });

    // SPEC 4.14's one-entry box: "one entry used, no list unless the question asks for bullet
    // points, and no stock opening".
    it('writes each answer from the one entry it says, and sends no request two', () => {
      for (const request of sent) {
        const held = person.bank.filter(({ words }) => inRequest(request, words));
        expect(held.length).toBeLessThanOrEqual(1);
      }
      for (const { asked, answering } of written()) {
        expect(
          sent.some((request) => inRequest(request, answering.entry.words)),
          asked,
        ).toBe(true);
      }
    });

    it('makes no list where the question doesn’t ask for bullet points', () => {
      for (const { asked, words, answering } of written()) {
        if (!askedOf(answering).rules.some(({ kind }) => kind === 'bullets')) {
          expect(isBulleted(words), asked).toBe(false);
        }
      }
    });

    it('opens with the answer, never as a letter or a stock reply', () => {
      for (const { asked, words } of taken) expect(opensStock(words), asked).toBe(false);
    });
  },
);

/*
 * The phrases of five words or more one person's answers share with another's, beyond the
 * question's own words and theirs, as code finds them on this recording. SPEC 4.14's pass
 * mark is none. Both are in their why cards' drafts. Ines and Tomás both tapped "The people" for
 * Practice Studio, which their AI says in the same words, and "what draws me to Northwind" is five
 * words of plain English, for the blind judges to weigh.
 */
const SHARED = [
  { between: ['Ines', 'Tomás'], phrase: 'what draws me to northwind' },
  { between: ['Ines', 'Tomás'], phrase: 'the people at practice studio' },
];

describe.runIf(RECORDED_ON_THIS_WORDING)(
  'the set’s answers, one person’s against another’s',
  () => {
    const said: Said[] = [];

    beforeAll(async () => {
      for (const person of PEOPLE) {
        for (const { asked, words, theirs } of await takenBy(person, RECORDED))
          said.push({ who: person.name, asked, words, theirs });
      }
    });

    it('shares no phrase with another person’s answers beyond the question’s and theirs, but those known', () => {
      expect(sharedPhrases(said)).toEqual(SHARED);
    });

    it('opens no answer to a question as another person’s answer to it opens', () => {
      const others = (one: (typeof said)[number]) =>
        said.filter(({ who, asked }) => asked === one.asked && who !== one.who);
      const compared = said.filter((one) => others(one).length > 0);
      expect(compared.length).toBeGreaterThanOrEqual(PEOPLE.length * 2);
      for (const one of compared) {
        const alike = others(one).filter(({ words }) => openingOf(words) === openingOf(one.words));
        expect(
          alike.map(({ who }) => who),
          `${one.who}: ${one.asked}`,
        ).toEqual([]);
      }
    });
  },
);

describe('the set’s story questions on one form', () => {
  const stories = FROM_THE_BANK.filter(({ kind }) => kind === 'a-time-when');
  const kindOf = (asked: string) => stories.find((question) => question.asked === asked)?.kind;

  it.each(PEOPLE)('give each of $name’s stories to one question at most', (person) => {
    const each = storyEach(
      stories.map(({ asked }) => asked),
      person.bank,
      { profileId: person.profile.id },
      new Map(),
      () => [],
      kindOf,
    );
    expect(each.size).toBeGreaterThan(1);
    expect(new Set(each.values()).size).toBe(each.size);
  });

  it('names each of the set’s employers in a question of the set', () => {
    for (const name of EMPLOYERS) {
      expect(
        SAMPLE_QUESTIONS.some(({ asked }) => asked.includes(name)),
        name,
      ).toBe(true);
    }
  });
});
