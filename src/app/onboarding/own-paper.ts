import { DOT } from '../../lib/text';
import type { Profile } from '../../profiles/profile';
import { FILLED_BY_AI } from '../../resume/ai-fill';
import type { Unsure } from '../../resume/parse';
import { joined, whenOf } from '../profile/lines';

/*
 * What the person's own paper says (DESIGN.md section 7, "Setup on their own paper"): their profile
 * as one sheet, a line to each thing, the newest first. It's a picture of what's kept, so what
 * doesn't fit is counted and not left out without a word; what fillfree doubts is always on it.
 */

/** What a word on the paper is marked as: doubted, or the person's AI's and not checked yet. */
export type Mark = 'doubt' | 'added';

export interface PaperPart {
  text: string;
  mark?: Mark;
}

export interface PaperLine {
  /** Stays the same while what's on the line changes: "name", "experience.experience-0". */
  key: string;
  /** What kind of line it is, for its type: the name, a job's or school's, or words. */
  as: 'name' | 'title' | 'line' | 'small';
  /** Parts a comma or a dot stands between, each marked on its own. */
  parts: readonly PaperPart[];
  between?: string;
}

/** A part of the paper between two rules: who they are, their work, the rest. */
export type PaperBlock = readonly PaperLine[];

/** How many jobs and schools are shown before the rest are counted. */
const JOBS = 2;
const SCHOOLS = 2;
/** The most jobs shown, where more of them have something to check. */
const MOST_JOBS = 4;

/** The first `most` of a list, and any after them with something to check, up to `limit`. */
function shownOf<T extends { id: string }>(
  list: readonly T[],
  doubted: (each: T) => boolean,
  most: number,
  limit: number,
): readonly T[] {
  const picked = new Set(list.slice(0, most));
  for (const each of list) if (picked.size < limit && doubted(each)) picked.add(each);
  return list.filter((each) => picked.has(each));
}

/** A profile's lines on the paper, in parts; nothing where it holds nothing to show. */
export function paperOf(
  { contact, headline, summary, experience, education, skills, languages }: Profile,
  unsure: readonly Unsure[] = [],
): readonly PaperBlock[] {
  const markOf = (...fields: string[]): Pick<PaperPart, 'mark'> => {
    const found = unsure.find(({ field }) =>
      fields.some((each) => field === each || field.startsWith(`${each}.`)),
    );
    return found === undefined ? {} : { mark: found.reason === FILLED_BY_AI ? 'added' : 'doubt' };
  };
  /** A line of its parts with words; none where it has none. */
  const line = (
    key: string,
    as: PaperLine['as'],
    parts: readonly PaperPart[],
    between = ', ',
  ): PaperLine[] => {
    const said = parts.filter(({ text }) => text !== '');
    return said.length === 0 ? [] : [{ key, as, parts: said, between }];
  };
  const { city, region, country } = contact.location;
  const town = [city, region, country].find((each) => each !== '') ?? '';
  const who = [
    ...line('name', 'name', [{ text: contact.fullName, ...markOf('contact.fullName') }]),
    ...line('headline', 'line', [
      { text: headline, ...markOf('headline') },
      { text: town, ...markOf('contact.location') },
    ]),
    ...line(
      'contact',
      'small',
      [
        { text: contact.email, ...markOf('contact.email') },
        { text: contact.phone, ...markOf('contact.phone') },
      ],
      DOT,
    ),
    // Only where there's something in it to check: it's long, and its first words say little.
    ...(markOf('summary').mark === undefined
      ? []
      : line('summary', 'small', [{ text: summary, ...markOf('summary') }])),
  ];
  const jobs = shownOf(
    experience,
    ({ id }) => markOf(`experience.${id}`).mark !== undefined,
    JOBS,
    MOST_JOBS,
  );
  const moreJobs = experience.length - jobs.length;
  const work = [
    ...jobs.flatMap(({ id, company, title, start, end, current, highlights }, index) => {
      const field = `experience.${id}`;
      const named = markOf(`${field}.title`);
      return [
        ...line(`${field}.company`, 'title', [{ text: company || title, ...named }]),
        ...line(field, 'line', [
          { text: company === '' ? '' : title, ...named },
          { text: whenOf(start, end, current), ...markOf(`${field}.dates`) },
        ]),
        ...(index === 0 ? line(`${field}.first`, 'small', [{ text: highlights[0] ?? '' }]) : []),
      ];
    }),
    ...(moreJobs > 0
      ? line('more-jobs', 'small', [
          { text: `and ${String(moreJobs)} more ${moreJobs === 1 ? 'role' : 'roles'}` },
        ])
      : []),
  ];
  const schools = shownOf(
    education,
    ({ id }) => markOf(`education.${id}`).mark !== undefined,
    SCHOOLS,
    SCHOOLS + 1,
  );
  const rest = [
    ...schools.flatMap(({ id, institution, degree, field, start, end }) =>
      line(`education.${id}`, 'line', [
        {
          text: joined([joined([degree, field], ' '), institution], ', '),
          ...markOf(`education.${id}.degree`),
        },
        { text: whenOf(start, end), ...markOf(`education.${id}.dates`) },
      ]),
    ),
    ...line('skills', 'line', [
      { text: skills.map(({ name }) => name).join(', '), ...markOf('skills') },
    ]),
    ...line('languages', 'small', [{ text: languages.map(({ name }) => name).join(', ') }]),
  ];
  return [who, work, rest].filter((block) => block.length > 0);
}

/** A line's words, whole. */
export const wordsOf = ({ parts, between = ', ' }: PaperLine): string =>
  parts.map(({ text }) => text).join(between);

/** The lines a paper has before what's on it is known: about a resume's own. */
export const COMING: readonly (readonly { as: PaperLine['as']; width: string }[])[] = [
  [
    { as: 'name', width: '62%' },
    { as: 'line', width: '58%' },
    { as: 'small', width: '74%' },
  ],
  [
    { as: 'title', width: '48%' },
    { as: 'line', width: '82%' },
    { as: 'small', width: '92%' },
    { as: 'title', width: '34%' },
    { as: 'line', width: '70%' },
  ],
  [
    { as: 'line', width: '64%' },
    { as: 'line', width: '88%' },
  ],
];
