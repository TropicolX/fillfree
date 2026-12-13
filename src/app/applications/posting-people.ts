import { Contact } from '../../tracker/record';

/*
 * The people a posting names to reach (DESIGN 7, "Finding who's hiring"): each address in its
 * words that's a person's, not a team's shared inbox, with the name the posting writes beside it;
 * and on a Hacker News post, who posted it. Only what's written: no address is made up from a
 * name, and a name with no address isn't offered.
 */

/** Someone a posting names, as they'd be kept as a contact. */
export type Found = Omit<Contact, 'id'>;

/** The most people offered from one posting. */
export const MOST_FOUND = 10;

const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gu;

/** Words of an address before its @ that say a team reads it, not one person. */
const SHARED_WORDS = [
  'jobs?',
  'careers?',
  'hiring',
  'hire',
  'recruit\\w*',
  'talent\\w*',
  'hr',
  'people',
  'apply',
  'applications?',
  'applicants?',
  'candidates?',
  'interviews?',
  'resumes?',
  'cv',
  'work',
  'join\\w*',
  'team',
  'info',
  'hello',
  'hi',
  'hey',
  'contact',
  'support',
  'help',
  'admin',
  'office',
  'founders',
  'privacy',
  'legal',
  'compliance',
  'security',
  'dpo',
  'data\\w*',
  'press',
  'sales',
  'marketing',
  'benefits',
  'disability',
  'accessib\\w*',
  'accommodat\\w*',
  'eeo\\w*',
  'noreply',
  'no',
  'reply',
];
const SHARED_WORD = new RegExp(`^(?:${SHARED_WORDS.join('|')})$`, 'iu');
/** Words a shared inbox's name is made of, written together ("recruitingaccommodations"). */
const SHARED_PART = /accommodat|recruit|talent|career|privacy|accessib|benefit|hiring|applicant/iu;

/** Whether an address goes to a team's shared inbox, by the words before its @. */
export function isShared(address: string): boolean {
  const local = address.slice(0, address.indexOf('@'));
  return SHARED_PART.test(local) || local.split(/[._+-]/u).some((word) => SHARED_WORD.test(word));
}

/** A word of a name as a posting writes one: a capital, then small letters ("Ama", "O’Neil"). */
const WORD = String.raw`\p{Lu}\p{Ll}*(?:['’-]\p{Lu}?\p{Ll}+)*`;
/** "Ama Mensah (ama@…", "Ama Mensah: ama@…", "Ama Mensah - ama@…", "Ama Mensah, ama@…". */
const NAMED_BEFORE = new RegExp(
  String.raw`(${WORD}(?:\s+${WORD}){1,2})\s*(?:[(<:,–—-]|\bat\b)?\s*$`,
  'u',
);
/** "email Ama at ama@…", "reach out to Ama Mensah at ama@…": the ask's verb, either case. */
const ASKED = new RegExp(
  String.raw`(?:^|\s)(?:[Ee]-?mail|[Cc]ontact|[Rr]each out to|[Ww]rite to|[Mm]essage|[Pp]ing)` +
    String.raw`\s+(${WORD}(?:\s+${WORD}){0,2})\s+(?:at|on|via)\s*:?\s*$`,
  'u',
);
/** Words that start a sentence, say what a job or team is, or name a site's page, never a name. */
const NOT_A_NAME = new RegExp(
  `^(?:${[
    'e-?mail',
    'contact',
    'please',
    'send',
    'apply',
    'questions?',
    'reach',
    'write',
    'message',
    'ping',
    'the',
    'our',
    'we',
    'you',
    'us',
    'me',
    'or',
    'and',
    'to',
    'at',
    'by',
    'via',
    'hiring',
    'recruit\\w*',
    'talent',
    'people',
    'team',
    'jobs?',
    'careers?',
    'resume',
    'interested',
    'senior',
    'staff',
    'principal',
    'junior',
    'lead',
    'head',
    'manager',
    'director',
    'engineer\\w*',
    'founder',
    'co-founder',
    'remote',
    'onsite',
    'hybrid',
    'full-time',
    'part-time',
    'contract',
    'visa',
    'salary',
    'equity',
    'meet',
    'read',
    'more',
    'about',
    'privacy',
    'policy',
    'terms',
    'blog',
    'news',
    'home',
    'menu',
    'learn',
    'view',
    'see',
    'open',
    'roles',
    'company',
    'products?',
    'platform',
    'solutions',
    'customers',
    'pricing',
    'resources',
    'docs',
    'support',
    'log',
    'sign',
    'get',
    'started',
    'book',
    'demo',
    'request',
    'watch',
    'follow',
  ].join('|')})$`,
  'iu',
);
const WHOLE_WORD = new RegExp(`^${WORD}$`, 'u');

/** Whether words are a person's name as a page sets one out: two or three words of a name. */
export function isName(words: string): boolean {
  const said = words.trim().split(/\s+/u);
  return (
    said.length >= 2 &&
    said.length <= 3 &&
    said.every((word) => WHOLE_WORD.test(word) && !NOT_A_NAME.test(word))
  );
}

/** The name written just before an address, where one is. */
function nameBefore(text: string): string | undefined {
  const tail = text.slice(-80);
  const asked = ASKED.exec(tail)?.[1];
  const said = asked ?? NAMED_BEFORE.exec(tail)?.[1];
  if (said === undefined) return undefined;
  const words = said.split(/\s+/u);
  // Leading words such as "Contact" or "Hiring" go; what's left must still be a name, of two
  // words at the least where no ask ("email Ama at") says it's one.
  while (words.length > 0 && NOT_A_NAME.test(words[0] ?? '')) words.shift();
  if (words.some((word) => NOT_A_NAME.test(word))) return undefined;
  if (words.length < (asked === undefined ? 2 : 1)) return undefined;
  return words.join(' ');
}

/** Addresses written to keep robots off, "ama [at] studio [dot] com", as they're meant. */
const written = (line: string) =>
  line.replace(/\s*[[(]\s*at\s*[\])]\s*/giu, '@').replace(/\s*[[(]\s*dot\s*[\])]\s*/giu, '.');

const Kept = Contact.omit({ id: true });

/**
 * The people a posting's lines name with an address of their own, each once, in order: only
 * those a contact can keep as written.
 */
export function peopleIn(lines: readonly string[]): Found[] {
  const found = new Map<string, Found>();
  for (const line of lines.map(written)) {
    for (const match of line.matchAll(ADDRESS)) {
      const email = match[0];
      const key = email.toLowerCase();
      if (isShared(email) || found.has(key)) continue;
      const kept = Kept.safeParse({ name: nameBefore(line.slice(0, match.index)) ?? email, email });
      if (kept.success) found.set(key, kept.data);
    }
  }
  return [...found.values()].slice(0, MOST_FOUND);
}

/** Who posted a job on Hacker News, by their name there, with their profile as their page. */
export const posterOn = (by: string): Found => ({
  name: by,
  role: 'Posted the job on Hacker News',
  link: `https://news.ycombinator.com/user?id=${encodeURIComponent(by)}`,
});

/** Those found who aren't contacts already: by the same address or page, case aside. */
export function notYetContacts(found: readonly Found[], contacts: readonly Contact[]): Found[] {
  const kept = new Set(
    contacts.flatMap(({ email, link }) =>
      [email, link].flatMap((each) => (each === undefined ? [] : [each.toLowerCase()])),
    ),
  );
  return found.filter(({ email, link }) =>
    [email, link].every((each) => each === undefined || !kept.has(each.toLowerCase())),
  );
}
