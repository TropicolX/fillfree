import { describe, expect, it } from 'vitest';
import { A4, LETTER, type Page } from '../../documents/pages';
import { LINNEA } from '../../documents/resume.fixture';
import { Profile } from '../../profiles/profile';
import { fileNameOf, nameOf, summaryOf } from './resume-words';

const named = (fullName: string | undefined) =>
  Profile.parse({ ...LINNEA, contact: { ...LINNEA.contact, fullName } });

describe('the words around a resume', () => {
  it('names the template, the paper, and how many pages', () => {
    const on = (paper: Page['paper'], count: number): Page[] =>
      Array.from({ length: count }, () => ({ paper, placed: [] }));
    expect([summaryOf(on(A4, 1)), summaryOf(on(A4, 2)), summaryOf(on(LETTER, 3))]).toEqual([
      'Plain · A4 · 1 page',
      'Plain · A4 · 2 pages',
      'Plain · Letter · 3 pages',
    ]);
  });

  it('saves the PDF under the person’s name, or as a resume without one', () => {
    expect([
      fileNameOf(named('Linnea Haverkamp')),
      fileNameOf(named('  Linnea \t Haverkamp ')),
      fileNameOf(named('   ')),
      fileNameOf(named(undefined)),
    ]).toEqual([
      'Linnea Haverkamp resume.pdf',
      'Linnea Haverkamp resume.pdf',
      'Resume.pdf',
      'Resume.pdf',
    ]);
    expect([nameOf(named(' Linnea Haverkamp ')), nameOf(named(''))]).toEqual([
      'Linnea Haverkamp',
      undefined,
    ]);
  });
});
