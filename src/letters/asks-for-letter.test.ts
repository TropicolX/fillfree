import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../boards/description';
import { asksForLetter } from './asks-for-letter';

/** A posting of one part, under `headings`, saying `lines`. */
const posting = (lines: readonly string[], headings: readonly string[] = []): PostingPart[] => [
  { headings, lines },
];

describe('whether a posting asks for a cover letter', () => {
  it('asks where a line or a heading names one', () => {
    expect(asksForLetter(posting(['Send your CV and a cover letter to the hiring team.']))).toBe(
      true,
    );
    expect(asksForLetter(posting(['Please attach a covering letter.']))).toBe(true);
    expect(asksForLetter(posting(['Tell us why in a short letter.'], ['Cover letter']))).toBe(true);
  });

  it('asks where a line says an application without one goes no further', () => {
    for (const line of [
      'Applications without a cover letter will not be considered.',
      'Applications with no cover letter will not be reviewed.',
      'CVs sent without a covering letter won’t be read.',
      'Applications without a cover letter will be rejected.',
      'We will not accept applications without a cover letter.',
      'Applications will not be considered without a covering letter.',
      'We don’t review applications with no cover letter.',
    ]) {
      expect(asksForLetter(posting([line])), line).toBe(true);
    }
  });

  it('asks where a line that names one says something else isn’t', () => {
    expect(
      asksForLetter(
        posting(['Include a cover letter. Applications without one will not be considered.']),
      ),
    ).toBe(true);
  });

  it('doesn’t ask where the line that names one says it isn’t needed', () => {
    for (const line of [
      'No cover letter needed.',
      'There’s no need for a cover letter.',
      'Apply in two minutes, without a cover letter.',
      'A cover letter is optional.',
      'Cover letters are not required.',
      'CV and cover letter (optional)',
      'You don’t need to send a cover letter.',
      'We do not read cover letters.',
      'No cover letter needed. Incomplete applications will be rejected.',
    ]) {
      expect(asksForLetter(posting([line])), line).toBe(false);
    }
  });

  it('doesn’t ask where nothing names one', () => {
    expect(asksForLetter(posting(['Plan routes for 40 drivers.'], ['What you’ll do']))).toBe(false);
    expect(asksForLetter([])).toBe(false);
  });

  it('asks where any part does, though another says it isn’t needed', () => {
    expect(
      asksForLetter([
        ...posting(['No cover letter needed for the first round.']),
        ...posting(['Shortlisted people send a cover letter.'], ['Next steps']),
      ]),
    ).toBe(true);
  });
});
