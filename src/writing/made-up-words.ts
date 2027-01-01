import { ROLE_WORDS } from './people';

/*
 * The words `made-up.ts` holds a draft to what they gave by: each group is something an AI adds to
 * a story, with the words of theirs it can come from. English only.
 */

const EDGE = String.raw`(?![\p{L}\p{N}])`;

/** Any of some words, whole, in any case. */
export const any = (...words: readonly string[]) =>
  new RegExp(String.raw`(?<![\p{L}\p{N}’-])(?:${words.join('|')})${EDGE}`, 'iu');

/** ... or at the end of a joined one: "first-year", "ten-minute". */
export const anyJoined = (...words: readonly string[]) =>
  new RegExp(
    // But "last-minute" and "day-to-day" say no length of time.
    String.raw`(?<![\p{L}\p{N}])(?<!last[ -](?=min(?:ute)?(?!\p{L}))|-to-)(?:${words.join('|')})${EDGE}(?!-to-)`,
    'iu',
  );

/** Words as they're compared: one kind of apostrophe, as an AI's answer and a person's may differ. */
export const curled = (text: string) => text.replace(/['‘]/gu, '’');

/**
 * What a draft says, what they said that it can come from, and how a question says it, each where
 * that's more than itself.
 */
export type Group = readonly [said: RegExp, from?: RegExp, asked?: RegExp];

const BOSS = String.raw`(?:line )?managers?|boss(?:es)?|supervisors?|team leads?|head of \p{L}+|directors?|CEO`;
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

/** How a question says a patient, and not how somebody is: "a patient approach". */
const A_PATIENT = String.raw`(?:an?|the|your|another|each|every|one) (?:(?:very|really|particularly|most|\p{L}+ (?:or|and)) )?(?:\p{L}+ )?patient(?! (?:(?:and|but) \p{L}+ )?(?:person|people|listener|teacher|manager|leader|nurse|colleague|approach|way|manner|attitude|style|tone|voice)(?!\p{L}))`;

/** Who a draft brings in. A kind of person that isn't here is one a story seldom gains. */
export const PEOPLE: readonly Group[] = [
  [any(BOSS)],
  [any('owners?'), any('own(?:s|ed|ing|ers?|ership)', 'own (?:it|this|that|the|them)')],
  [any(COLLEAGUES), any(AT_WORK)],
  [any(CUSTOMERS), any(CUSTOMERS, 'users?', 'people', 'patients?')],
  [any(CHILDREN), any(CHILDREN, 'students?', 'class', 'group')],
  // "I was patient" is how they were.
  [
    any('patients', '(?:an?|the|my|our|another|each|every|one) patient'),
    any('patients?'),
    any('patients', 'patient (?:care|safety|experience)', A_PATIENT),
  ],
  [any('parents?', 'mum', 'mom', 'mother', 'dad', 'father')],
  [any('friends?', '(?:flat|house|room)mates?')],
  [any('doctors?', 'consultants?', 'surgeons?')],
  [any('teachers?', 'tutors?', 'lecturers?', 'professors?')],
  [any('drivers?')],
  [any('suppliers?', 'vendors?')],
  [any('mentors?'), any(String.raw`mentor\p{L}*`)],
  [any('recruiters?', 'interns?', 'investors?')],
];

const A_ROLE = '(?:manager|supervisor|team lead|director)';
const ANY_OF_THEM = `(?:${PEOPLE.map(([said]) => said.source).join('|')})`;

/**
 * Where a question names somebody who isn't in the story: who they were themselves ("as a manager",
 * "your manager role"), or a word made with it ("client-side").
 */
export const NOT_IN_THE_STORY = new RegExp(
  [
    String.raw`(?<!\p{L})(?:(?<!such )as|like|you(?:’re| are| were)?|be|being|been|become|became) (?:an?|the) (?:or an? |(?!(?:an?|the|your|with|to|from|by|for|of|you|who|how|when)(?!\p{L}))\p{L}+ ){0,3}?${ANY_OF_THEM}(?!’s| (?:services?|success|support|care|\p{L}+ ${A_ROLE})(?!\p{L}))(?:(?:,(?= (?:an? )?${ANY_OF_THEM}(?:,| or| and))| or| and)(?: an?)? ${ANY_OF_THEM})*`,
    // With no article before it, or none of theirs, only what somebody is made: "as manager".
    String.raw`(?<!\p{L})(?:(?<!such )as|promoted to|makes? an?) (?:(?!(?:an?|the|your)(?!\p{L}))\p{L}+ ){0,2}${A_ROLE}(?!\p{L})`,
    String.raw`${ANY_OF_THEM} (?:role|position|job|title)(?!\p{L})|clients?-(?:side|server)`,
  ].join('|'),
  'giu',
);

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
    String.raw`(?<![\p{L}\p{N}’-])(?<!(?:(?:should|could|would|might|must|may|’d)(?:n’t| not)?(?: \p{L}+)?(?: have|’ve)|be|never|nobody|not|n’t|if (?:I|we|they|he|she)(?:’d| had)?) )(?:${words.join('|')})${EDGE}`,
    'iu',
  );

/** What a draft has somebody do on the way: a call, a check, a late night, a list. */
/** Whose target or deadline it was, or of what: "the client’s", "our monthly sales". */
const WHOSE_OR_WHAT = String.raw`(?:(?!(?:with|about|before|after|at|by|on|for|and|to|in|over|of|from|when|while|because|as|if|whose|who|sure|it|us|past|under|near|around|miss) )[\p{L}’-]+ ){0,3}`;

export const DONE: readonly Group[] = [
  [
    done(
      '(?:rang|phoned|on the phone)',
      'called (?:him|her|them|up|back|round)',
      // But not what a thing is called: "it’s called a muster".
      String.raw`(?<!(?:is|are|was|were|’s|’re|(?:some)?things?|process(?:es)?|drills?|methods?|features?|schemes?|courses?|events?|(?<=(?:something|(?:an?|another) (?:\p{L}+ )?(?:thing|tool|system|app)) )(?:we|they)|systems?|apps?|tools?|sites?|dish|games?|places?|projects?|program(?:me)?s?) )called (?:my|our|the|a)`,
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
    done(
      // A deadline met is how it went, and no meeting.
      String.raw`met (?:with|up|him|her|them|(?:my|our|the)(?! ${WHOSE_OR_WHAT}(?:(?:deadline|date|target|goal|quota|budget|standard|need|demand|requirement|expectation)s?|criteria)(?!\p{L})))`,
      'sat down(?: with)?',
      'had a (?:meeting|chat)',
    ),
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

const DENIES = 'n’t|not|never|nobody|no one|none|hardly';
const unless = (denies: string, words: readonly string[]) =>
  new RegExp(
    String.raw`(?<!(?:${denies})(?: (?!(?:and|but|so|just|only|(?<=(?:been|gone) )more) )\p{L}+){0,3} )${any(...words).source}`,
    'iu',
  );

/**
 * Something that went well, but not "it wasn’t perfect" nor "nobody was impressed". "Not only a
 * success" and "couldn’t have been more impressed" do say it went well.
 */
const unlessDenied = (...words: readonly string[]) => unless(DENIES, words);
/**
 * Something that went badly, but not "there were no complaints" either. Of what went well, "no"
 * denies nothing: "in no time sales doubled".
 */
export const unlessNone = (...words: readonly string[]) =>
  unless(`${DENIES}|nothing|no|without`, words);

/** What a draft ends well with: praise, a win, a gain. */
export const RESULTS: readonly Group[] = [
  [unlessDenied('praised|promot(?:ed|ion)|awards?|bonus|congratulated|commended')],
  [
    unlessDenied('impressed|thrilled|delighted|over the moon|loved it'),
    unlessDenied(
      String.raw`impress\p{L}*|thrill\p{L}*|delight\p{L}*|over the moon`,
      'lov(?:e|ed|ing) (?:it|them|the|what|how|that|this)',
    ),
  ],
  [
    unlessDenied(
      'success(?:ful(?:ly)?)?|perfect(?:ly)?|flawless(?:ly)?|smoothly',
      'without (?:a|any) (?:hitch|issues?|problems?)',
    ),
    unlessDenied(
      String.raw`success\p{L}*|perfect\p{L}*|flawless\p{L}*|smooth\p{L}*`,
      '(?:no|without(?: an?| any)?) (?:fuss|hitch|trouble|issues?|problems?)',
    ),
  ],
  [
    unlessDenied(
      'ahead of (?:time|schedule)|(?:on|in) time|on schedule',
      String.raw`(?:met|made|hit) (?:an?|the|our|my|every|all) ${WHOSE_OR_WHAT}(?:deadline|date)s?`,
    ),
    unlessDenied(
      String.raw`ahead|(?:on|in) time|on schedule|before (?:the )?(?:deadline|time|\p{L}+day)`,
      String.raw`(?:met|made|hit) ${WHOSE_OR_WHAT}(?:deadline|date)s?|made it (?:in|on|for|by)`,
      String.raw`never (?:once )?missed ${WHOSE_OR_WHAT}deadline`,
    ),
  ],
  [
    unlessDenied(
      String.raw`(?:met|hit|beat) (?:an?|the|our|my|every|all) ${WHOSE_OR_WHAT}(?:target|goal|quota)s?`,
    ),
    unlessDenied(
      String.raw`(?:met|hit|beat|made|reached|passed|exceeded|smashed) ${WHOSE_OR_WHAT}(?:target|goal|quota)s?`,
    ),
  ],
  [
    unlessDenied(
      '(?:sales|numbers?|scores?|results?|revenue|bookings|sign-?ups) (?:went|were|had gone) up',
      'doubled|tripled|increased|grew|boosted',
    ),
    unlessDenied(
      String.raw`doubl\p{L}+|tripl\p{L}+|increas\p{L}+|gr[eo]w\p{L}*|boost\p{L}*`,
      '(?:went|gone|goes|go|going|were|was|are|is) (?:back |right |way )?up',
      '(?:sold|did|got|had|made|took|saw) (?:a lot |lots |many |far |even )?more',
      'more (?:sales|bookings|sign-?ups|orders|people|customers|users|visits|money)',
    ),
  ],
];

/**
 * A length of time or a day, by its unit. "One day", "that day" and "these days" are only a way of
 * saying when, as is "One week" where a sentence starts on it and goes on with who or what it was
 * ("One week we had two", never "One week later" or "One week and it was done"), and "day-to-day" is
 * what it's usually like.
 */
export const TIME =
  /(?<![\p{L}\p{N}])(?<!(?:these|other|the end of the) )(?<!day[ -]to[ -])(?<!last[ -](?=min(?:ute)?(?!\p{L})))(?<!(?:one|that) (?=day(?!\p{L})))(?<!(?:^|\n|[.!?]["”’)]?\s)(?:[-•*] )?one (?=(?:week|month|year),? (?:I|we|they|he|she|it|there|the|an?|my|our|one|two|three|some|nobody|someone|everyone|everybody)(?!\p{L})))(seconds|minutes?|mins?|hours?|days?|weeks?|weekends?|months?|years?|mornings?|afternoons?|evenings?|nights?|yesterday|overnight)(?![\p{L}\p{N}]| \d|[ -]to[ -]day)/giu;

/** The units that are said more ways than one. */
export const SAME_TIME: readonly RegExp[] = [
  anyJoined('min(?:ute)?s?'),
  anyJoined('nights?|overnight|evenings?'),
];

/** What says it didn't all end well. */
export const NOT_ALL_WELL = any(
  'not|never|nobody|no one|nothing|none|still|but|only|though|although|except|until|nearly|almost',
  String.raw`\p{L}+n’t|had to|a bit|some|most|part\p{L}*|half|slow\p{L}*|late|annoy\p{L}*|upset`,
  String.raw`frustrat\p{L}*|angry|worse|wrong|miss\p{L}*|los(?:t|ing)|cost|fail\p{L}*|differently`,
);

/** Who else could start the next thing that happened: "so a colleague tested it". */
const NEXT = 'I|we|he|she|they|it|my|our|the|an?|another|some(?:one|body)|every(?:one|body)';
/** What was done, as the next word after "and": "I was worried and rang them", not "and tired". */
export const NEXT_DONE = String.raw`(?:\p{L}+ly |also |just )?(?!(?:annoy|stress|tir|embarrass|frustrat|reliev|worri|scar|pleas|asham|confus|surpris|rush|pressur|bother|interest|excit|need)ed(?!\p{L}))(?:\p{L}+ed|rang|sent|wrote|met|sat|made|took|went|came|told|gave|had|got|stayed|spoke|read|ran|built|rebuilt|rewrote|redid|drew|led|put|taught|found|chose|sold|bought|brought|paid|kept|won|began|caught|held|cut|set|left)`;
const LIKELY = '(?:would|could|might|should|wouldn’t|couldn’t|’d)';
/** A comma in a list of single words: "customers, drivers and suppliers", not "worried, rang and emailed". */
const LISTED = String.raw`,(?= (?!(?:${NEXT}|${NEXT_DONE})(?!\p{L}))(?:\p{L}+(?:, \p{L}+)*,? )?(?:and|or) \p{L}+[.,;!?])`;
/** A verb that's the same in the past, in what they'd do: "I’ll listen and put customers first". */
const STILL_MEANT = String.raw`(?<=(?<!\p{L})(?:I|we)(?:(?: \p{L}+)? (?:want|like|love|prefer|hope) to|(?:’m| am) (?:keen|looking|hoping|excited|happy|ready|eager) to|’ll| will| can| would|’d) [^.,;:!?()–—\n]*)(?:\p{L}+ly |also |just )?(?:put|read|set|cut)(?!\p{L})`;
/** A thought goes on until the next thing that happened, or a mark that isn't inside a list. */
const thought = (starts: string, ends: string) =>
  String.raw`(?:${starts})(?!\p{L})(?:(?! ${ends}(?:so|and|but|then|because) (?:then )?(?:(?:${NEXT})(?!\p{L})(?!(?:(?: \p{L}+){0,2} |)${LIKELY})|(?!${STILL_MEANT})${NEXT_DONE}(?!\p{L})))(?! - )(?:[^.,;:!?()–—\n]|${LISTED}))*`;
/** What they'd do, by a verb that can't be the past: "I’d treat", not "I’d told" nor "I’d put". */
const BY_WOULD = String.raw` would(?!(?:n’t| not)? have(?!\p{L}))|’d(?= (?:(?:also|always|never|still|just|first|then|\p{L}+ly) )*(?:be|bring|treat|help|make|take|keep|give|ask|tell|call|phone|listen|apologi[sz]e|work|do|get|go|start|try|use|look|show|offer|talk|speak|check|explain|thank|stay|answer|find|respect|remind|reassure|follow|handle|learn|wait|see|think|want|need|know|feel|step|greet|serve|welcome|support|focus|aim|share|suggest|reply|respond|move|raise|report)(?!\p{L}))`;
/** What says it was so, after "will" or "can": "I’ll admit they praised me", "I can still picture it". */
const SAYS_SO = String.raw`(?:(?:forget|remember)(?! to)|recall|admit|add that|tell you(?! (?:if|when|so)(?!\p{L}))|(?<=still )(?:see|hear|picture)|say(?! (?:no|yes|sorry|hello|thank\p{L}*|so|if|when)(?!\p{L}))|(?:show|see) (?:that|how))(?!\p{L})`;
/** What they'd do in the job, but not "I’ll never forget when they praised me". */
const WOULD_DO = String.raw`(?:(?:’ll| will| can|${BY_WOULD})(?!(?:n?’t)?(?: (?:\p{L}+ly|always|still|never))* ${SAYS_SO})| look forward)`;
/** Glad or proud that it did happen: "I was proud that my manager praised me", "I’m glad I stayed". */
const THAT_IT_DID = String.raw`(?<=(?:glad|proud|like|love|enjoy) )(?:of )?(?:that |how )?(?:I|we|he|she|they|it|(?:some|every)(?:one|body)|(?<=(?:that|how) )\p{L}+|(?:my|our|the|an?)(?: \p{L}+){1,3}?|(?:customers|people|bookings|sales)) (?:(?:was|were|had|\p{L}+ly) )*(?:was|were|${NEXT_DONE})(?!\p{L})`;
const HOW = '(?: (?:just|only|really|also|still|always))?';

/**
 * What was or is in their head, up to what they did about it: a thought isn't something that
 * happened. How they felt ends where it says when: "I felt proud when they praised me".
 */
export const THOUGHTS = new RegExp(
  String.raw`(?<!\p{L})(?:${[
    thought(
      String.raw`(?:I|we)(?:${HOW} (?:thought|think|figured?|guess(?:ed)?|supposed?|assumed?|reckon(?:ed)?|believed?|hoped?|want(?:ed)?|(?:didn’t|don’t) (?:want|think))|(?:’d|${HOW} would)${HOW} (?:like|love|rather|prefer|want|hate)|(?:’m| am) (?:keen|looking|hoping|excited|interested|passionate about|(?:happy|ready|eager)(?= to (?!(?:say|have|report|share|tell)(?!\p{L}))))|${WOULD_DO})`,
      '',
    ),
    thought(
      String.raw`(?:I|we)(?:${HOW} (?:felt|feel|like|love|enjoy|care about|w(?:as|ere) (?:worried|afraid|scared|nervous|proud|glad))|(?:’m|’re| am| are) (?:worried|afraid|proud|glad))`,
      String.raw`(?:when|after|once|while|as soon as|until)(?!\p{L})|(?<=(?:glad|proud) )(?:to (?:say|have(?! (?:you|an?|the|my|your)(?!\p{L})))|(?:of )?having)(?!\p{L})|${THAT_IT_DID}| `,
    ),
    thought(
      String.raw`so (?:that )?(?:(?!(?:and|but|then) )\p{L}+ ){1,4}(?:would|could|wouldn’t|couldn’t)`,
      '',
    ),
    // What they'd do if it came up: "if a customer was upset, I’d listen".
    String.raw`(?<!(?:ask|asked|asking|see|check|checked|know|wonder|wondered) )if [^.,;:!?()–—\n]+,? (?=(?:then )?(?:I|we)${WOULD_DO})`,
  ].join('|')})`,
  'giu',
);

/** What isn't a doing: how somebody was, what they felt or knew, where they were, what they didn't do. */
export const NO_DOING = [
  String.raw`\p{L}+’t|am|was|were|be|been|have|had|do|did|can|could|will|would|should|get|got|go|went`,
  'think|thought|know|knew|want|wanted|need|needed|feel|felt|like|liked|love|loved|hope|hoped',
  'see|saw|hear|heard|mean|meant|expect|expected|prefer|preferred|trust|trusted|agree|agreed',
  'enjoy|enjoyed|learn|learned|learnt|believe|believed|understand|understood|appreciate|appreciated',
  'realised|realized|noticed|remember|remembered|guess|guessed|figured|worried|minded|cared',
  // ... nor what they said, which makes their part no bigger.
  'say|said|struggled|wait|waited|stay|stayed|stood|sat|come|came|arrived|leave|left',
  'not|never|and|or|to|of|in|on|at',
].join('|');

/** What they say they did themselves: "I tested", "I’d also built". */
export const DOING = new RegExp(
  String.raw`(?<!\p{L})I(?:’(?:ve|d)| had| have)?(?: (?:\p{L}+ly|also|then|just|even|still|once|only))* (?!(?:${NO_DOING})(?!\p{L}))(\p{L}+)`,
  'gu',
);

/** When or where it was, before who did it: "that night my manager fixed it". */
const OPENS = String.raw`(?:[Tt]hat|[Tt]his|[Ll]ast|[Oo]ne|[Oo]n|[Ii]n|[Aa]t|[Dd]uring|[Yy]esterday|[Ll]ater|[Ee]ventually|[Oo]nce|[Ff]irst|[Ff]inally)(?: (?!(?:I|we|they|he|she|it|and|or)(?!\p{L}))[\p{L}\p{N}’]+){0,3}`;
/** Someone other than them, or them with others, where a clause starts: "and my manager fixed it". */
const STARTS = String.raw`(?<=^|[.,;:!?–—\n]\s*|(?<!\p{L})(?:[Aa]nd|[Bb]ut|[Ss]o|[Tt]hen|[Bb]ecause|[Ww]hile|[Ww]hen|[Aa]s|that|where|[Aa]fter|[Bb]efore|[Uu]ntil|[Ii]f) |(?:^|[.,;:!?–—\n]\s*|(?<!\p{L})(?:[Aa]nd|[Bb]ut|[Ss]o) )${OPENS} )`;
const SOMEBODY = String.raw`(?:[Oo]ne of )?(?:[Mm]y|[Oo]ur|[Tt]he|[Aa]n?|[Aa]nother|[Hh]is|[Hh]er|[Tt]heir) (?:\p{L}+ ){0,2}?(?:${ROLE_WORDS}|${BOSS}|${COLLEAGUES}|${CUSTOMERS}|${CHILDREN}|team|crew|staff|company|others)s?`;
/** Not the last of some they told: "I asked the crew and my manager about it". */
const DOES = String.raw`(?! (?:and|or|about|to|for|then)(?!\p{L}))(?= \p{L})`;
const NAME = String.raw`(?!I(?!\p{L}))\p{Lu}\p{Ll}+`;
export const SOMEONE_DOES = new RegExp(
  // "I asked what they’d told him, and listened" goes on being about them.
  String.raw`(?<![\p{L}-])(?<!(?:what|how|why|whether|which|who) )(?:[Ww]e|[Tt]hey|[Hh]e|[Ss]he)(?![\p{L}-])|${STARTS}(?:(?:${SOMEBODY})${DOES}|(?<=\p{L} )${NAME}(?= \p{Ll}+ed(?!\p{L})))`,
  'u',
);
/** Them and somebody else, which is "we": "Sam and I tested it", "me and my mate". */
export const WITH_SOMEONE = new RegExp(
  String.raw`${STARTS}(?:(?:${SOMEBODY}|${NAME}) and (?:I|me|myself)|(?:I|[Mm]e|[Mm]yself) and (?:${SOMEBODY}|${NAME}))(?= \p{L})`,
  'gu',
);

/** Who they did it with, later in the clause: "with my manager", not "with my manager watching". */
export const ALONGSIDE = new RegExp(
  String.raw`^(?: and ${NEXT_DONE}(?!\p{L}))?(?:(?! (?:(?:and|but|so) (?:then )?(?:I|we|they|he|she|${NEXT_DONE})|then|because|while|when)(?!\p{L}))[^.,;:!?()–—\n])* (?:with|alongside) (${SOMEBODY}|${NAME}|them|him|her)(?![\p{L}’]| \p{L}+ing(?!\p{L}))`,
  'u',
);

/** Someone who has what a company makes, or likes it: "a big fan", "customers". */
const OF_THEIRS = String.raw`an? (?:\p{L}+ ){0,2}(?:fan|customer|user|member)|(?:\p{L}+ ){0,2}(?:fans|customers|users|members)`;
const OFTEN = '(?: (?:always|long|also|often|already|just|actually|personally|both|all))*';

/**
 * Where a draft says they've used, bought or followed something, with what comes after it. "I used
 * to think" is none.
 */
export const USED = new RegExp(
  String.raw`(?<!\p{L})(?:I|we)(?:(?:’ve|’d| have| had)?${OFTEN} (?:us(?:e|ed|ing)(?! to(?!\p{L}))|follow(?:ed|ing)?|bought|buy|admired?|been (?:using|following|${OF_THEIRS}))|(?:’m|’re| am| are| was| were)${OFTEN} (?:${OF_THEIRS}))(?!\p{L})([^.!?]*)`,
  'giu',
);
