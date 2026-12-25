import { describe, expect, it } from 'vitest';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider } from '../ai/scripted-provider';
import { plan, type Answers } from '../engine/plan';
import type { Field } from '../page/snapshot/fields';
import { heardOn } from './heard';
import { SAMPLE_QUESTIONS, type SampleQuestion } from './sample-set';
import { sortQuestion, type ModelSort } from './sort';

/*
 * SPEC 4.14's sorting, on `SAMPLE_QUESTIONS`: the clearly worded ones sorted with no
 * request, each unclear one in one request that returns its kind and its taps, and "how did you
 * hear about us?" answered from where fillfree found the job, with no request.
 */

/** The questions whose wording doesn't say their kind, each costing one request, by how each starts. */
const ASKED = [
  'What on the internet has caught your eye lately',
  'What’s the largest yearly mobile user acquisition budget',
  'Briefly describe any experience you have advising on legislation',
  'What impact will your own life experience have',
  'This role needs experience at senior staff level.',
  'Briefly describe what has shaped your understanding',
  'Tell us about your design background.',
];
const costs = (asked: string): boolean => ASKED.some((start) => asked.startsWith(start));

/** The taps their AI suggests for each question it's asked about. */
const TAPS = ['A launch that slipped', 'A crew short of hands'];

/** One of `SAMPLE_QUESTIONS` as a field on its form, empty. */
const fieldOf = ({ asked, field, options = [] }: SampleQuestion): Field => ({
  id: 'e1',
  kind: field,
  label: asked,
  group: '',
  hint: '',
  value: field === 'checkboxes' ? [] : '',
  options: options.map((label) => ({ label, value: label, chosen: false })),
  required: true,
  locked: false,
  limits: {},
});

describe('the sample questions, sorted by kind', () => {
  it('names each question that costs a request by a start no other question in the set has', () => {
    for (const start of ASKED) {
      expect(
        SAMPLE_QUESTIONS.filter(({ asked }) => asked.startsWith(start)),
        start,
      ).toHaveLength(1);
    }
  });

  it('sorts the clearly worded ones with no request, and each unclear one in one, with its taps', async () => {
    // Their AI, as a script: for each question it's asked about, in the set's order, its kind.
    const provider = scriptedProvider(
      SAMPLE_QUESTIONS.filter(({ asked }) => costs(asked)).map(({ kind }) => ({
        value: { kind, after: '', taps: TAPS, more: '' },
      })),
      { id: 'nano', ref: { kind: 'chrome-ai' } },
    );
    const ask = (task: Task<ModelSort>) =>
      runTask(task, {
        connected: [provider],
        log: { record: () => Promise.resolve() },
        retry: { sleep: () => Promise.resolve(), random: () => 0 },
      });

    for (const question of SAMPLE_QUESTIONS) {
      const before = provider.requests.length;
      const sorted = await sortQuestion(question.asked, ask);
      const requests = provider.requests.slice(before);
      if (costs(question.asked)) {
        expect(requests, question.asked).toHaveLength(1);
        expect(requests[0]?.messages.at(-1)?.content, question.asked).toContain(question.asked);
        expect(sorted, question.asked).toEqual({ kind: question.kind, asked: true, taps: TAPS });
      } else {
        expect(requests, question.asked).toEqual([]);
        expect(sorted, question.asked).toEqual({ kind: question.kind, asked: false });
      }
    }
    expect(provider.requests).toHaveLength(ASKED.length);
  });

  it('answers "how did you hear about us?" from where fillfree found the job, with no request', () => {
    const heard = heardOn('greenhouse');
    const answers: Answers = {
      profile: undefined,
      saved: [],
      workIn: null,
      ...(heard && { heard }),
    };
    const steps = SAMPLE_QUESTIONS.flatMap((question) =>
      plan([fieldOf(question)], answers).map((step) => ({ question, step })),
    ).filter(({ step }) => step.topic === 'how-heard');

    expect(steps.map(({ question }) => [question.asked, question.language])).toEqual([
      ['Where did you find out about this job?', 'en'],
      ['How did you come across this opening? (Tick every one that applies)', 'en'],
      ['Comment avez-vous découvert cette offre ?', 'fr'],
    ]);
    // Where each answer is from, and what it says: the words in the question's language, or the
    // option that says the employer's own careers page.
    const said = steps.map(({ step }) => {
      if (step.by !== 'code') return [step.by];
      const { fit } = step;
      if (fit.kind === 'text') return [step.from, fit.text];
      return [step.from, fit.kind === 'option' ? fit.option.label : fit.kind];
    });
    expect(said).toEqual([
      ['job', heard?.words.en],
      ['job', 'Coastal Crossings Career Site'],
      ['job', heard?.words.fr],
    ]);
  });
});
