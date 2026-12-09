import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import {
  classify,
  ENTRY_TOPICS,
  NEVER_GUESSED,
  NEVER_GUESSED_ASKED,
  NEVER_GUESSED_ELSEWHERE,
  PROFILE_ASKED,
  PROFILE_TOPICS,
  type Topic,
} from './classify';
import { QUESTION_SET } from './question-set';

/*
 * The whole question set through the classifier at once: a wording added to one topic's table
 * mustn't change what any other question is read as, and this is where that shows.
 */

const field = (label: string, kind: Field['kind']): Field => ({
  id: 'e1',
  kind,
  label,
  group: '',
  hint: '',
  value: kind === 'file' || kind === 'checkboxes' ? [] : kind === 'checkbox' ? false : '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

describe('the whole question set', () => {
  it('reads every question as the topic it asks for', () => {
    const wrong = QUESTION_SET.map(([asked, kind, topic]) => ({
      asked,
      kind,
      topic,
      read: classify(field(asked, kind)).topic,
    })).filter(({ topic, read }) => topic !== read);

    // Listed whole, so one run says every question a change broke, not only the first.
    expect(wrong).toEqual([]);
  });

  it('has a question for every wording in the tables, so none is added or left unchecked', () => {
    const unasked = [...NEVER_GUESSED_ASKED, ...NEVER_GUESSED_ELSEWHERE, ...PROFILE_ASKED].flatMap(
      ([topic, wordings]) =>
        wordings
          .filter(
            (wording) =>
              !QUESTION_SET.some(
                ([asked, , read]) => read === topic && wording.test(asked.toLowerCase()),
              ),
          )
          .map((wording) => `${topic}: ${wording.source}`),
    );

    expect(unasked).toEqual([]);
  });

  it('has a question for every topic there is, the ones with no table too', () => {
    const asked = new Set<Topic>(QUESTION_SET.map(([, , topic]) => topic));
    const all: readonly Topic[] = [...PROFILE_TOPICS, ...NEVER_GUESSED, 'question', 'unknown'];
    // A part of a numbered job or school is the plan's topic, from its group: never the
    // classifier's, so no question here is one.
    const entries: readonly Topic[] = ENTRY_TOPICS;

    expect(all.filter((topic) => !asked.has(topic) && !entries.includes(topic))).toEqual([]);
  });
});
