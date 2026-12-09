import { countryName, REGIONS, type Standing } from '../../bank/standing';

/** A country on "where can you already work?", and its answer once the person gives one. */
export interface WorkRow {
  country: string;
  choice: 'yes' | 'later' | null;
}

/**
 * The rows "where can you already work?" starts with (SPEC 4.1, step 5): the countries the person
 * already said they can work in, as they answered, or else the country on their resume with
 * nothing chosen, since a resume never says whether someone needs sponsorship.
 */
export function startRows(saved: readonly Standing[], fromResume: readonly string[]): WorkRow[] {
  const earlier = saved.flatMap((each) =>
    each.topic === 'work' && each.choice !== 'sponsor'
      ? [{ country: each.country, choice: each.choice }]
      : [],
  );
  return earlier.length > 0 ? earlier : fromResume.map((country) => ({ country, choice: null }));
}

/**
 * What "and everywhere else?" covers, under its question: every country but those listed, or, with
 * none listed, every one. A region comes first, set apart by a comma, since its name has an "and"
 * of its own: "every country but the EU and EEA, and the United Kingdom."
 */
export function elsewhereNote(listed: readonly string[]): string {
  if (listed.length === 0) return 'That’s every country, since you didn’t list one.';
  const names = (codes: readonly string[]) =>
    new Intl.ListFormat('en', { type: 'conjunction' }).format(codes.map(countryName));
  const regions = listed.filter((code) => REGIONS[code] !== undefined);
  const countries = listed.filter((code) => REGIONS[code] === undefined);
  const parts = [regions, countries].filter((codes) => codes.length > 0).map(names);
  return `Every country but ${parts.join(', and ')}.`;
}
