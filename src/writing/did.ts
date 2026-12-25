/*
 * What someone did, as a resume's line or a story's fact says it: "Cut drop-off in checkout by
 * 18%", "led 4 people". One that starts with a verb in the past can follow "I" as it is; any other
 * ("Responsible for the rota", "two engines down", "Plan routes") can't be said so by code.
 */

/** Verbs in the past that don't end in "-ed", as a line of a resume starts. */
const PAST = new Set(
  [
    'ran led took made built won cut grew got brought found gave went wrote sold kept met began',
    'chose caught taught fought broke drove rose lost paid sent told became did held saw hit beat',
    'set put read oversaw drew bought spoke spent flew shot swept dealt rebuilt rewrote redrew',
    'undertook overcame withdrew sought spun stood upheld fed bound rode sang swam laid',
  ]
    .join(' ')
    .split(' '),
);

/**
 * Words in "-ed" that say how someone is, or what was done to them, and so aren't what they did:
 * "Experienced deck officer", "Promoted to senior", "Tasked with the rota".
 */
const NOT_THEIRS = new Set(
  [
    'experienced skilled qualified licensed certified seasoned motivated dedicated talented based',
    'detailed interested excited accomplished committed focused organised organized oriented',
    'educated advanced varied limited related combined promoted awarded selected recognised',
    'recognized nominated appointed elected tasked assigned entrusted invited named seconded',
    'commended employed contracted involved embed need speed feed seed hundred',
  ]
    .join(' ')
    .split(' '),
);

/** Words that make these something done to them, where one comes next: "Hired to run the desk". */
const DONE_TO = /^(?:hired|trained|asked|chosen|required|expected|used) (?:to|as|by|into|in|on)\b/u;

/**
 * A line as it follows "I", where it starts with what they did, an adverb before it or not: "cut
 * drop-off in checkout by 18%", "successfully moved 40 people". Nothing where it doesn't.
 */
export function didIn(line: string): string | undefined {
  const said = line.trim().replace(/^I\s+/u, '');
  const words = said.toLowerCase().split(/\s+/u);
  const [first = '', second = ''] = words;
  const verb = /^\p{L}+ly$/u.test(first) ? second : first;
  const past = PAST.has(verb) || (/^[\p{L}-]{2,}ed$/u.test(verb) && !NOT_THEIRS.has(verb));
  if (!past || words.length < 2 || DONE_TO.test(words.join(' '))) return undefined;
  return `${said.charAt(0).toLowerCase()}${said.slice(1)}`;
}
