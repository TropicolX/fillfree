import type { PostingPart } from '../boards/description';

/*
 * What a posting says of moving to the job: whether its employer sponsors a visa, and whether it
 * helps with the move. Read a clause at a time from its words, in English, and nothing where it
 * doesn't say. "You must be authorised to work here" says neither: someone sponsored will be.
 */

export interface Support {
  /** Whether it says its employer sponsors visas, or takes only people who don't need one. */
  visa?: 'yes' | 'no';
  /** It says its employer helps with the move. */
  relocation?: true;
}

const VISA = String.raw`(visas?|(work|employment) (permits?|authori[sz]ations?)|immigration|h-?1b)`;
/** A visa or a work permit sponsored, or help with one: whether it's an offer is up to `NO`. */
const VISA_HELP = [
  String.raw`\bsponsor(s|ed|ing|ship)?\b.{0,60}?\b${VISA}\b`,
  String.raw`\b${VISA}\b.{0,60}?\bsponsor(s|ed|ing|ship)?\b`,
  String.raw`\b${VISA}\b.{0,20}?\b(support(ed)?|assistance|help|costs?|fees?)\b`,
  String.raw`\b(supports?|assistance|help)\b.{0,30}?\b${VISA}\b`,
].map((words) => new RegExp(words, 'i'));
/** Sponsorship alone, which is a visa's where it's refused, or given as one is. */
const SPONSORSHIP = /\bsponsorship\b/i;
const GIVEN = /\b(offer|provide|available|eligible|open to|consider)/i;
/** Sponsorship of something else: a certificate, a licence, someone's career, a project. */
const NO_VISA =
  /\b(certificat|licen[cs]e|mentor|coach|training|career|executive|stakeholder|project)/i;

/** The other Visa, which has cards. */
const CARDS =
  /\b(mastercard|amex|american express|payments?|card (networks?|schemes?|issu|process))/i;

const NO = String.raw`\b(no|not|cannot|unable|without|neither|nor|won['’]?t|can['’]?t|don['’]?t|doesn['’]?t|isn['’]?t|aren['’]?t|never|unavailable)\b`;
/** What turns help into a refusal, said before it or in it. */
const NO_TO_IT = new RegExp(NO, 'i');
/** The same said after it: "is not available", or a "no" that ends the line. */
const NO_AFTER = new RegExp(
  String.raw`^.{0,60}?${NO}(\W*$|(\W+[\w’']+){0,4}?\W+(available|offer|provided?|possible|consider|supported|sponsor|eligible|able|something|cover|includ|an option))`,
  'i',
);
/** A "no" that isn't said of it: "preferred but not required", "if you don't have one". */
const NOT_OF_IT =
  /\bnot (required|necessary|needed|mandatory|a problem|only)\b|\bno (matter|problem)\b|\b(no|not|don['’]?t) (need|have) to\b(?!( \w+){0,2} sponsor)|\bif you[^,]{0,15}?\b(not|don['’]?t|aren['’]?t)\b/gi;

/** Only people who can work there already. */
const ALREADY =
  /\b(already|existing|current(ly)?)\b.{0,40}\b(right to work|(eligible|authori[sz]ed|permitted|entitled) to work|work (permit|authori[sz]ation|visa))\b/i;
/** Only citizens, as work for a government asks: said so, or a line that opens with it. */
const CITIZENS =
  /\b(must (be|hold)|requires?|required|only|limited to)\b.{0,40}\bcitizen(s|ship)?\b|\bcitizen(s|ship)?\b.{0,30}\b(required|requirement|needed|only)\b|^\W*([\w ]{0,25}:\W*)?(currently an? )?(US|United States) (citizen(s|ship)?|persons?)\b/i;
/**
 * Citizenship that isn't asked for: "US citizenship/visa not required". Only what goes with it can
 * come between, as a "not" is as often of something else: "US citizens only: a drug test is not
 * required", "No sponsorship, US citizenship required". That's kept, as it can be what's sponsored:
 * "US citizenship/visa not required, we'll sponsor you".
 */
const ANY_CITIZEN =
  /\bno (?:\w+ ){0,2}citizenship\b(?= (?:is )?(?:required|needed|necessary))|\bcitizen(?:s|ship)?\b((?:[ /]+(?:or|an?|is|are|visa|green|card|permanent|residen(?:t|cy|ce)|status|work|permit)\b)*)(?: ?[:–—-])? *\b(?:not|isn['’]?t|aren['’]?t) (?:an? )?(?:required|requirement|necessary|needed|mandatory)\b/gi;
/** An equal-opportunity notice names citizenship, and asks nothing of it. */
const NOTICE = /\b(regardless|without regard|discriminat|ancestry|marital|veteran)/i;

/** Help with a move: "relocation support", "we can help you relocate", "we'll relocate you". */
const MOVE_HELP =
  /\brelocation\b(?:(?! to |requir).){0,30}?\b(support(ed)?|assistance|packages?|bonus(es)?|budget|stipends?|allowances?|reimbursements?|compensation|help|costs?|expenses|benefits?|available|provided|offered|covered)\b|\b(supports?|assist(ance)?|help|cover|offer|provide|pay|bonus|stipend)\b(?:(?!requir|must|willing).){0,40}?\brelocat(e|ion|ing)\b|\brelocate you\b/i;

/** A line's clauses: its sentences, and what comes before and after a "but". */
const clausesOf = (line: string): string[] =>
  line
    // The dots of "U.S." end no sentence.
    .replace(/\bU\.\s?([SK])\b\.?/g, 'U$1')
    .split(/(?<=[.!?;])\s+|\s[•|]\s|,?\s\bbut\b/i);

/** Whether a clause has this help, and if so, whether it offers it or refuses it. */
function helpIn(clause: string, help: RegExp): 'yes' | 'no' | undefined {
  const found = help.exec(clause);
  if (found === null) return undefined;
  const end = found.index + found[0].length;
  return NO_TO_IT.test(clause.slice(0, end)) || NO_AFTER.test(clause.slice(end)) ? 'no' : 'yes';
}

function visaIn(clause: string): Support['visa'] {
  const said = CARDS.test(clause) ? [] : VISA_HELP.map((help) => helpIn(clause, help));
  if (said.includes('no')) return 'no';
  if (said.includes('yes')) return 'yes';
  const alone = NO_VISA.test(clause) ? undefined : helpIn(clause, SPONSORSHIP);
  if (alone === 'no' || (alone === 'yes' && GIVEN.test(clause))) return alone;
  return ALREADY.test(clause) || CITIZENS.test(clause) ? 'no' : undefined;
}

/** What a posting says of a visa and of moving, from its title and its words. */
export function supportIn(title: string, parts: readonly PostingPart[]): Support {
  const clauses = [title, ...parts.flatMap(({ lines }) => lines)]
    .flatMap(clausesOf)
    .filter((clause) => !NOTICE.test(clause))
    .map((clause) => clause.replace(ANY_CITIZEN, '$1').replace(NOT_OF_IT, ''));
  const visas = new Set(clauses.map(visaIn));
  // "We sponsor visas. We can't for every role": it does.
  const visa = visas.has('yes') ? 'yes' : visas.has('no') ? 'no' : undefined;
  const relocation = clauses.some((clause) => helpIn(clause, MOVE_HELP) === 'yes');
  return { ...(visa !== undefined && { visa }), ...(relocation && { relocation }) };
}
