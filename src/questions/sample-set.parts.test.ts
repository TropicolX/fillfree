import { describe, expect, it } from 'vitest';
import { checkedAnswer } from '../writing/checked';
import { askedOf, typedOnCard, type Answering } from '../writing/write';
import { SAMPLE_QUESTIONS, type SampleQuestion } from './sample-set';

/*
 * SPEC 4.14's parts, on `SAMPLE_QUESTIONS`: each question that asks several things is split
 * into them, in its own language, one that asks one thing is one part, and a draft that leaves a
 * part out is caught by the check every draft goes through.
 */

/** The parts of the set's questions that ask several things, by how each starts; the rest ask one. */
const PARTS: Readonly<Record<string, readonly string[]>> = {
  'Describe a messy problem': [
    'Describe a messy problem that spanned several teams, with no clear owner or playbook, that you framed and solved.',
    'What did you decide',
    'What did you give up for it',
    'How did you measure the result?',
  ],
  'Describe a repetitive, rules-heavy process': [
    'Describe a repetitive, rules-heavy process with a lot of volume that you moved over to AI or automation.',
    'What part of it was yours (the rules, handing cases to people, checking quality)',
    'What did it do to cost, quality and staffing?',
  ],
  'Tell us about a time': [
    "Tell us about a time an obstacle you didn't see coming threatened a goal that mattered to you.",
    'What was the goal',
    'What stood in the way',
    'What exactly did you do to recover?',
    'How did it turn out?',
  ],
  'In 150 words or fewer,': [
    'In 150 words or fewer, describe a time you turned information into something clear and useful for other people, such as a guide, a message or a talk.',
    'What were you trying to do',
    'What information did you work from',
    'What did you make or say',
    'How did you shape it for the people it was for?',
  ],
  'Much of this job is cold outreach': [
    'Are you at ease reaching out to people cold?',
    'How do you keep going when you hear no again and again?',
  ],
  'Why do you want to join Harbour Ferries': [
    'Why do you want to join Harbour Ferries, and this internship in particular?',
    'How do your studies and your work so far fit the role?',
  ],
  '¿Por qué crees que': [
    '¿Por qué crees que serías una buena opción para este puesto?',
    'Háblanos de algún reto de tu carrera que te parezca relevante para él.',
  ],
  'What on the internet': [
    'What on the internet has caught your eye lately',
    'How would you turn it into something for Practice Studio that goes beyond the feed?',
  ],
  'Technical question:': [
    'Technical question: how can you steer what an LLM outputs?',
    'Building on that, which settings or methods help you shape how a model answers a prompt?',
  ],
  'What’s the largest yearly mobile': [
    'What’s the largest yearly mobile user acquisition budget you’ve owned yourself',
    'Which channels took most of it?',
  ],
  'Tell us about your design': [
    'Tell us about your design background.',
    'What would you enjoy most about being a designer at Practice Studio?',
    'Which design tool do you work in most comfortably?',
  ],
  'Welche Kündigungsfrist': [
    'Welche Kündigungsfrist hast Du derzeit',
    'Wann könntest Du bei uns starten?',
  ],
  'What city do you live in?': [
    'What city do you live in?',
    'Could you come into our Lisbon office twice a week, paying your own travel?',
  ],
  'Hast Du bereits mit': [
    'Hast Du bereits mit Google Workspace (früher G Suite) gearbeitet?',
    'Falls ja, wie lange und bei welcher Firma?',
  ],
};
const partsSet = (asked: string) =>
  Object.entries(PARTS).find(([start]) => asked.startsWith(start))?.[1];

/** The set's questions a draft is written for: those asked in words, not chosen from a list. */
const WRITTEN = SAMPLE_QUESTIONS.filter(({ field }) => field === 'text' || field === 'longText');

const answering = ({ asked, hint }: SampleQuestion): Answering => ({
  question: asked,
  ...(hint === undefined ? {} : { hint }),
  entry: typedOnCard('I wrote the crew guide for the spring timetable.'),
});

/** A made-up sentence, with no figure in it. */
const SENTENCE = 'I wrote the guide for the crew.';

describe('parts of the sample questions', () => {
  it('splits each question that asks several things into them, and one that asks one thing is one part', () => {
    expect(WRITTEN).toHaveLength(36);
    for (const question of WRITTEN) {
      const { parts } = askedOf(answering(question));
      expect(parts, question.asked).toEqual(partsSet(question.asked) ?? [expect.any(String)]);
    }
  });

  it('has a question in the set for each entry, so none is there unchecked', () => {
    for (const start of Object.keys(PARTS)) {
      expect(WRITTEN.filter(({ asked }) => asked.startsWith(start))).toHaveLength(1);
    }
  });

  it('catches a draft that leaves out a part, on every multi-part question in the set', () => {
    const caught: string[] = [];
    for (const question of WRITTEN) {
      const to = answering(question);
      const { parts } = askedOf(to);
      if (parts.length < 2) continue;
      // Each part left out in turn, written as nothing.
      for (let left = 0; left < parts.length; left++) {
        const draft = parts.map((_, at) => (at === left ? '' : SENTENCE));
        expect(checkedAnswer({ parts: draft }, to), question.asked).toEqual({
          ok: false,
          why: 'a part left out',
        });
        caught.push(`${question.asked.slice(0, 30)}: ${left + 1}`);
      }
      // And a draft a passage short.
      expect(checkedAnswer({ parts: parts.slice(1).map(() => SENTENCE) }, to)).toEqual({
        ok: false,
        why: 'a part left out',
      });
    }
    expect(caught).toHaveLength(38);
  });

  it('lets a draft that answers every part through', () => {
    for (const question of WRITTEN) {
      const to = answering(question);
      const draft = askedOf(to).parts.map(() => SENTENCE);
      expect(checkedAnswer({ parts: draft }, to), question.asked).toMatchObject({ ok: true });
    }
  });
});
