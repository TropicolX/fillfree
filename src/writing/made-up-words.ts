/*
 * The words `made-up.ts` holds a draft to what they gave by: each group is something an AI adds to
 * a story, with the words of theirs it can come from. English only.
 */

const EDGE = String.raw`(?![\p{L}\p{N}])`;

/** Any of some words, whole, in any case. */
export const any = (...words: readonly string[]) =>
  new RegExp(String.raw`(?<![\p{L}\p{N}’-])(?:${words.join('|')})${EDGE}`, 'iu');

/** Words as they're compared: one kind of apostrophe, as an AI's answer and a person's may differ. */
export const curled = (text: string) => text.replace(/['‘]/gu, '’');

/** What a draft says, and what they said that it can come from, where that's more than itself. */
export type Group = readonly [said: RegExp, from?: RegExp];

const BOSS = String.raw`(?:line )?managers?|boss(?:es)?|supervisors?|team leads?|head of \p{L}+|directors?|the CEO`;
const COLLEAGUES = 'colleagues?|co-?workers?|team-?mates?|workmates?';
const CUSTOMERS = 'customers?|clients?|guests?|shoppers?|buyers?|visitors?|diners?|passengers?';
const CHILDREN = 'kids?|child(?:ren)?|pupils?|boys?|girls?';
/** Someone they work with, however they said it. */
const AT_WORK = [
  BOSS,
  COLLEAGUES,
  'team|crew|staff|every(?:one|body)|some(?:one|body)|people|others?|we|us|they|them',
  String.raw`(?:the|an?|another|one of the) (?:\p{L}+ )?(?:developer|designer|engineer|nurse|operative|student|chef|mate|member|person|guy|girl|man|woman|lad)s?`,
].join('|');

/** Who a draft brings in. A kind of person that isn't here is one a story seldom gains. */
export const PEOPLE: readonly Group[] = [
  [any(BOSS)],
  [any('owners?'), any('own(?:s|ed|ing|ers?|ership)', 'own (?:it|this|that|the|them)')],
  [any(COLLEAGUES), any(AT_WORK)],
  [any(CUSTOMERS), any(CUSTOMERS, 'users?', 'people', 'patients?')],
  [any(CHILDREN), any(CHILDREN, 'students?', 'class', 'group')],
  [any('patients?')],
  [any('parents?', 'mum', 'mom', 'mother', 'dad', 'father')],
  [any('friends?', '(?:flat|house|room)mates?')],
  [any('doctors?', 'consultants?', 'surgeons?')],
  [any('teachers?', 'tutors?', 'lecturers?', 'professors?')],
  [any('drivers?')],
  [any('suppliers?', 'vendors?')],
  [any('mentors?'), any(String.raw`mentor\p{L}*`)],
  [any('recruiters?', 'interns?', 'investors?')],
];

/** A man or a woman, which only they can say: "my manager" is neither. */
export const HE_OR_SHE: readonly Group[] = [
  [
    any('he|him|his|himself'),
    any('he|him|his|himself|boys?|man|men|guy|lad|dad|father|son|brother|husband|uncle|mr|sir'),
  ],
  [
    any('she|her|hers|herself'),
    any(
      'she|her|hers|herself|girls?|woman|women|lady|mum|mom|mother|daughter|sister|wife|aunt',
      'mrs|ms|miss|madam',
    ),
  ],
];

/** Something done, by the past of it: "emailed", but not "should have emailed" nor "never did". */
const done = (...words: readonly string[]) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}’-])(?<!(?:have|’ve|has|be|never|nobody|not|n’t|if (?:I|we|they|he|she)(?:’d| had)?) )(?:${words.join('|')})${EDGE}`,
    'iu',
  );

/** What a draft has somebody do on the way: a call, a check, a late night, a list. */
export const DONE: readonly Group[] = [
  [
    done(
      '(?:rang|phoned|on the phone)',
      'called (?:him|her|them|my|our|the|a|up|back|round)',
      String.raw`(?:gave|had) (?:\p{L}+ ){0,2}a (?:call|ring)`,
      'had to (?:call|ring|phone)',
    ),
    any(String.raw`call\p{L}*|r[aiu]ng|ringing|phon\p{L}+`),
  ],
  [
    done(
      '(?:e-?mailed|messaged|texted|slacked)',
      String.raw`(?:sent|wrote) (?:\p{L}+ ){1,3}(?:e-?mail|message|text|note)`,
      'had to (?:e-?mail|message|text)',
    ),
    any(String.raw`e-?mail\p{L}*|messag\p{L}+|text\p{L}*|slack\p{L}*|sent|wrote|notes?`),
  ],
  [
    done('met (?:with|up|him|her|them|my|our|the)', 'sat down(?: with)?', 'had a (?:meeting|chat)'),
    any(
      String.raw`met|meet\p{L}*|sat|chat\p{L}*|talk\p{L}*|sp(?:oke|eak)\p{L}*|discuss\p{L}*`,
      String.raw`call\p{L}*|ask\p{L}*|t(?:old|ell)\p{L}*|show\p{L}*|walked|explain\p{L}*|listen\p{L}*`,
    ),
  ],
  [
    done(
      'apologi[sz]ed|apolog(?:y|ies)',
      '(?:said|told (?:him|her|them)) (?:(?:that )?I was )?sorry',
    ),
    any(String.raw`apolog\p{L}+|sorry`),
  ],
  [done('thanked'), any(String.raw`thank\p{L}*|grateful`)],
  [
    done(
      '(?:persuaded|convinced)',
      'talked (?:him|her|them) (?:into|round)',
      String.raw`won (?:\p{L}+ )?over`,
    ),
    any(String.raw`persua\p{L}+|convinc\p{L}+|agreed?|said yes|came round|talked`),
  ],
  [
    done('(?:double-?|re-?)?checked', 'tested|inspected|verified', 'tried it (?:out|again)'),
    any(
      String.raw`(?:double-?|re-?)?check\p{L}*|test\p{L}*|tried|try\p{L}*|review\p{L}*|inspect\p{L}*`,
      String.raw`verif\p{L}+|look\p{L}*|went (?:back|through|over)|saw|notic\p{L}+|found|read|ask\p{L}*`,
    ),
  ],
  [
    done('escalated|raised it', 'reported (?:it|him|her|them|this|that)'),
    any(
      String.raw`escalat\p{L}+|report\p{L}*|rais\p{L}+|told|asked|said|flag\p{L}*|messaged|e-?mailed`,
    ),
  ],
  [
    done(
      String.raw`(?:stayed|worked) (?:\p{L}+ )?late|stayed (?:behind|on|up)`,
      '(?:came|got|went) in early',
      String.raw`worked (?:over|through|all) (?:\p{L}+ )?(?:weekend|lunch|break|night)`,
      'overtime|extra (?:shift|hour)s?|skipped (?:my )?(?:lunch|break)',
    ),
    any(
      String.raw`stay\p{L}*|(?:work|finish|clear)\p{L}* (?:\p{L}+ )?late|early|weekends?|lunch|breaks?|overtime|extra|(?:over)?nights?`,
    ),
  ],
  [
    done(
      String.raw`(?:made|wrote|drew|put) (?:\p{L}+ ){0,3}(?:checklist|list|plan|guide|spreadsheet|schedule)`,
      'documented',
    ),
    any(
      String.raw`checklists?|lists?|plan\p{L}*|guides?|spreadsheets?|schedul\p{L}+|document\p{L}*|notes?`,
    ),
  ],
  [
    done(
      'googled|read (?:up|the docs|the manual|the guide)',
      String.raw`watched (?:\p{L}+ ){0,3}(?:videos?|tutorials?)`,
      String.raw`took (?:\p{L}+ ){0,2}course`,
    ),
    any(
      String.raw`googl\p{L}+|look\p{L}*|watch\p{L}*|videos?|tutorials?|read\p{L}*|search\p{L}*`,
      'docs?|courses?|manual|guide',
    ),
  ],
  [
    done('taught|trained|mentored|coached'),
    any(
      String.raw`t(?:augh|each)\p{L}*|train\p{L}*|mentor\p{L}*|coach\p{L}*|show\p{L}*|walked`,
      String.raw`explain\p{L}*|help\p{L}*|went (?:through|over)`,
    ),
  ],
];

/** What a draft ends well with: praise, a win, a gain. */
export const RESULTS: readonly Group[] = [
  [any('praised|promot(?:ed|ion)|awards?|bonus|congratulated|commended')],
  [
    any('impressed|thrilled|delighted|over the moon|loved it'),
    any(String.raw`impress\p{L}*|thrill\p{L}*|delight\p{L}*|lov(?:e|ed|ing)|over the moon`),
  ],
  [
    any(
      'success(?:ful(?:ly)?)?|perfect(?:ly)?|flawless(?:ly)?|smoothly',
      'without (?:a|any) (?:hitch|issues?|problems?)',
    ),
    any(
      String.raw`success\p{L}*|perfect\p{L}*|flawless\p{L}*|smooth\p{L}*|without`,
      'no (?:fuss|issues?|problems?)',
    ),
  ],
  [
    any('ahead of (?:time|schedule)|(?:on|in) time|on schedule'),
    any('ahead|(?:on|in) time|on schedule|before|made it|deadline'),
  ],
  [
    any(
      '(?:sales|numbers?|scores?|results?|revenue|bookings|sign-?ups) (?:went|were|had gone) up',
      'doubled|tripled|increased|grew|boosted',
    ),
    any(String.raw`up|doubl\p{L}+|tripl\p{L}+|increas\p{L}+|gr[eo]w\p{L}*|boost\p{L}*|more|better`),
  ],
];

/** A length of time or a day, by its unit; "one day" and "these days" are neither. */
export const TIME =
  /(?<![\p{L}\p{N}])(?<!(?:one|these|other|the end of the|day to) )(seconds|minutes?|mins?|hours?|days?|weeks?|weekends?|months?|years?|mornings?|afternoons?|evenings?|nights?|yesterday|overnight)(?![\p{L}\p{N}]| \d)/giu;

/** The units that are said more ways than one. */
export const SAME_TIME: readonly RegExp[] = [
  any('min(?:ute)?s?'),
  any('nights?|overnight|evenings?'),
];

/** What says it didn't all end well. */
export const NOT_ALL_WELL = any(
  'not|never|nobody|no one|nothing|none|still|but|only|though|although|except|until|nearly|almost',
  String.raw`\p{L}+n’t|had to|a bit|some|most|part\p{L}*|half|slow\p{L}*|late|annoy\p{L}*|upset`,
  String.raw`frustrat\p{L}*|angry|worse|wrong|miss\p{L}*|los(?:t|ing)|cost|fail\p{L}*|differently`,
);

/** What was in their head, up to what they did about it: a thought isn't something that happened. */
export const THOUGHTS =
  /(?<!\p{L})(?:(?:I|we)(?: just| only| really| also| still)? (?:thought|figured|guess(?:ed)?|supposed?|assumed|reckoned|hoped|wanted|felt|didn’t (?:want|think)|w(?:as|ere) (?:worried|afraid|scared|nervous))|so (?:that )?(?:\p{L}+ ){1,4}(?:would|could|wouldn’t|couldn’t))(?!\p{L})(?:(?! (?:so|and|but|then|because) (?:then )?(?:I|we|he|she|they|my|the)(?!\p{L}))[^.,;!?])*/giu;

/** What they say they did themselves: "I tested", "I’d also built". What they felt is no doing. */
export const DOING =
  /(?<!\p{L})I(?:’(?:ve|d)| had| have)?(?: (?:\p{L}+ly|also|then|just|even|still|once|only))* (?!(?:am|was|were|be|been|have|had|do|did|didn|don|can|could|couldn|will|would|wouldn|should|shouldn|think|thought|know|knew|want|wanted|need|needed|feel|felt|like|liked|love|loved|hope|hoped|see|saw|get|got|go|went|realised|realized|noticed|remember|remembered|guess|guessed|figured|worried|wasn|minded|cared|not|never|and|or|to|of|in|on|at)(?!\p{L}))(\p{L}+)/gu;

/** Where a draft says they've used, bought or followed something, up to its sentence's end. */
export const USED =
  /(?<!\p{L})(?:I|we)(?:’ve|’d| have| had)?(?: (?:always|been|long|also|often|already|just|actually|personally))* (?:us(?:e|ed|ing)|follow(?:ed|ing)?|bought|buy|admired|(?:been|am|was) a (?:fan|customer|user|member))(?!\p{L})[^.!?]*/giu;
