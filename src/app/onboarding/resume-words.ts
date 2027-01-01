import { ERRORS } from '../../errors/errors';
import type { ResumeSummary } from '../../resume/summary';

/** The largest file read: resumes are rarely over 1 MB, and past this, a file is something else. */
export const LARGEST_RESUME = 20_000_000;

/** What a read found, leaving out what it found none of: "4 roles", "2 degrees", "23 skills". */
export function countsOf({ roles, degrees, skills }: ResumeSummary['counts']): string[] {
  const found: [number, string][] = [
    [roles, 'role'],
    [degrees, 'degree'],
    [skills, 'skill'],
  ];
  return found
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${String(count)} ${word}${count === 1 ? '' : 's'}`);
}

/** What a file that couldn't be read is said with: what it is, then what would work. */
export interface Unread {
  title: string;
  lead: string;
  code?: string | undefined;
}

/** A file that isn't one fillfree reads, or is too big to be a resume: theirs to change, so no code. */
export const WRONG_KIND: Unread = {
  title: 'not a PDF or Word file.',
  lead: 'Save your resume as a PDF or a Word file (.docx), then drop that one.',
};
export const TOO_BIG: Unread = {
  title: 'that one’s too big.',
  lead: 'It’s over 20 MB, and a resume is rarely over 1. Save it as a PDF again, and drop that one.',
};

const BY_CODE: Readonly<Record<string, Omit<Unread, 'code'>>> = {
  [ERRORS.pdfNoText.code]: {
    title: 'no words in that one.',
    lead: 'That PDF may be a scan, which is a picture of a page. One saved from a document works.',
  },
  [ERRORS.pdfLocked.code]: {
    title: 'that one’s locked.',
    lead: 'That PDF asks for a password. Save a copy without one, and drop that.',
  },
  [ERRORS.pdfUnopened.code]: {
    title: 'that one won’t open.',
    lead: 'That PDF looks damaged. Save it again from where it was made, and drop the new one.',
  },
  [ERRORS.wordUnopened.code]: {
    title: 'that one won’t open.',
    lead: 'That Word file has no document in it that opens. Save it again in Word, or as a PDF.',
  },
  [ERRORS.wordDamaged.code]: {
    title: 'that one won’t open.',
    lead: 'That Word file looks damaged. Save it again in Word, or as a PDF.',
  },
  [ERRORS.resumeMadeNoSense.code]: {
    title: 'that one made no sense.',
    lead: 'It opened, but fillfree couldn’t tell what’s what in it. Another copy may work, or type the basics.',
  },
};

/** What's said of a file that couldn't be read, by its failure's code. */
export const unreadBy = (code: string): Unread => ({
  ...(BY_CODE[code] ?? {
    title: 'couldn’t read that one.',
    lead: 'Something went wrong as it was read or kept. Try it again, or type the basics.',
  }),
  code,
});
