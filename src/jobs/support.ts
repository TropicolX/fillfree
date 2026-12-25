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
  String.raw`\bsponsor(s|ed|ing|ship)?\b.{0,60}\b${VISA}\b`,
  String.raw`\b${VISA}\b.{0,60}\bsponsor(s|ed|ing|ship)?\b`,
  String.raw`\b${VISA}\b.{0,20}\b(support(ed)?|assistance|help|costs?|fees?)\b`,
  String.raw`\b(supports?|assistance|help)\b.{0,30}\b${VISA}\b`,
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

/** What turns help into a refusal, before it or after. */
const NO =
  /\b(no|not|cannot|unable|without|neither|nor|won['’]?t|can['’]?t|don['’]?t|doesn['’]?t|isn['’]?t|aren['’]?t|never|unavailable)\b/i;
/** A "no" that isn't said of it: "preferred but not required", "if you don't have one". */
const NOT_OF_IT =
  /\bnot (required|necessary|needed|mandatory|a problem|only)\b|\bif you (don['’]?t|do not)\b/gi;

/** Only people who can work there already. */
const ALREADY =
  /\b(already|existing|current(ly)?)\b.{0,40}\b(right to work|(eligible|authori[sz]ed|permitted|entitled) to work|work (permit|authori[sz]ation|visa))\b/i;
/** Only citizens, as work for a government asks: said so, or a line that opens with it. */
const CITIZENS =
  /\b(must (be|hold)|requires?|required|only|limited to)\b.{0,40}\bcitizen(s|ship)?\b|\bcitizen(s|ship)?\b.{0,30}\b(required|requirement|needed|only)\b|^\W*([\w ]{0,25}:\W*)?(currently an? )?(US|United States) (citizen(s|ship)?|persons?)\b/i;
/** An equal-opportunity notice names citizenship, and asks nothing of it. */
const NOTICE = /\b(regardless|without regard|discriminat|ancestry|marital|veteran)/i;

/** Help with a move: "relocation support", "we can help you relocate", "we'll relocate you". */
const MOVE_HELP =
  /\brelocation\b(?:(?! to ).){0,30}\b(support(ed)?|assistance|packages?|bonus(es)?|budget|stipends?|allowances?|reimbursements?|compensation|help|costs?|expenses|benefits?|available|provided|offered|covered)\b|\b(supports?|assist(ance)?|help|cover|offer|provide|pay|bonus|stipend)\b.{0,40}\brelocat(e|ion|ing)\b|\brelocate you\b/i;

/** A line's clauses: its sentences, and what comes before and after a "but". */
const clausesOf = (line: string): string[] =>
  line
    // The dots of "U.S." end no sentence.
    .replace(/\bU\.\s?([SK])\b\.?/g, 'U$1')
    .split(/(?<=[.!?;])\s+|\s[•|]\s|,?\s\bbut\b/i);

const visaIn = (clause: string, no: boolean): Support['visa'] => {
  if (!CARDS.test(clause) && VISA_HELP.some((help) => help.test(clause))) return no ? 'no' : 'yes';
  if (SPONSORSHIP.test(clause) && !NO_VISA.test(clause)) {
    if (no) return 'no';
    if (GIVEN.test(clause)) return 'yes';
  }
  return ALREADY.test(clause) || CITIZENS.test(clause) ? 'no' : undefined;
};

/** What a posting says of a visa and of moving, from its title and its words. */
export function supportIn(title: string, parts: readonly PostingPart[]): Support {
  const visas = new Set<Support['visa']>();
  let relocation = false;
  for (const clause of [title, ...parts.flatMap(({ lines }) => lines)].flatMap(clausesOf)) {
    if (NOTICE.test(clause)) continue;
    const no = NO.test(clause.replace(NOT_OF_IT, ''));
    visas.add(visaIn(clause, no));
    if (MOVE_HELP.test(clause) && !no) relocation = true;
  }
  // "We sponsor visas. We can't for every role": it does.
  const visa = visas.has('yes') ? 'yes' : visas.has('no') ? 'no' : undefined;
  return { ...(visa !== undefined && { visa }), ...(relocation && { relocation }) };
}
