import type { Field, FieldKind } from '../page/snapshot/fields';

/*
 * Assessments, found in code (SPEC 2.4: "Assessments, take-home tasks, timed tests and recorded
 * video or audio answers: fillfree doesn't do them, and hands them to the person"): a field that
 * is one, by its words or the files it takes, and an action on the page that starts one. Found
 * with no AI, so nothing is sent to find one. Only the thing itself counts: a yes or no about a
 * take-home ("Are you happy to do a take-home task?") is the person's to answer as any question
 * is, and their own past work ("a technical challenge you faced", "a case study you're proud
 * of", a showreel) isn't a test.
 */

/**
 * The kinds SPEC 2.4 names: a test of what they know (a knowledge question, an aptitude or
 * personality test), a take-home task, a timed test, and an answer they record on video or audio.
 */
export const ASSESSMENTS = ['test', 'take-home', 'timed', 'recorded'] as const;
export type Assessment = (typeof ASSESSMENTS)[number];

/** The fields a person writes or uploads an answer into: a choice about a test isn't one. */
const ANSWERED_IN: ReadonlySet<FieldKind> = new Set([
  'text',
  'longText',
  'editable',
  'url',
  'file',
]);

/** A number of minutes or hours, in figures or words. */
const COUNT = String.raw`(?:\d+|one|two|three|four|five|ten|fifteen|twenty|thirty|forty[- ]five|sixty|ninety)`;

/**
 * Not the thing but what's around it: its results, its certificate, the stage it's at, the call
 * it's in, the platform it's on ("your aptitude test results", "our technical assessment process").
 */
const NOT_ITSELF = String.raw`(?!\s+(?:results?|scores?|certificates?|reports?|process(?:es)?|stages?|steps?|rounds?|days?|calls?|meetings?|interviews?|platforms?|sites?|websites?|tools?|experience|feedback|slots?)\b)`;

/** Not their own past work: "a design task you're proud of", "a coding challenge in your last job". */
const NOT_THEIRS = String.raw`(?!\s+(?:you|that you|which you|you've|in your)\b)`;

/** The thing itself, set by the employer: not what's around it, nor their own past work. */
const ITSELF = `${NOT_ITSELF}${NOT_THEIRS}`;

/**
 * Asked of them, at a sentence's start or put politely: "Record…", "Please record…", "Question 4:
 * calculate…", "Could you record yourself…".
 */
const NOW = String.raw`(?:(?:^|[.:;?!]\s*)(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?|\bplease\s+)`;

/**
 * A sentence about a later stage, which this field doesn't ask, named as one: "We may ask you to
 * record a video answer later", "You will have 10 minutes to present at interview". Never a bare
 * "may" or "later", which a test's own words use: "you may use a calculator".
 * Nor "you will be asked to", which is how a form says what it asks now.
 */
const LATER =
  /\b(?:(?:may|might|could)\s+(?:also\s+|later\s+)?(?:ask|invite|require)\s+you|(?:may|might|could)\s+(?:also\s+|later\s+)?be\s+(?:asked|invited|required)|later\s+(?:stages?|steps?|rounds?|on|in the process)|at a later (?:stage|date|point|time)|next (?:stage|step|round)|if (?:you are|you're) (?:shortlisted|invited|successful|selected)|at (?:the )?interview|in (?:the|an|your) interview)\b/u;

/**
 * A sentence that points at the test this field is in, so it's about this one though it names a
 * later stage too: "Your score on this timed test decides if you are invited to interview", "This
 * coding test is the next step after your CV".
 */
const THIS_ONE =
  /\bthis\s+(?:[\w-]+\s+){0,2}?(?:test|assessment|quiz|exercise|task|assignment|challenge|case study|brief|recording)\b/u;

/**
 * A question to them about a test, which is theirs to answer as any question is: "Do you have a
 * video recording of your talk?", "Would you be able to complete a take-home task this week?".
 * Not a request put politely, which asks for the thing itself: "Can you record a 1-minute video
 * introducing yourself?".
 */
const ABOUT_THEM =
  /^(?:(?:have|has|do|does|did|are|is|were|was)\s+you|(?:can|could|would|will)\s+you\s+be)\b/u;

/** Recorded on video or audio, asked now: "Record a short video", "Video introduction". */
const RECORDED: readonly RegExp[] = [
  String.raw`${NOW}record\s+(?:(?:a|an|your|one)\s+)?(?:(?:short|brief|quick)\s+|${COUNT}[- ](?:second|minute)\s+)?(?:video|audio|voice)\b`,
  String.raw`${NOW}record yourself\b`,
  String.raw`\b(?:${COUNT}[- ](?:second|minute)\s+)?(?:video|audio|voice|recorded)\s+(?:answers?|responses?|introduction|intro|cover letter|pitch)\b${NOT_THEIRS}`,
  String.raw`\bvoice\s+(?:note|memo)\b`,
  String.raw`\b(?:video|audio)\b[^.?!]{0,40}\b(?:introduc(?:e|ing) yourself|telling us (?:why|about|how)|answering (?:the|this|these|our|each))\b`,
].map((each) => new RegExp(each, 'u'));

/**
 * Timed, the limit a test's or an answer's: "a timed test", "a 30-minute
 * assessment", "you'll have 45 minutes to complete this section". Not "a time you worked to a
 * tight time limit", nor a form's closing time.
 */
const TIMED: readonly RegExp[] = [
  String.raw`\btimed\s+(?:test|assessment|quiz|exercise|challenge|task|questions?)\b${ITSELF}`,
  String.raw`\b${COUNT}[- ](?:minute|min|hour)s?\s+(?:test|assessment|quiz|exercise|challenge|task|assignment)\b${ITSELF}`,
  String.raw`\byou(?:'ll|\s+will)?\s+have\s+${COUNT}\s+(?:minutes|mins|hours?)\s+to\s+(?:complete|answer|finish)\s+(?:this|the|each|all)\b`,
  String.raw`\b(?:the\s+)?timer\s+(?:starts|will start|begins)\b`,
  String.raw`\b(?:this|the)\s+(?:test|assessment|quiz|section|question)s?\s+(?:has|have|is under)\s+a\s+time limit\b`,
  String.raw`\btime limit\s+(?:of|for)\s+(?:this|the|each)\s+(?:test|assessment|quiz|section|question|answer)\b`,
  String.raw`\b(?:assessment|test|quiz)\s+is\s+timed\b`,
].map((each) => new RegExp(each, 'u'));

/** How big a task is said to be, before its name: "the short coding exercise", "a two-hour". */
const SIZE = String.raw`(?:(?:short|small|brief|[\w]+-hour)\s+)?`;

/**
 * A take-home task, the employer's own: a take-home task, not take-home pay, their last one, or
 * take-home tasks in general; the coding or design exercise, not a challenge they faced; the case
 * study to complete, not one of theirs; the brief to upload, not their test results or certificate.
 */
const TAKE_HOME: readonly RegExp[] = [
  String.raw`(?<!\b(?:your|my|their)\s+(?:last|previous|past|own|recent)\s+)\btake[- ]home\s+(?:task|test|assignment|exercise|challenge|project|assessment|brief)\b${ITSELF}`,
  String.raw`\b(?:the|this|our|your|attached|following|below)\s+${SIZE}(?:coding|programming)\s+(?:exercise|task|assignment|challenge)\b${ITSELF}`,
  String.raw`\b(?:the|this|our|your|attached|following|below)\s+${SIZE}(?:technical|design|writing|data|analytics|sql)\s+(?:exercise|task|assignment)\b${ITSELF}`,
  String.raw`\b(?:complete|upload|attach|submit|download)\s+(?:the|this|our)\s+(?:(?:attached|following)\s+)?(?:assignment|exercise|brief|case study|coding challenge)\b`,
  String.raw`\bupload your completed (?:assignment|exercise|task|brief|case study)\b`,
  String.raw`\b(?:your|the)\s+(?:solution|answers?)\s+to\s+(?:the|this|our)\s+(?:assignment|exercise|brief|case study|take[- ]home)\b`,
  String.raw`\b(?:the|this|our)\s+case study\s+(?:below|above|attached)\b`,
].map((each) => new RegExp(each, 'u'));

/** A file or link asked for by the task's name alone: "Assignment", "Solution". */
const TASK_NAMED = /^(?:assignment|exercise|solution)s?$/u;

/**
 * Things only a technical question names, the cue a knowledge test needs: "a rate limiter", "a
 * thread", "TCP". Not words a question about people uses too: a process, a system, a service, a
 * list, a model, a function or a method (a team's, a way of working), a class.
 */
const TECH = String.raw`(?:apis?|databases?|schemas?|caches?|algorithms?|threads?|mutex(?:es)?|semaphores?|stacks?|heaps?|arrays?|linked lists?|hash (?:maps?|tables?)|binary (?:search )?trees?|indexes|endpoints?|tcp|udp|https?|graphql|sql|nosql|compilers?|parsers?|pointers?|load balancers?|rate limiters?|url shorteners?|data models?|data pipelines?|microservices?|memory leaks?|race conditions?|deadlocks?|sockets?|recursion|regex|regular expressions?|distributed systems?|key[- ]value stores?|message queues?|web crawlers?)`;

/** Not a team or a way of working named for a technical thing: "the API team". */
const NOT_PEOPLE = String.raw`(?!\s+(?:teams?|functions?|departments?|groups?|roadmaps?|strateg(?:y|ies)|culture|practices?|people|hiring)\b)`;

/** What a sum or a puzzle's complexity is asked of: "binary search", "this loop", "a cache". */
const COMPUTED = String.raw`(?:[\w-]+\s+){0,2}?(?:search|sort|algorithm|loop|function|insertion|lookup|${TECH})\b`;

/**
 * A test of what they know, in a question's own words, each with a cue that it's technical, a
 * puzzle's or a test's: "How would you design a rate limiter?", "Write a function that…", "What is
 * the output of the following code?", "Technical question 2". Not a question about them or the
 * employer in the same shape: "How would you solve a conflict between two
 * colleagues?", "What is the difference between a manager and a leader?", "How did you solve this
 * problem?", "What attracts you to this function?", "What is the output you're proudest of?",
 * "Calculate your expected start date", "Do you have any coding questions for us?".
 */
const KNOWLEDGE: readonly RegExp[] = [
  String.raw`\bhow would you (?:design|implement|architect|build|debug|optimi[sz]e|refactor|test|scale)\s+(?:a|an|the)\s+(?:[\w-]+\s+){0,3}?${TECH}\b${NOT_PEOPLE}`,
  String.raw`\bhow would you (?:estimate|calculate)\s+(?:the number of|how many)\b`,
  String.raw`\bdifferences?\s+between\b[^.?!]{0,40}?\b${TECH}\b${NOT_PEOPLE}`,
  String.raw`${NOW}write\s+(?:a|an|some)\s+(?:function|program|script|method|class|regex|regular expression|sql query|unit test|test case)\b`,
  String.raw`\bwhat\s+(?:is|will be|would be)\s+the\s+output\s+of\s+(?:the following|this|the)\s+(?:code|snippet|program|function|query|expression|script|loop)\b`,
  String.raw`\b(?:(?:time|space)\s+complexity|big[- ]o)\s+of\s+${COMPUTED}`,
  String.raw`\bthe result of (?:the following|this) (?:code|query|expression|snippet|program)\b`,
  String.raw`(?:^|[.:]\s*)(?:solve|calculate|compute)\s+(?:the following|this|how many|for\s+[a-z]\b|the (?:total|sum|number|value|area|probability|average|percentage|cost))\b`,
  String.raw`\b(?:the following|this)\s+(?:code|snippet|sql|puzzle)\b(?!\s+of\b)`,
  String.raw`\bthe following (?:query|function)\b`,
  String.raw`\bthis function\s+(?:returns?|does|outputs?|prints?)\b`,
  String.raw`\b(?:coding|programming|technical|logic|maths?|aptitude|reasoning|cognitive)\s+question\s*(?:\d|:)`,
  String.raw`\b(?:coding|programming|aptitude|logic|maths?|numerical|verbal reasoning|reasoning|cognitive|technical|knowledge|personality)\s+(?:test|quiz|assessment)\b${ITSELF}`,
].map((each) => new RegExp(each, 'u'));

/**
 * A test named around a question, as a section's heading ("Technical assessment", "Aptitude
 * test"): its open answers are the test's. Not "Technical questions", which can hold a link to
 * their profile.
 */
const TEST_NAMED = new RegExp(
  String.raw`\b(?:coding|programming|technical|knowledge|aptitude|logic|numerical|verbal|reasoning|personality|cognitive|skills?)\s+(?:test|quiz|assessment)\b${ITSELF}`,
  'u',
);

/** The fields a test's own answers are written in: not a link or a file it holds. */
const WRITTEN_IN: ReadonlySet<FieldKind> = new Set(['text', 'longText', 'editable']);

/** Audio and video files, by their type or their ending. */
const MEDIA =
  /^(?:(?:audio|video)\/[\w.+*-]+|\.(?:mp4|mov|webm|avi|mkv|m4v|wmv|mp3|m4a|wav|ogg|oga|aac|flac|wma))$/u;

/** Words as code reads them: lower case, straight quotes, one space, no mark at the end. */
const plain = (words: string) =>
  words
    .toLowerCase()
    .replace(/[‘’]/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[\s:*]+$/u, '');

const any = (wordings: readonly RegExp[], words: string) =>
  wordings.some((wording) => wording.test(words));

/**
 * What some words ask of the field now, as code reads them: each sentence but one about a later
 * stage, unless it points at this test too, and a question to them about a test.
 */
const askedNow = (words: string) =>
  plain(words)
    .split(/(?<=[.!?;])\s+/u)
    .filter(
      (sentence) =>
        !(LATER.test(sentence) && !THIS_ONE.test(sentence)) && !ABOUT_THEM.test(sentence),
    )
    .join(' ');

/** A file input that takes audio or video and nothing else: "video/*", ".mp4,.mov". */
function takesOnlyMedia(accept: string | undefined): boolean {
  const types = (accept ?? '')
    .split(',')
    .map((type) => type.trim().toLowerCase())
    .filter((type) => type !== '');
  return types.length > 0 && types.every((type) => MEDIA.test(type));
}

/**
 * The assessment a field is, where it is one: by its own words, its group's heading and its hint,
 * each read for what it asks now, so a section "Take-home task" holds the link to their solution,
 * and a hint saying they may record a video later asks nothing of a phone number. A test of what
 * they know is read from the question alone, and a test's name around it counts only for the
 * answers written in it, so a section called "Technical assessment" doesn't make its link to
 * their profile one.
 */
export function assessmentIn(
  field: Pick<Field, 'kind' | 'label' | 'group' | 'hint' | 'limits'>,
): Assessment | undefined {
  if (!ANSWERED_IN.has(field.kind)) return undefined;
  if (field.kind === 'file' && takesOnlyMedia(field.limits.accept)) return 'recorded';
  const label = plain(field.label);
  const parts = [field.label, field.group, field.hint].map(askedNow);
  const said = (wordings: readonly RegExp[]) => parts.some((words) => any(wordings, words));
  if (said(RECORDED)) return 'recorded';
  if (said(TIMED)) return 'timed';
  if (said(TAKE_HOME)) return 'take-home';
  if ((field.kind === 'file' || field.kind === 'url') && TASK_NAMED.test(label)) {
    return 'take-home';
  }
  if (any(KNOWLEDGE, label)) return 'test';
  return WRITTEN_IN.has(field.kind) && said([TEST_NAMED]) ? 'test' : undefined;
}

/** A button or a link that starts one: "Start the test", "Begin assessment", "Record". */
const STARTS = new RegExp(
  String.raw`^(?:start|begin|launch|open|take|go to|continue to)\s+(?:the\s+|your\s+|my\s+|this\s+)?(?:[\w-]+\s+){0,2}?(?:test|assessment|quiz|exercise|challenge|assignment)\b${NOT_ITSELF}`,
  'u',
);
/** The whole of a label that records: "Record", "Start recording", "Record your answer". */
const RECORDS =
  /^(?:(?:start|begin)\s+recording|record(?:\s+(?:(?:a|an|your|my)\s+)?(?:video|audio|answer|response|yourself)(?:\s+(?:answer|response))?)?)$/u;
const TIMER = /^(?:start|begin)\s+(?:the\s+)?timer\b/u;
/** An action that puts it off: "Take the assessment later", "Do it another time". */
const PUT_OFF = /\b(?:later|another time)\b/u;

/**
 * The assessment an action on the page starts, where it starts one, by its words: never pressed
 * by fillfree, as what it opens is the person's to do.
 */
export function assessmentStartedBy(label: string): Assessment | undefined {
  const words = plain(label);
  // "Take the assessment later" puts it off.
  if (PUT_OFF.test(words)) return undefined;
  if (RECORDS.test(words)) return 'recorded';
  if (TIMER.test(words) || (STARTS.test(words) && any(TIMED, words))) return 'timed';
  if (STARTS.test(words)) return any(TAKE_HOME, words) ? 'take-home' : 'test';
  return undefined;
}
