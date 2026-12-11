import type { Profile } from '../profiles/profile';
import type { Block, Paragraph } from './flow';
import type { Face } from './fonts';
import type { Run } from './lines';
import { paperFor, type Layout } from './pages';
import { contactOf, dateOf, datesOf, webAddress } from './resume';

/*
 * Plain, the first resume template: one column, Inter in two weights, a hairline under each
 * section's heading, and nothing an ATS can't read. Its measures are in points.
 */

/** The faces a resume is set in. */
export interface Faces {
  readonly regular: Face;
  readonly bold: Face;
}

/** A resume as a template sets it: its pages' layout, and the blocks of each of its flows. */
export interface SetResume {
  readonly layout: Layout;
  readonly flows: Readonly<Record<string, readonly Block[]>>;
}

/** A kind of text's size, and the leading its lines are set on. */
interface Type {
  readonly size: number;
  readonly leading: number;
}

const TYPE = {
  name: { size: 24, leading: 30 },
  headline: { size: 11.5, leading: 16 },
  contact: { size: 9.5, leading: 14 },
  heading: { size: 12, leading: 17 },
  entry: { size: 10.5, leading: 15 },
  small: { size: 9.5, leading: 13 },
  body: { size: 10, leading: 14 },
} as const satisfies Record<string, Type>;

const SIDES = 54;
const ENDS = 50;
const BULLET = '\u2022';

/** An entry's parts: its first line's start and dates, then what's under it. */
interface Entry {
  readonly start: readonly Run[];
  readonly dates: string;
  readonly under?: string;
  readonly summary?: string;
  readonly highlights?: readonly string[];
}

/** `profile` set as Plain sets it, in `faces`. */
export function plain(profile: Profile, { regular, bold }: Faces): SetResume {
  const run = (text: string, face: Face, { size }: Type, link?: string): Run =>
    link === undefined ? { text, face, size } : { text, face, size, link };
  const line = (runs: Run[], { leading }: Type, keepWithNext = false): Paragraph => ({
    kind: 'paragraph',
    runs,
    leading,
    keepWithNext,
  });
  const space = (height: number): Block => ({ kind: 'space', height });

  const section = (name: string, body: readonly Block[]): Block[] =>
    body.length === 0
      ? []
      : [
          space(18),
          line([run(name, bold, TYPE.heading)], TYPE.heading, true),
          space(2),
          { kind: 'rule', thickness: 0.6, keepWithNext: true },
          space(7),
          ...body,
        ];

  const entry = ({ start, dates, under = '', summary = '', highlights = [] }: Entry): Block[] => {
    const below: Block[] = [
      ...(summary === '' ? [] : [line([run(summary, regular, TYPE.body)], TYPE.body)]),
      ...highlights.map((highlight): Block => ({
        ...line([run(highlight, regular, TYPE.body)], TYPE.body),
        inset: 12,
        marker: [run(BULLET, regular, TYPE.body)],
      })),
    ];
    const kept = under !== '' || below.length > 0;
    return [
      {
        kind: 'ends',
        start,
        end: dates === '' ? [] : [run(dates, regular, TYPE.entry)],
        leading: TYPE.entry.leading,
        keepWithNext: kept,
      },
      ...(under === ''
        ? []
        : [line([run(under, regular, TYPE.small)], TYPE.small, below.length > 0)]),
      ...(below.length === 0 ? [] : [space(3), ...below]),
    ];
  };
  const entries = (list: readonly Entry[]): Block[] =>
    list.flatMap((each, at) => (at === 0 ? entry(each) : [space(10), ...entry(each)]));

  /** A bold name, and ", " and the rest in regular where there's a rest. */
  const named = (name: string, rest: string, link?: string): Run[] => {
    const [first, second] = name === '' ? [rest, ''] : [name, rest];
    return [
      run(first, bold, TYPE.entry, link),
      ...(second === '' ? [] : [run(`, ${second}`, regular, TYPE.entry)]),
    ];
  };

  const { contact } = profile;
  const pieces = contactOf(profile);
  const header: Block[] = [
    ...(contact.fullName === '' ? [] : [line([run(contact.fullName, bold, TYPE.name)], TYPE.name)]),
    ...(profile.headline === ''
      ? []
      : [line([run(profile.headline, regular, TYPE.headline)], TYPE.headline)]),
    ...(pieces.length === 0
      ? []
      : [
          space(4),
          line(
            pieces.flatMap(({ text, link }, at) => [
              ...(at === 0 ? [] : [run(' \u00B7 ', regular, TYPE.contact)]),
              run(text, regular, TYPE.contact, link),
            ]),
            TYPE.contact,
          ),
        ]),
  ];

  const categories = new Map<string, string[]>();
  for (const { name, category } of profile.skills) {
    categories.set(category, [...(categories.get(category) ?? []), name]);
  }
  const uncategorised = categories.get('') ?? [];
  categories.delete('');

  const main: Block[] = [
    ...header,
    ...section(
      'Summary',
      profile.summary === '' ? [] : [line([run(profile.summary, regular, TYPE.body)], TYPE.body)],
    ),
    ...section(
      'Experience',
      entries(
        profile.experience.map((role) => ({
          start: named(role.title, role.company),
          dates: datesOf(role),
          under: role.location,
          summary: role.summary,
          highlights: role.highlights,
        })),
      ),
    ),
    ...section(
      'Education',
      entries(
        profile.education.map((school) => ({
          start: named(
            [school.degree, school.field].filter((part) => part !== '').join(', '),
            school.institution,
          ),
          dates: datesOf(school),
          under: school.grade,
          highlights: school.highlights,
        })),
      ),
    ),
    ...section('Skills', [
      ...[...categories].map(([category, names]) =>
        line(
          [run(`${category}: `, bold, TYPE.body), run(names.join(', '), regular, TYPE.body)],
          TYPE.body,
        ),
      ),
      ...(uncategorised.length === 0
        ? []
        : [line([run(uncategorised.join(', '), regular, TYPE.body)], TYPE.body)]),
    ]),
    ...section(
      'Projects',
      entries(
        profile.projects.map((project) => ({
          start: named(project.name, '', project.url === '' ? undefined : webAddress(project.url)),
          dates: datesOf(project),
          summary: project.summary,
          highlights: project.highlights,
        })),
      ),
    ),
    ...section(
      'Certificates',
      profile.certifications.map((certificate): Block => ({
        kind: 'ends',
        start: named(
          certificate.name,
          certificate.issuer,
          certificate.url === '' ? undefined : webAddress(certificate.url),
        ),
        end: certificate.date === null ? [] : [run(dateOf(certificate.date), regular, TYPE.entry)],
        leading: TYPE.entry.leading,
      })),
    ),
    ...section(
      'Languages',
      profile.languages.length === 0
        ? []
        : [
            line(
              [
                run(
                  profile.languages
                    .map(({ name, proficiency }) =>
                      proficiency === '' ? name : `${name} (${proficiency})`,
                    )
                    .join(', '),
                  regular,
                  TYPE.body,
                ),
              ],
              TYPE.body,
            ),
          ],
    ),
  ];

  const paper = paperFor(profile);
  const frame = {
    x: SIDES,
    y: ENDS,
    width: paper.width - 2 * SIDES,
    height: paper.height - 2 * ENDS,
  };
  return { layout: { paper, first: { main: frame }, rest: { main: frame } }, flows: { main } };
}
