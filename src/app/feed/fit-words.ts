import type { DegreeLevel } from '../../engine/degrees';
import type { FitPoint, Gap, JobFit } from '../../jobs/fit/fit';

/*
 * A job's fit in words, on its detail: each thing that fits, and each thing it asks for that the
 * profile doesn't show, as a sentence of its own, and on its head what holds it back most.
 */

/** "8 years", "1 year". */
const yearsOf = (count: number) => (count === 1 ? '1 year' : `${String(count)} years`);

/** "A master's degree", "An associate degree", "A doctorate". */
const DEGREES: Record<DegreeLevel, string> = {
  associate: 'An associate degree',
  bachelor: 'A bachelor’s degree',
  master: 'A master’s degree',
  doctorate: 'A doctorate',
};

/** "Route planning, AIS and port logistics", its first letter a capital, as a sentence starts. */
function listed(terms: readonly string[]): string {
  const words =
    terms.length < 2
      ? terms.join('')
      : `${terms.slice(0, -1).join(', ')} and ${terms.at(-1) ?? ''}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What fits, as a sentence: "8 years in your roles; it asks for 5." */
export function fitWords(point: FitPoint): string {
  switch (point.kind) {
    case 'title':
      if (point.from === 'role') return `Your roles include ${point.title}, its title.`;
      return point.from === 'headline'
        ? 'Your headline has its title.'
        : 'What you want next has its title.';
    case 'terms':
      return `${listed(point.terms)}, which it asks for.`;
    case 'years':
      return `${yearsOf(point.have)} in your roles; it asks for ${String(point.asked)}.`;
    case 'degree':
      return `${DEGREES[point.asked]}, which it asks for.`;
    case 'language':
      return `${listed([point.language])}, which it asks for.`;
  }
}

/**
 * The one thing to say of why a job fits, on its card in the list (DESIGN 7, "The best job set as
 * the best job"): the words it asks for that they have, else the strongest thing that fits.
 */
export const whyFits = (fits: readonly FitPoint[]): FitPoint | undefined =>
  fits.find(({ kind }) => kind === 'terms') ?? fits[0];

/** What it asks for that the profile doesn't show, as a sentence: "A master's degree." */
export function gapWords(gap: Gap): string {
  switch (gap.kind) {
    case 'years':
      return gap.have === undefined
        ? `${yearsOf(gap.asked)}; your profile doesn’t say how many you have.`
        : `${yearsOf(gap.asked)}; your roles add up to ${String(gap.have)}.`;
    case 'degree':
      return `${DEGREES[gap.asked]}.`;
    case 'language':
      return `${listed([gap.language])}.`;
  }
}

/** What it asks for that holds its fit back: "5 years, and your roles add up to 3." */
function askedWords(gap: Gap): string {
  switch (gap.kind) {
    case 'years':
      return gap.have === undefined
        ? `${yearsOf(gap.asked)}, and your profile doesn’t say how many you have.`
        : `${yearsOf(gap.asked)}, and your roles add up to ${String(gap.have)}.`;
    case 'degree':
      return `${DEGREES[gap.asked].charAt(0).toLowerCase()}${DEGREES[gap.asked].slice(1)}.`;
    case 'language':
      return `${listed([gap.language])}.`;
  }
}

/**
 * What holds its fit back most, on the job's head (DESIGN 7, "A thing's head"), led in by `lead`:
 * "What holds its fit back most: its title isn't in your roles." With nothing holding it back, that
 * everything it asks for is there, with no lead.
 */
export function heldWords({ held }: Pick<JobFit, 'held'>): { lead?: string; why: string } {
  if (held === undefined) return { why: 'Everything it asks for is in your profile.' };
  const lead = 'What holds its fit back most:';
  switch (held.kind) {
    case 'title':
      return {
        lead,
        why: held.part
          ? 'only part of its title is in your roles.'
          : 'its title isn’t in your roles.',
      };
    case 'terms':
      return { lead, why: 'it uses words your profile doesn’t.' };
    case 'asks':
      return { lead, why: `it asks for ${askedWords(held.gap)}` };
    case 'little':
      return { lead, why: 'its posting says little of what it asks for.' };
  }
}
