import { describe, expect, it } from 'vitest';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import { A4, LETTER, pagesOf, type Page } from '../../documents/pages';
import { plain } from '../../documents/plain';
import { LINNEA } from '../../documents/resume.fixture';
import { Profile } from '../../profiles/profile';
import { fileNameOf, lackingIn, lackingWords, nameOf, summaryOf } from './resume-words';

const named = (fullName: string | undefined) =>
  Profile.parse({ ...LINNEA, contact: { ...LINNEA.contact, fullName } });

describe('the words around a resume', () => {
  it('names the template, the paper, and how many pages', () => {
    const on = (paper: Page['paper'], count: number): Page[] =>
      Array.from({ length: count }, () => ({ paper, placed: [] }));
    expect([
      summaryOf('Plain', on(A4, 1)),
      summaryOf('Banner', on(A4, 2)),
      summaryOf('Plain', on(LETTER, 3)),
    ]).toEqual([
      'Plain\u00a0· A4\u00a0· 1 page',
      'Banner\u00a0· A4\u00a0· 2 pages',
      'Plain\u00a0· Letter\u00a0· 3 pages',
    ]);
  });

  it('saves the PDF and the Word file under the person’s name, or as a resume without one', () => {
    expect([
      fileNameOf(named('Linnea Haverkamp'), 'pdf'),
      fileNameOf(named('  Linnea \t Haverkamp '), 'pdf'),
      fileNameOf(named('   '), 'pdf'),
      fileNameOf(named(undefined), 'pdf'),
      fileNameOf(named('Linnea Haverkamp'), 'docx'),
      fileNameOf(named(undefined), 'docx'),
    ]).toEqual([
      'Linnea Haverkamp resume.pdf',
      'Linnea Haverkamp resume.pdf',
      'Resume.pdf',
      'Resume.pdf',
      'Linnea Haverkamp resume.docx',
      'Resume.docx',
    ]);
    expect([nameOf(named(' Linnea Haverkamp ')), nameOf(named(''))]).toEqual([
      'Linnea Haverkamp',
      undefined,
    ]);
  });

  it('finds each character the pages lack once, in the order it’s set', () => {
    const pagesFor = (profile: Profile) => {
      const { layout, flows } = plain(profile, INTER_FOR_TESTS);
      return pagesOf(layout, flows).pages;
    };
    expect(lackingIn(pagesFor(LINNEA))).toEqual([]);
    const lacking = Profile.parse({
      ...LINNEA,
      headline: 'Pilot 林, and 林 again 😀',
      summary: 'Ten years at sea 😀 一',
    });
    expect(lackingIn(pagesFor(lacking))).toEqual(['林', '😀', '一']);
  });

  it('names what the typeface lacks, eight at most, then how many more', () => {
    const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    expect(lackingWords(['😀'])).toEqual({
      title: 'A character prints as a black bar',
      text: 'This resume’s font doesn’t have 😀. Change it in your profile.',
    });
    expect(lackingWords(numerals.slice(0, 8))).toEqual({
      title: 'Some characters print as black bars',
      text: 'This resume’s font doesn’t have 一 二 三 四 五 六 七 八. Change them in your profile.',
    });
    expect(lackingWords(numerals).text).toBe(
      'This resume’s font doesn’t have 一 二 三 四 五 六 七 八 and 2 more. Change them in your profile.',
    );
    expect(lackingWords(['😀', '★'], 'letter').text).toBe(
      'This letter’s font doesn’t have 😀 ★. Change them in your letter or your profile.',
    );
  });
});
