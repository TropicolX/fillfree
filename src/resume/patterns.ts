/** Patterns the resume parsers share. */

export const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;

/**
 * A bullet's mark at the start of a line, and the space after it: the dots, squares, diamonds,
 * arrows and ticks templates use, a dash or an asterisk, and Word's Symbol and Wingdings bullets,
 * which some PDFs keep as private-use characters (U+F0B7, U+F0A7, U+F076, U+F0D8, U+F0FC).
 */
export const BULLET = /^[•●○◦▪■□◆◇►▸▶➢➤➔→✓✔‣⁃∙·*–\-\uF0A7\uF0B7\uF076\uF0D8\uF0FC]\s*/;
/**
 * A web address: with a scheme or "www.", or a bare domain on a common ending, written in lowercase,
 * so "Node.js", "M.Sc" and "ASP.NET" are never taken for one.
 */
export const LINK = new RegExp(
  String.raw`(?:\b(?:https?:\/\/|www\.)[^\s·|,]+)|\b(?:[\w-]+\.)+(?:com|org|net|io|dev|me|co|ai|app|design|page|site|tech|info|xyz|uk|ca|de|fr|nl|eu|au|in|ng)\b(?:\/[^\s·|,]*)?`,
);

/**
 * A company's legal suffix, which can follow its name after a comma: "Kumo, Inc.". Not those that
 * are also a state's or a province's code, as "CO" and "AB" are ("Denver, CO").
 */
export const COMPANY_SUFFIX =
  /^(inc|incorporated|ltd|limited|llc|llp|plc|gmbh|corp|corporation|pty|s\.l|b\.v|oy)\.?$/i;

/** Words a job title ends with, to tell "Designer, Parcel" from "Parcel, Designer". */
export const ROLE_ENDINGS =
  /\b(engineer|developer|designer|manager|analyst|lead|director|consultant|specialist|coordinator|officer|assistant|associate|intern|head|president|founder|scientist|researcher|architect|administrator|accountant|writer|editor|teacher|nurse|driver|dispatcher|technician|representative|agent|executive|supervisor|operator|advisor|advocate|evangelist|strategist|producer|marketer|recruiter|planner|programmer|tester|trainee|clerk|cashier|chef|volunteer|tutor|lecturer|professor)s?$/i;

/**
 * Words a headline names a job with: a job word anywhere in it ("Senior Product Designer", "DATA
 * ANALYST"), a short title or a profession ("CEO", "Lawyer"), a field ("Software Engineering"), or
 * a student's or a graduate's.
 */
export const JOB_WORD = new RegExp(
  `${ROLE_ENDINGS.source.replace(/\$$/, '')}\\b|\\b(${[
    ...['ceo', 'cto', 'cfo', 'coo', 'cmo', 'cpo', 'vp', 'owner', 'partner', 'freelancer'],
    ...['lawyer', 'attorney', 'photographer', 'doctor', 'physician', 'pharmacist', 'dentist'],
    ...['artist', 'illustrator', 'journalist', 'economist', 'pilot', 'entrepreneur', 'dev'],
    ...['engineering', 'design', 'development', 'management', 'marketing', 'science'],
    ...['student', 'graduate'],
  ].join('|')})s?\\b`,
  ROLE_ENDINGS.flags,
);

/** Words in the name of a school, to tell a degree from its school, and a school from a place. */
export const SCHOOL =
  /\b(university|college|institute|school|academy|polytechnic|conservatory|universit[éeyà]|universidad|universität|hochschule)\b/i;

/**
 * Country names in English, from the browser's own list, and the short forms resumes use: so
 * "Lagos, Nigeria" gives a country and "Portland, OR" a region.
 */
export const COUNTRIES: ReadonlySet<string> = (() => {
  const names = new Set([
    'uk',
    'u.k.',
    'us',
    'u.s.',
    'usa',
    'u.s.a.',
    'uae',
    'england',
    'scotland',
  ]);
  const display = new Intl.DisplayNames(['en'], { type: 'region' });
  for (let first = 65; first <= 90; first++) {
    for (let second = 65; second <= 90; second++) {
      const code = String.fromCharCode(first, second);
      const name = display.of(code);
      if (name !== undefined && name !== code) names.add(name.toLowerCase());
    }
  }
  return names;
})();
