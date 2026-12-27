import type { ProfileTopic, Topic } from '../../engine/classify';
import type { LogEntry } from '../../ui/components/ActivityLog';
import { quoted } from '../panel/run-words';

/**
 * A field fillfree filled: what it asked, where the answer came from, and when; and for one an undo
 * can empty, its ID, so the log loses it as it goes.
 */
export type Filled = { topic: Topic; at: Date; id?: string } &
  /** From the profile or a saved answer; "file" is the resume itself, attached. */
  (
    | {
        from: 'profile' | 'saved' | 'file' | 'job';
        /** The choice taken, in the list's words, where a form's list doesn't have their school. */
        other?: string;
      }
    /**
     * The person's own answer to a card in the panel, with the question as the form words it;
     * `ticked` where the answer was a box ticked, which the log says in that word.
     */
    | { from: 'person'; asked: string; ticked?: true }
    /**
     * A whole job or school, put into a form that takes them one at a time: which, and its parts to
     * look at, in the form's words. It's no field of the form now.
     */
    | { from: 'added'; words: string; check: readonly string[] }
  );

/** The profile's fields that are words: the resume and the cover letter are files, told apart. */
type Detail = Exclude<ProfileTopic, 'resume' | 'cover-letter'> | 'years';

/**
 * What a field from the profile is, in the log's words, and the group it's told with: a name's
 * parts are one name, and ways to reach them, where they live, their links, their role and their
 * education each share a line. Every one is named, so a new profile topic doesn't build until it
 * has its words here.
 */
const THING: Record<Detail, [group: string, words: string]> = {
  'first-name': ['name', 'name'],
  'last-name': ['name', 'name'],
  'full-name': ['name', 'name'],
  email: ['reach', 'email'],
  phone: ['reach', 'phone'],
  'phone-code': ['reach', 'phone’s country code'],
  location: ['place', 'location'],
  city: ['place', 'city'],
  region: ['place', 'region'],
  country: ['place', 'country'],
  'postal-code': ['place', 'postcode'],
  address: ['place', 'address'],
  linkedin: ['links', 'LinkedIn'],
  github: ['links', 'GitHub'],
  portfolio: ['links', 'portfolio'],
  website: ['links', 'website'],
  'current-company': ['role', 'company'],
  'current-title': ['role', 'job title'],
  'latest-company': ['role', 'company'],
  'latest-title': ['role', 'job title'],
  school: ['education', 'school'],
  degree: ['education', 'degree'],
  'field-of-study': ['education', 'field of study'],
  'graduation-date': ['education', 'graduation date'],
  'work-history': ['history', 'work history'],
  'education-history': ['history', 'education'],
  // Counted from the resume's dates.
  years: ['years', 'years of experience'],
};

/**
 * What a saved answer was about, as the log names the answer: "your saved sponsorship answer".
 * Named before "answer", not after it ("your saved answer on sponsorship"), which is three
 * letters longer: in the practice panel, folded to one line beside "Show all", that line fit
 * with under a pixel to spare in light and broke in dark, taking the card's room.
 */
const ABOUT: Partial<Record<Topic, string>> = {
  'work-authorization': 'right-to-work',
  'visa-sponsorship': 'sponsorship',
  salary: 'salary',
  relocation: 'relocation',
  'start-date': 'start date',
  gender: 'gender',
  transgender: 'transgender experience',
  ethnicity: 'ethnicity',
  'sexual-orientation': 'sexual orientation',
  lgbtq: 'LGBTQ+',
  religion: 'religion',
  pronouns: 'pronouns',
  disability: 'disability',
  'veteran-status': 'veteran status',
};

/** "Used your saved sponsorship answer", or "Used a saved answer" for one with no name here. */
const savedWords = (topic: Topic): string => {
  const about = ABOUT[topic];
  return about === undefined ? 'Used a saved answer' : `Used your saved ${about} answer`;
};

/** "email", "email and phone", "city, region and country". */
const listed = (words: readonly string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${String(words.at(-1))}`;

/**
 * The side panel's log of a run, as it goes (SPEC 4.1's big moment: "the log narrates"): the fields
 * from the profile a group at a time ("Filled your email and phone"), a name's parts as one name,
 * each saved answer on its own line ("Used your saved sponsorship answer"), and the resume's file
 * on its own with the paperclip ("Attached your resume"). A job a form takes whole is a line of
 * its own too ("Added Deckhand, Ystad Ferries"). The newest line grows as the next field
 * of its group fills, so the log keeps pace with the form.
 */
export function narrate(filled: readonly Filled[], time: (at: Date) => string): LogEntry[] {
  const lines: {
    group?: string;
    words: string[];
    text?: string;
    detail?: string;
    file?: true;
    at: Date;
  }[] = [];
  for (const each of filled) {
    const { topic, from, at } = each;
    if (each.from === 'added') {
      const check = each.check.map((label) => `“${quoted(label)}”`);
      const detail = check.length === 0 ? {} : { detail: `Check ${listed(check)}.` };
      lines.push({ words: [], text: `Added ${each.words}`, ...detail, at });
      continue;
    }
    if (each.from === 'person') {
      const did = each.ticked === true ? 'Ticked' : 'Filled in';
      lines.push({ words: [], text: `${did} “${quoted(each.asked)}”`, at });
      continue;
    }
    if (from === 'file') {
      // The two files a form asks for: the resume, and a cover letter chosen on its card.
      const what = topic === 'cover-letter' ? 'cover letter' : 'resume';
      lines.push({ words: [], text: `Attached your ${what}`, file: true, at });
      continue;
    }
    if (from === 'saved') {
      lines.push({ words: [], text: savedWords(topic), at });
      continue;
    }
    if (from === 'job') {
      lines.push({ words: [], text: 'Said where you found the job', at });
      continue;
    }
    if (each.other !== undefined) {
      const text = `Chose “${each.other}”, as your school isn’t in the list`;
      lines.push({ words: [], text, at });
      continue;
    }
    if (topic === 'worked-here') {
      // From the companies on their resumes: a yes or a no.
      lines.push({ words: [], text: 'Said if you’ve worked there before', at });
      continue;
    }
    const [group, words] = topic in THING ? THING[topic as Detail] : ['other', 'details'];
    const last = lines.at(-1);
    if (last?.group !== group) {
      lines.push({ group, words: [words], at });
      continue;
    }
    if (!last.words.includes(words)) last.words.push(words);
    last.at = at;
  }
  return lines.map(({ words, text, detail, file, at }, index) => ({
    id: String(index),
    icon: file === true ? 'attached' : 'done',
    text: text ?? `Filled your ${listed(words)}`,
    ...(detail === undefined ? {} : { detail }),
    time: time(at),
  }));
}
