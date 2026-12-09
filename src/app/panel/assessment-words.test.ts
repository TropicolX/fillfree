import { describe, expect, it } from 'vitest';
import { named, stoppedFor } from './assessment-words';

/* An assessment's name, the same wherever it's said (DESIGN 6, "An assessment"). */

const TEST = { assessment: 'test', label: 'How would you design a rate limiter?' } as const;
const TAKE_HOME = { assessment: 'take-home', label: 'Upload your completed brief' } as const;
const TIMED = { assessment: 'timed', label: 'Start the 30-minute test' } as const;
const RECORDED = { assessment: 'recorded', label: 'Record your answer' } as const;

describe('what the run says of the assessments it stopped for', () => {
  it('names one, and says what to do with it by its kind', () => {
    expect([TEST, TAKE_HOME, TIMED, RECORDED].map((one) => stoppedFor([one]))).toEqual([
      'This page has a test of what you know. Answer it, then carry on.',
      'This page has a take-home task. Do it, then carry on.',
      'This page has a timed test. Do it, then carry on.',
      'This page has an answer to record. Record it, then carry on.',
    ]);
  });

  it('names each kind once, in the order found, with a count where one repeats', () => {
    expect(named([TIMED, RECORDED])).toBe('a timed test and an answer to record');
    expect(named([RECORDED, TIMED, RECORDED])).toBe('2 answers to record and a timed test');
    expect(named([TEST, TAKE_HOME, TIMED])).toBe(
      'a test of what you know, a take-home task and a timed test',
    );
  });

  it('asks them to do them all, where there’s more than one, of a kind or of several', () => {
    expect(stoppedFor([TIMED, RECORDED])).toBe(
      'This page has a timed test and an answer to record. Do them, then carry on.',
    );
    expect(stoppedFor([RECORDED, RECORDED])).toBe(
      'This page has 2 answers to record. Do them, then carry on.',
    );
  });
});
