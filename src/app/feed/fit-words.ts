import type { DegreeLevel } from '../../engine/degrees';
import type { FitPoint, Gap } from '../../jobs/fit/fit';

/*
 * A job's fit in words, on its detail: each thing that fits, and each thing it asks for that the
 * profile doesn't show, as a sentence of its own.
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
