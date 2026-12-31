import { countryName } from '../../bank/standing';
import type { Workplace } from '../facts';
import { LEVELS, type JobSearch, type Level, type Moving, type Posted } from '../search';
import { currencyFor, PAY, payAsked, type PayAsked } from './pay';
import { JOINS } from './named';
import { placesIn } from './places';
import type { Towns } from './towns';

/*
 * A sentence typed in "Role or company", read as the search it asks for (SPEC 4.3b): "new grad jobs
 * in the UK or Germany that help with moving". Read by rules, on the device: each part a filter holds
 * is taken out of the sentence by the phrases people say it in, and what's left, but for the words a
 * sentence has for itself, stays as words of a title or a company. It knows the common ways to say
 * each part and not all of them, as what it reads is shown before anything is searched for.
 */

/** What the listed jobs have that a sentence can name. */
export interface Among {
  towns: Towns;
  /** The currencies the jobs in a place are paid in, or in all of them, the commonest first. */
  currenciesIn: (where?: string) => readonly string[];
  /** The boards they were found on, by name. */
  sources: readonly string[];
}

/** What a sentence asks for: only the parts it names, and the words left as `role`. */
export interface Asked {
  search: JobSearch;
  /** Whether it asks for the newest first. */
  isNewest: boolean;
  /**
   * Whether it names something only a filter holds. "Cook jobs" and "senior cook" don't: a title's own
   * words, a level among them, are found as they're typed.
   */
  isNamed: boolean;
}

/** A phrase wherever it's whole words of the sentence, or a possessive: "today's jobs". */
const phrase = (words: string) =>
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${words})(?:’s)?(?![\p{L}\p{N}])`, 'giu');

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Where a phrase ends what's said of the job, so what's after it is no part of a title. */
const ENDS = String.raw`(?=\s*(?:$|[\n,;.!?)])| (?:in|at|for|near|from|n?or|and|with|that)(?!\p{L}))`;

/** What a phrase after it isn't asked for: "no internships", "not looking for internships". */
const NOT_ASKED = String.raw`(?:no|not|non|without|never|cannot|nothing|avoid(?:ing)?|except(?:ing)?|excluding|other than|apart from|(?:do|does|ca|wo|is|are)n’?t)(?:[ -]+(?:an?|any|the|need|needing|want|offer|require|requiring|looking|interested|open|show|me|work|working|based|willing|able|happy|ready|too|very|overly|for|to|be|in|at|more|other|paid|unpaid|small))*[ -]*`;
const PAID = phrase(PAY);

/** What starts a sentence, or stands in it, and asks for nothing. */
const ASKING = phrase(
  [
    'i(?:’d| would) (?:like|love)',
    '(?:show|give|find|get|tell|bring) (?:me|us)|(?:look|search|hunting) for',
    'help (?:me|us)(?! (?:with |to )?(?:my |the )?mov(?:e|ing))',
    'right now|at the moment|currently|(?:wh(?:at|ere|o(?!(?: can| will| would)? sponsor))|how)(?:’re)?',
    'open to relocat(?:ion|ing)(?! (?:support|packages?|assistance|help|aid|allowance|costs?)(?!\\p{L}))',
    '(?:i|i’ll|i’d)(?: can| will| could| would)? relocate(?! (?:me|us|you)(?!\\p{L}))',
    '(?:not |don’?t )?(?:willing|able|happy|ready|want|wanting|hoping|planning|looking) to (?:move|relocate)(?! (?:me|us|you)(?!\\p{L}))',
    'i(?:’m| am) (?:moving|relocating)|open to|full[- ]time|permanent',
    `(?:any|a) (?:big |major )?(?:city|town)${ENDS}|(?:big|major) cities|anything|not (?:just|only)`,
    String.raw`right to work|if it(?: pays well)?|(?:well|high(?:ly|est)?|best)[- ]pa(?:id|ying)|pays? well|paid(?= (?:(?:summer|winter|spring|industrial|student) )?(?:internships?|interns?|placements?|apprenticeships?|co-?ops?)(?!\p{L}))`,
    // "With an Irish passport".
    String.raw`\p{L}+(?:ish|an|ese|ch) (?:passport(?: holder)?|citizen(?:ship)?)`,
  ].join('|'),
);

/**
 * Who they are, and where: "a final year student in Leeds", "I studied at Leeds". Put as "I'm a", as
 * the places after that aren't where they look.
 */
const WHO = phrase(
  [
    '(?<!working )(?:(?:first|second|third|final|last)[- ]year )?student(?: (at)|(?= (?:in|from|looking|searching|seeking|and|with)(?!\\p{L})))',
    '(?:graduated|graduating|studied|studying|(?:self[- ])?employed)(?: (at)|(?= (?:in|from)(?!\\p{L})))',
  ].join('|'),
);

/** When they can start, which isn't how long ago a job was posted. */
const STARTS = phrase(
  '(?:start(?:ing)?|join(?:ing)?|available|leave) (?:within (?:(?:an?|one|\\d+|two|three|few) )*(?:days?|weeks?|months?)|today|immediately|asap|this (?:week|month))',
);

/** "Anywhere but the US", "anything but internships". */
const BUT = phrase('(?<=any(?:where|thing) )but');
/** "Nothing remote", which rules a place out as “not” does, but not a company called Nothing. */
const NOTHING = phrase(
  '(?<!(?:at|for|with|by) )nothing(?= (?:in|near|from|based in|remote)(?!\\p{L}))',
);
/** "Jobs in it", in small letters. */
const IN_IT = phrase('(?<=in )it');
/**
 * How far off a place a job can be, as no job says how far it is: "within 10 miles of Leeds", but not
 * "£25 an hour from home".
 */
const NEAR = phrase(
  '(?<!\\dk? )(?:within )?(?:(?:about|up to|less than|under) )?(?:\\d+|an?|half an) ?(?:miles?|mi|kms?|kilomet(?:re|er)s?|minutes?|mins?|hours?)(?:’s?)?(?: (?:drive|walk|commute|radius|train))? (?:of|from)',
);

/** Each way of working, and "remote" by its other names put as that. */
const HOME =
  '(?:fully|full|100%|completely)[- ]remote|remote(?:ly|[- ]first|[- ]only|[- ]friendly)(?: work(?:ing)?)?|from home|home[- ]?based|(?<!(?:the|care|nursing|residential|rest|funeral) )home[- ]?office|wfh';
const REMOTE = phrase(HOME);
/** Jobs that aren't done from home: a drone's pilot is at the site. */
const REMOTE_JOB = phrase('remote (sensing|pilot)s?');
const WORLD = phrase('(?:anywhere )?(?:in|around|across|all over) the world');
/** A cloud and a car can be one too. */
const HYBRID = phrase(
  'hybrid(?! (?:clouds?|infrastructure|(?:electric )?(?:vehicles?|cars?))(?!\\p{L}))(?: work(?:ing)?)?',
);
const ONSITE = phrase(
  '(?:fully |100% )?on[- ]?site|in[- ](?:the )?office|office[- ]based|in[- ]person',
);

const RUNG = '(?:[- ]level)?';
/** Whoever runs a scheme isn't on it: "internship coordinator". */
const RUNS_IT = String.raw`(?! (?:(?:scheme|program(?:me)?)s? )?(?:coordinator|manager|advis[eo]r|officer|assessor|recruiter|tutor|trainer)s?(?!\p{L}))`;
/** Nor is whoever hires for one: "graduate recruiter", "early careers manager". */
const HIRER = '(?:manager|partner|coordinator|specialist|advis[eo]r)s?(?!\\p{L})';
const HIRES = String.raw`(?! (?:(?:scheme|program(?:me)?)s? )?(?:(?:recruiter|sourcer)s?(?!\p{L})|talent acquisition|(?:talent|recruit(?:ing|ment)) ${HIRER}))`;
/** What a ladder's jobs are called, for its rungs that are something else before other words. */
const ON_A_LADDER = String.raw`(?=(?: \S+){0,3} (?:engineer|developer|programmer|scientist|architect|designer|analyst|consultant|researcher)s?(?!\p{L}))`;
/** Those "staff" is a rank before, as the level filter has it: a staff analyst is no lead. */
const HAS_STAFF = String.raw`(?=(?: \S+){0,2} (?:engineer|developer|scientist|designer|architect|researcher)s?(?!\p{L}))`;
/** A rank as a title has it, and what joins two: "mid/senior", "entry to mid level". */
const RANK = String.raw`(?:(?<!(?:data|order)[ -])entry|juniors?|jr\.?|mid|seniors?|snr\.?|sr\.?|staff|(?<!(?:vice|assistant|deputy) )principal|distinguished|leads?|directors?|vps?)${RUNG}(?!\p{L})`;
const JOINED = String.raw`(?: ?(?:,|,? ?(?:n?or|and|&|/)) ?| to )`;
const RANKS = phrase(String.raw`${RANK}(?:${JOINED}${RANK})+`);
/** Those that are something else before most words: "mid shift", "school principal", "staff nurse". */
const BARE_RANK = /(?<!\p{L})(?:entry|mid|staff|principal|distinguished)(?![- ]level|\p{L})/giu;
const AFTER_MID = /^[ -](?:market|shift|atlantic|weight)(?!\p{L})/iu;
const AFTER_STAFF = new RegExp(`^${HAS_STAFF}`, 'iu');
/**
 * A sentence whose ranks beside another are said as the levels they are there: "mid/senior" as
 * "mid-level/senior", and "senior or principal product manager" as "senior or principal-level".
 */
const rankedBeside = (sentence: string): string =>
  sentence.replace(RANKS, (ranks: string, at: number) => {
    const after = sentence.slice(at + ranks.length);
    return ranks.replace(BARE_RANK, (rank, from: number) => {
      const isLast = from + rank.length === ranks.length;
      const isElse =
        (/^mid$/i.test(rank) && isLast && AFTER_MID.test(after)) ||
        (/^staff$/i.test(rank) && !AFTER_STAFF.test(after));
      return isElse ? rank : `${rank}-level`;
    });
  });
/**
 * Each level by its names. Those of a title ("Senior Designer") are found as they're typed, so
 * alone they ask for nothing more: `isTitle`.
 */
const LEVEL_PHRASES: readonly { levels: readonly Level[]; words: RegExp; isTitle?: true }[] = [
  {
    levels: ['graduate'],
    // "Scheme" after it is a word of a sentence, left out with the others.
    words: phrase(
      String.raw`(?:(?:new|recent|fresh|university|college)[- ])?grad(?:uate)?s?${HIRES}(?! (?:scheme|program(?:me)?)s? (?:coordinator|manager|officer)s?(?!\p{L}))(?: program(?:me)?s?)?|early[- ]careers?${HIRES}(?! (?:program(?:me)? )?${HIRER})|campus (?:hires?|hiring)|freshers?`,
    ),
  },
  { levels: ['graduate', 'junior'], words: phrase('entry[- ]levels?') },
  {
    levels: ['intern'],
    // "Placement coordinator" is someone's job, and the Co-op a grocer.
    words: phrase(
      [
        `(?:(?:summer|winter|spring) )?(?:internships?|interns)${RUNS_IT}`,
        `(?:(?:summer|industrial|student) placements?|placements)${RUNS_IT}|placement(?: (?:years?|students?|schemes?|program(?:me)?s?)${RUNS_IT}|${ENDS})`,
        `working students?|(?<!at (?:the )?)co-?ops?${RUNS_IT}`,
      ].join('|'),
    ),
  },
  { levels: ['junior'], words: phrase(`(?:apprentice|trainee)ships?${RUNS_IT}`) },
  { levels: ['intern'], words: phrase('intern'), isTitle: true },
  // "Mid" is a rung before few titles, and part of "mid market", "mid Atlantic" and "mid shift".
  {
    levels: ['mid'],
    words: phrase(
      `mid(?:dle)?(?:[- ](?:level|career)|[- ]?weight|(?=[- ](?:to[- ])?senior))|mid(?! market)(?:${ON_A_LADDER}|${ENDS})`,
    ),
  },
  {
    levels: ['junior'],
    words: phrase(String.raw`juniors?${RUNG}(?! (?:high|school|college)(?!\p{L}))|jr\.?`),
    isTitle: true,
  },
  {
    levels: ['senior'],
    words: phrase(
      String.raw`(?:seniors?|snr|sr)(?!${RUNG}\.? (?:(?:living|citizens?|cent(?:er|re)s?|housing|vice|vps?|directors?)(?!\p{L})|principal(?!${ON_A_LADDER})|distinguished(?!\p{L})|(?:(?!(?:n?or|and|to|in|at|for|with)(?!\p{L}))[\p{L}-]+ ){1,2}directors?(?!\p{L})|(?:(?:team|tech(?:nical)?) )?leads?(?![ -]gen|\p{L})))(?:${RUNG}|\.?)`,
    ),
    isTitle: true,
  },
  {
    levels: ['lead'],
    // A school's principal and a staff nurse aren't on one of these ladders.
    words: phrase(
      String.raw`(?:(?:senior${RUNG}|snr\.?|sr\.?) )?(?:(?:team|tech(?:nical)?) )?(?:lead${RUNG}(?![ -]gen)|leads(?![ -](?:gen|coordinator|manager|specialist|executive)))|(?:principal|staff|distinguished)[- ]level|principal${ON_A_LADDER}|staff${HAS_STAFF}`,
    ),
    isTitle: true,
  },
  {
    levels: ['director'],
    // The whole of the rank, so that "senior" before it is no level of its own.
    words: phrase(
      String.raw`heads? of|(?:(?:senior(?:[- ]level)?|snr\.?|sr\.?) )?directors?${RUNG}|(?:(?:senior(?:[- ]level)?|snr\.?|sr\.?|executive|assistant) )?(?:vps?|vice[- ]presidents?)`,
    ),
    isTitle: true,
  },
];

/** Whatever level or way of working a sentence can rule out, and those that are one in some places. */
const RULED_OUT = [...LEVEL_PHRASES.map(({ words }) => words), HYBRID, ONSITE]
  .map(({ source }) => source)
  .join('|');
/** What else it rules out in the same breath: "no junior or senior roles". */
const THIS = String.raw`(?:${RULED_OUT}|principal|staff|trainees?|apprentices?)${RUNG}(?: (?:jobs?|roles?|positions?|schemes?|program(?:me)?s?))?`;
const NOT = new RegExp(
  String.raw`(?<!\p{L})${NOT_ASKED}(?:${THIS}(?: n?or (?:an? |any )?|/))*$`,
  'iu',
);
/**
 * "No senior, lead or director roles": a comma before an "or" is one too, and so is an "and" at the
 * end of them, but not in "no internships, junior or mid level cook".
 */
const NONE_OF_THESE = new RegExp(
  String.raw`(?<!\p{L})${NOT_ASKED}${THIS}(?:, ${THIS})*,? (?:n?or|and|&|/) (?=${THIS}${ENDS})`,
  'giu',
);

/** A sentence whose phrases are taken out one by one, a line break left where each was. */
class Sentence {
  left: string;
  constructor(typed: string) {
    this.left = typed
      .replace(/['‘]/g, '’')
      .replace(/["“”\s]+/g, ' ')
      .trim();
    this.left = rankedBeside(this.left);
  }

  /** Takes the first of a phrase out, unless it's one they say they don't ask for. */
  take(words: RegExp, is: (found: RegExpExecArray) => boolean = () => true): boolean {
    for (const found of this.left.matchAll(words)) {
      const before = this.left.slice(0, found.index);
      if (NOT.test(before) || !is(found)) continue;
      this.left = `${before}\n${this.left.slice(found.index + found[0].length)}`;
      return true;
    }
    return false;
  }

  /** Takes every one of a phrase out, and says whether there was any. */
  takeAll(words: RegExp): boolean {
    let some = false;
    while (this.take(words)) some = true;
    return some;
  }
}

/** What's said of help with a move: "sponsorship available", "relocation is provided". */
const IS_THERE =
  '(?: (?:is |are )?(?:available|offered|provided|included|needed|required|necessary))';
/** Whose job is another's visa or move. */
const OFFICER = String.raw`(?:officer|manager|coordinator|consultant|advis[eo]r|specialist|clerk|administrator|process(?:ing|or))s?(?!\p{L})`;
/**
 * What's after one of these words where it's what they ask for, and no part of a title: "visa
 * officer", "sponsorship and events manager" and "permit to work coordinator" are jobs.
 */
const IS_ASKED = String.raw`(?! (?:to work|and \p{L}+) ${OFFICER})(?:${ENDS}|(?=(?:${IS_THERE}| (?:of|to|an?|my|your|the|is|are|me|please|work permits?|jobs?|roles?|positions?|companies|company|employers?))(?!\p{L})))`;
/** Visa's a company too: "jobs at Visa". */
const VISA = '(?:(?<!(?:at|for) )visas?|permits?)';
/** One named by its kind, which no title is. */
const KIND = String.raw`(?:(?:skilled[- ]worker|tier[- ]?2) visas?|(?:h-?1-?b|(?:eu )?blue cards?|green cards?)(?: visas?)?|certificates? of sponsorship)`;
const SPONSOR = 'sponsor(?:s|ed|ing|ships?)?';
/** After an employer it's what they do, whoever it's for: "companies that sponsor nurses". */
const THEY = '(?<=(?:that|which|who|companies|employers)(?: can| will| would)? )';
const SPONSORED = String.raw`(?:(?:${KIND}|work(?:ing)? visas?)(?: ${SPONSOR}| holders)?|(?:skilled[- ]worker|tier[- ]?2) ${SPONSOR}|${VISA} (?:sponsor\w*|support|holders)|sponsor(?:ing)? ${VISA}|${THEY}sponsor(?:s|ing)?|(?:${VISA}|${SPONSOR})${IS_ASKED})`;
const SPONSORS = phrase(`${SPONSORED}${IS_THERE}?`);
const RELOCATE = 'relocat(?:ion|es?|ing)';
const RELOCATION = String.raw`${RELOCATE}(?: (?:support|packages?|assistance|help|aid|allowance|costs?)|${IS_ASKED})`;
/** Either with a place right after it, which is looked at: "cook visa Germany". */
const SPONSOR_IN = phrase(`${VISA}|${SPONSOR}`);
const RELOCATE_IN = phrase(RELOCATE);
const UNNEEDED = `(?:${SPONSORED}|${RELOCATION})`;
/** One of them, whatever's after it. */
const EITHER = `(?:${KIND}|(?:work(?:ing)? )?${VISA}(?: ${SPONSOR}| support)?|${SPONSOR}|${RELOCATE}(?: (?:support|packages?|assistance|help))?)`;
/** Who needs none can take any job: "no sponsorship or relocation needed", "a visa isn't needed". */
const NO_VISA = phrase(
  [
    `(?<!have )${NOT_ASKED}${UNNEEDED}(?:(?: n?or)? (?:an? |any )?${UNNEEDED})*${IS_THERE}?`,
    `${EITHER}(?: (?:n?or|and) ${EITHER})*(?: is| are)? (?:not|isn’?t|aren’?t) (?:needed|required|necessary)`,
  ].join('|'),
);
/** "Help with a visa" is one too, so "help" is no word of a title. */
const HELP_WITH = phrase(
  `help(?:s|ing)?(?: me| us| you)?(?: with| to get| getting)?(?: an?| my| the)?(?= (?:${KIND}|(?:work )?(?:visas?|permits?|sponsorship))(?!\\p{L}))|(?<=visas? )help`,
);
/** The few words before one that say which: "a youth mobility visa", but not "cook jobs with a visa". */
const WHICH = String.raw`(?:(?!(?:to|with|for|want|jobs?|roles?|positions?|seeking|(?:need|requir)\p{L}*)(?!\p{L}))[\p{L}-]+ ){0,4}`;
const WITH_ONE = String.raw`${WHICH}(?:${KIND}|${VISA})(?! (?:sponsor|support|${OFFICER}))`;
/** Nor does who has one: "I have a work permit", "I'm a cook with a visa", "I'm a visa holder". */
const HAS_VISA = phrase(
  [
    // Nor "do you have visa jobs".
    `(?<!(?:that|which|to) )(?:(?:already )?have(?: got)?|hold|i’ve(?: got)?) ${WITH_ONE}(?! (?:jobs?|roles?|positions?)(?!\\p{L}))`,
    // Not "I'm looking for a cook job with a visa".
    `(?<=(?:^|[,;.] ?|i(?:’m| am) (?:(?!(?:jobs?|roles?|positions?|work)(?!\\p{L}))[^,;.\\n])*))with (?=an? |my )${WITH_ONE}`,
    // "I'm on a student visa", but not "jobs on a skilled worker visa", nor one an employer has to
    // sponsor that they'd move on: "I'm hoping to move to Kiel on a blue card".
    `(?<=(?:^|[,;.]|(?:^\\s*to|i(?:’m| am))(?!\\p{L})(?:(?!(?:jobs?|roles?|positions?|work)(?!\\p{L}))[^,;.])*)\\s*)(?:here )?(?!(?<=[,;.]\\s*|\\sto [^,;.]*)on (?:an? )?(?:${KIND}|(?:sponsored )?(?:work(?:ing)? )?(?:visas?|permits?)(?!\\p{L})))on (?=an? |my |${KIND})${WITH_ONE}`,
    `(?<=i(?:’m| am) )${WITH_ONE} holder|(?:${KIND}|${VISA}) holder`,
  ].join('|'),
);
const LACKS_VISA = phrase(
  `(?:have no|(?:do not|don’?t)(?: currently| yet)? have|have(?: not|n’?t)(?: got)?) ${WITH_ONE}`,
);
const LICENSED = phrase(
  'licen[cs]ed (?:(?:visa )?sponsors?|to sponsor)|sponsor(?:ship)? licen[cs]es?(?: holders?)?|(?:could|might|may) sponsor',
);
const HELPS = phrase(
  [
    'help(?:s|ing)? (?:me |us |you )?(?:with |to )?(?:my |the )?(?:mov(?:es?|ing)|relocat(?:ion|es?|ing))',
    'moving (?:help|support|costs?|allowance)|(?:(?:willing|able|happy|ready) to )?relocates? (?:me|us|you)',
  ].join('|'),
);
/** "I'm moving to Norway" says where, and asks for no help with it. */
const MOVING_TO = phrase('(?:move|moving|relocate|relocating)(?: to|(?= from ))');
const RELOCATES = phrase(`${RELOCATION}${IS_THERE}?`);

const LANGUAGE =
  '(?:german|dutch|french|swedish|norwegian|danish|spanish|italian|polish|finnish|portuguese|japanese)';
const NEEDED = '(?: (?:is )?(?:needed|required|necessary|skills?|speaking))?';
const ENGLISH = phrase(
  [
    `english[- ]only|only (?:need |needs )?english${NEEDED}|(?:in )?english[- ]speak(?:ing|ers?)|in english`,
    `(?:no|without|(?:don|doesn)’?t (?:need|require|speak|ask for)|not) (?:any )?${LANGUAGE}${NEEDED}`,
  ].join('|'),
);

const SINCE = '(?:(?:posted|added|listed|published) )?(?:(?:since|during|over) )?(?:the )?';
/** "Within a week" too. */
const LAST = '(?:last|past|within(?: an?| one)?)';
/** How far back each phrase looks. Of several in one sentence it's the longest. */
const POSTED_PHRASES: readonly (readonly [Posted, RegExp])[] = [
  ['day', phrase(`${SINCE}(?:today|(?:last|past) hour|${LAST} (?:day|24 ?(?:h|hours?|hrs?)))`)],
  [
    '3-days',
    phrase(
      `${SINCE}(?:yesterday|${LAST} (?:(?:2|3|two|three|few|couple(?: of)?) days|(?:48|72) ?(?:h|hours?|hrs?)))`,
    ),
  ],
  ['week', phrase(`${SINCE}(?:this|${LAST}) (?:week|(?:[4-7]|four|five|six|seven) days)`)],
  [
    'month',
    phrase(
      `${SINCE}(?:this|${LAST}) (?:month|(?:2|3|4|two|three|four|few) weeks|(?:10|14|30) days)`,
    ),
  ],
];
const NEWEST = phrase(
  `(?:sort(?:ed)? by )?(?:the )?(?:latest|newest|most recent|(?:(?:most )?recently|just|newly) (?:posted|added|listed)|(?:posted|added|listed) recently)(?: first${ENDS})?|(?:new|recent)(?= (?:jobs?|roles?|openings?|positions?|listings?)(?!\\p{L}))`,
);

/** Not "study start up", which is a part of a trial, nor a plant's. */
const STARTUPS = phrase(
  '(?:early[- ]stage |seed |yc |series [a-d] )?(?<!(?:(?<!\\p{L}|on[- ])site|study|trial|commissioning(?: ?(?:and|&|/))?) ?)(?:start-?ups?|start ups|(?<=(?:^|(?:\\ba|\\bat|\\bfor) ))start up)(?! ?(?:and|&|/) ?commissioning)',
);
/** The boards of startups' jobs, whichever there is first. */
const OF_STARTUPS = ['Work at a Startup', 'Startup Jobs'];

/** Words of a sentence and not of a title or a company, but those before a place (`placesIn`). */
const OF_A_SENTENCE = new Set(
  (
    'im living but interested looking searching seeking can could would should must please prefer preferred preferably ideally maybe perhaps ' +
    'possibly either both too even just still ok okay fine if possible so then this year let lets ' +
    'hold graduated graduating studied studying employed hi hello hey thanks thank asap ' +
    'a an the any all some my me i we us our they you your that which who whose is are am be to with ' +
    'has have having at on from of for by via as also only there now ' +
    'job jobs wanted role roles position positions opening openings vacancy vacancies opportunity ' +
    'opportunities listing listings gig gigs career careers work working offer offers offered ' +
    'offering provide provides providing give gives giving company companies employer employers hiring hire hires ' +
    'based available posted new recent recently show find get want need needing require requires requiring will do level levels scheme schemes ' +
    'starting best top good great timezone timezones eligible authorized ' +
    'authorised accept accepts accepting candidates'
  ).split(' '),
);
/** And yet these are, beside another. */
const OF_A_TITLE =
  /^(?:(?:social|youth|shift|field) work|(?:senior|assisted|independent) living|company (?:driver|nurse|secretary)|level designer|(?:work|job) coach|hire controller|careers? (?:advis[eo]r|coach|consultant|counsell?or)|early careers?)(?:e?s)?$/i;
/** What comes after "it" where it's no department: "if it pays well". */
const IT_DOES =
  /^(?:is|was|has|does|doesn’t|can|could|must|should|will|would|gives|helps|needs|offers|pays)$/i;
/** The words "live" is one of a sentence after: "I live in Leeds", but not "live sound engineer". */
const SAID_TO = /^(?:i|to|and|now)$/i;
/** Several of someone, by their title's word: "bus drivers", "nurses", "accountants". */
const MANY =
  /^(\p{L}*(?:[eo]r|ist|ian|yst|ant|medic|hand|guard)|agent|aide|apprentice|architect|associate|attorney|barista|chef|clerk|cook|dev|executive|fellow|host|intern|maid|mechanic|nurse|operative|paralegal|pilot|registrar|rep|representative|steward|student|superintendent|surgeon|tech|trainee|vet|coach)(?:(?<=coach)e)?s$/iu;
/** ... where the word changes at its end, or is only letters: "secretaries", "midwives", "RNs". */
const oneOf = (word: string): string =>
  word
    .replace(MANY, '$1')
    .replace(/^(\p{Lu}{2,})s$/u, '$1')
    .replace(/^((?:host|waitr)ess)es$/i, '$1')
    .replace(/^((?:fore|handy|sales)m)en$/i, '$1an')
    .replace(/^(secretar|nann)ies$/i, '$1y')
    .replace(/^(midwi)ves$/i, '$1fe');
/** What a title has in full. */
const SOFTWARE_ENGINEER = /^(?:swe|sde)s?$/i;

/** The most characters a sentence has. */
const LONGEST = 200;

/** Whether a word is one a title or a company could have, by those beside it. */
function isOfATitle(word: string, before: string, after: string): boolean {
  // "I’ll", "we’re" and "there’s", as no title has them.
  if (!/[\p{L}\p{N}&]/u.test(word) || /^(?:i|we|you|they|it|that|there|here|let)’/i.test(word)) {
    return false;
  }
  if (word === 'US' || word === 'IT') return true;
  if (/^it$/i.test(word)) return after !== '' && !IT_DOES.test(after);
  if (/^live$/i.test(word)) return !SAID_TO.test(before);
  return (
    !OF_A_SENTENCE.has(word.toLowerCase()) ||
    OF_A_TITLE.test(`${before} ${word}`) ||
    OF_A_TITLE.test(`${word} ${after}`)
  );
}

/** What's left of a sentence that a title or a company could have. */
function roleIn(words: readonly string[]): string {
  const said = words.filter((word, at) =>
    isOfATitle(word, words[at - 1] ?? '', words[at + 1] ?? ''),
  );
  while (JOINS.test(said[0] ?? '')) said.shift();
  while (JOINS.test(said.at(-1) ?? '')) said.pop();
  const its = said
    .filter((word) => !/^(?:and|&)$/i.test(word))
    .map((word) => oneOf(word).replace(SOFTWARE_ENGINEER, 'software engineer'));
  // "Platform engineering" is a platform engineer's.
  const last = its.pop()?.replace(/^engineering$/i, 'engineer');
  return last === undefined ? '' : [...its, last].join(' ');
}

/**
 * The search a sentence asks for, or nothing where that's only the words typed. Nor is a text that's
 * too long to be a sentence, as when one's pasted.
 */
export function askedIn(typed: string, { towns, currenciesIn, sources }: Among): Asked | undefined {
  if (typed.length > LONGEST) return undefined;
  const sentence = new Sentence(typed);
  /** Whether a place starts right after a word, and no title: "visa New York", but not "visa officer". */
  const isBeforePlace = ({ index, input, 0: { length } }: RegExpExecArray) => {
    const after = input
      .slice(index + length)
      .trim()
      .split(' ');
    return [1, 2, 3].some((long) => {
      const { where, words } = placesIn(after.slice(0, long).join(' '), towns);
      return where !== undefined && words.length === 0;
    });
  };
  sentence.left = sentence.left.replace(WHO, (_, ...at: unknown[]) =>
    at.slice(0, 2).includes('at') ? 'i’m a in' : 'i’m a',
  );
  sentence.left = sentence.left
    .replace(BUT, 'except')
    .replace(IN_IT, 'IT')
    .replace(NEAR, 'near')
    .replace(NONE_OF_THESE, (these) => these.replace(/,? (?:and|&|\/) |,(?: n?or)? /gi, ' or '));
  sentence.takeAll(ASKING);
  sentence.left = sentence.left.replace(HELP_WITH, '');
  sentence.left = sentence.left
    .replace(REMOTE, 'remote')
    .replace(REMOTE_JOB, 'remote-$1')
    .replace(WORLD, 'anywhere')
    .replace(NOTHING, 'not');

  let pay: PayAsked | undefined;
  sentence.take(PAID, (found) => (pay = payAsked(found)) !== undefined);

  sentence.takeAll(STARTS);
  const posted = POSTED_PHRASES.filter(([, words]) => sentence.takeAll(words)).at(-1)?.[0];
  const isNewest = sentence.takeAll(NEWEST);
  const isEnglish = sentence.take(ENGLISH);

  // "I don't currently have a visa" before "have a visa".
  const [, isWithout] = [NO_VISA, LACKS_VISA, HAS_VISA].map((words) => sentence.takeAll(words));
  const isLicensed = sentence.takeAll(LICENSED);
  const isSponsored =
    sentence.takeAll(SPONSORS) || isWithout === true || sentence.take(SPONSOR_IN, isBeforePlace);
  // "Help relocating to Norway" before "relocating to Norway", and that before "relocating".
  const [isHelpedMoving, , isRelocated] = [HELPS, MOVING_TO, RELOCATES].map((words) =>
    sentence.takeAll(words),
  );
  const isHelped =
    isHelpedMoving === true || isRelocated === true || sentence.take(RELOCATE_IN, isBeforePlace);
  const moving: Moving | undefined = isHelped
    ? isSponsored || isLicensed
      ? 'either'
      : 'helps'
    : isLicensed
      ? 'could'
      : isSponsored
        ? 'sponsors'
        : undefined;

  const ofStartups = OF_STARTUPS.find((name) => sources.includes(name));
  const foundOn =
    sources.find((name) => sentence.take(phrase(`(?:on|via|from) ${escaped(name)}`))) ??
    (ofStartups !== undefined && sentence.take(STARTUPS) ? ofStartups : undefined);

  const levels = LEVEL_PHRASES.filter(({ words }) => sentence.takeAll(words));
  const isTold = levels.some(({ isTitle }) => isTitle !== true);
  const its = new Set(levels.flatMap((each) => each.levels));

  // The filter holds one way of working, so two of them stay as they're typed.
  const ways = (
    [
      ['hybrid', HYBRID],
      ['onsite', ONSITE],
    ] as const
  ).filter(([, words]) => sentence.left.match(words));
  const isRemoteToo = /(?<!\p{L})remote(?!\p{L}|-(?:sensing|pilot))/iu.test(sentence.left);
  const [way] = ways;
  let work: Workplace | undefined;
  if (way !== undefined && ways.length === 1 && !isRemoteToo && sentence.take(way[1])) [work] = way;

  const isRemoteWord = isRemoteToo && ways.length > 0;
  const { where, isRemote, from, words } = placesIn(sentence.left, towns, isRemoteWord);
  if (isRemote || from !== undefined) work = 'remote';
  const role = roleIn(words);

  const search: JobSearch = {
    ...(role !== '' && { role }),
    ...(where !== undefined && { where }),
    ...(work !== undefined && { work }),
    ...(from !== undefined && { from }),
    ...(its.size > 0 && { levels: LEVELS.filter((level) => its.has(level)) }),
    ...(moving !== undefined && { moving }),
    ...(isEnglish && { languages: ['English'] }),
    ...(pay !== undefined && {
      pay: {
        atLeast: pay.atLeast,
        currency: currencyFor(pay.mark, currenciesIn(where ?? (from && countryName(from)))),
      },
    }),
    ...(foundOn !== undefined && { foundOn }),
    ...(posted !== undefined && { posted }),
  };
  const isOnlyTitle = Object.keys(search).every((key) => key === 'role' || key === 'levels');
  const isNamed = isNewest || isTold || !isOnlyTitle;
  const isAsTyped = its.size === 0 && role === typed.trim();
  return isNamed || !isAsTyped ? { search, isNewest, isNamed } : undefined;
}
