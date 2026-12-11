import type { Profile } from '../profiles/profile';
import type { Block, Paragraph } from './flow';
import type { Face } from './fonts';
import type { Colour, Run } from './lines';
import { paperFor, type Layout } from './pages';
import { contactOf, dateOf, datesOf, webAddress } from './resume';
import type { Typeface } from './typefaces';

/*
 * Plain, the first resume template: one column, Inter in two weights, a hairline under each
 * section's heading, and nothing an ATS can't read. Its measures are in points.
 */

/** The faces a resume is set in. */
export interface Faces {
  /** Which typeface these are, for the preview to draw them in. */
  readonly typeface: Typeface;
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

/** The colours and the rule a template sets the parts every resume has in. */
export interface Look {
  /** The header's text: the name, the headline and the contact line. */
  readonly header?: Colour;
  /** Each section's heading, and the rule under it. */
  readonly headings?: Colour;
  /** How thick the rule under a heading is, in points. */
  readonly rule: number;
  /**
   * Where each section's text starts, in points from the frame's left, with each entry's dates, a
   * skill category's name and a certificate's date in the column before it. Without one, the text
   * takes the frame's width, the dates flush right.
   */
  readonly column?: number;
}

/** Plain's look: black, with a hairline under each heading. */
export const PLAIN: Look = { rule: 0.6 };

/** Between the column's dates and names and the text beside them. */
const GUTTER = 12;

/** A resume's parts, set in `faces` at Plain's measures in `look`: its header, then its sections. */
export interface Parts {
  readonly header: readonly Block[];
  readonly body: readonly Block[];
}

/** `profile`'s parts as Plain sets them, in `faces`, in the colours and rule of `look`. */
export function partsOf(profile: Profile, { regular, bold }: Faces, look: Look = PLAIN): Parts {
  const run = (text: string, face: Face, { size }: Type, link?: string, colour?: Colour): Run => ({
    text,
    face,
    size,
    ...(link === undefined ? {} : { link }),
    ...(colour === undefined ? {} : { colour }),
  });
  const line = (runs: Run[], { leading }: Type, keepWithNext = false): Paragraph => ({
    kind: 'paragraph',
    runs,
    leading,
    keepWithNext,
  });
  const space = (height: number): Block => ({ kind: 'space', height });
  const { column } = look;
  /** A paragraph of a section's text, in the column where there's one. */
  const inColumn = (paragraph: Paragraph): Paragraph =>
    column === undefined
      ? paragraph
      : {
          ...paragraph,
          inset: (paragraph.inset ?? 0) + column,
          ...(paragraph.marker === undefined ? {} : { markerAt: column }),
        };
  /**
   * Text in the column, with dates or a name beside it in the column before it. With no text, as
   * a role with no title or company, the dates are set alone in the column, as Plain sets them
   * alone at the right: as a marker they'd go with the text that isn't there.
   */
  const beside = (
    runs: readonly Run[],
    side: readonly Run[],
    { leading }: Type,
    keepWithNext = false,
  ): Paragraph =>
    runs.every(({ text }) => text.trim() === '')
      ? { kind: 'paragraph', runs: side, leading, keepWithNext }
      : {
          kind: 'paragraph',
          runs,
          leading,
          keepWithNext,
          inset: column,
          marker: side,
          markerWidth: (column ?? 0) - GUTTER,
        };

  const section = (name: string, body: readonly Block[]): Block[] =>
    body.length === 0
      ? []
      : [
          space(18),
          line([run(name, bold, TYPE.heading, undefined, look.headings)], TYPE.heading, true),
          space(2),
          {
            kind: 'rule',
            thickness: look.rule,
            keepWithNext: true,
            ...(look.headings === undefined ? {} : { colour: look.headings }),
          },
          space(7),
          ...body,
        ];

  const entry = ({ start, dates, under = '', summary = '', highlights = [] }: Entry): Block[] => {
    const below: Block[] = [
      ...(summary === '' ? [] : [inColumn(line([run(summary, regular, TYPE.body)], TYPE.body))]),
      ...highlights.map((highlight): Block =>
        inColumn({
          ...line([run(highlight, regular, TYPE.body)], TYPE.body),
          inset: 12,
          marker: [run(BULLET, regular, TYPE.body)],
        }),
      ),
    ];
    const kept = under !== '' || below.length > 0;
    const when =
      dates === '' ? [] : [run(dates, regular, column === undefined ? TYPE.entry : TYPE.small)];
    return [
      column === undefined
        ? { kind: 'ends', start, end: when, leading: TYPE.entry.leading, keepWithNext: kept }
        : beside(start, when, TYPE.entry, kept),
      ...(under === ''
        ? []
        : [inColumn(line([run(under, regular, TYPE.small)], TYPE.small, below.length > 0))]),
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
  const ink = look.header;
  const header: Block[] = [
    ...(contact.fullName === ''
      ? []
      : [line([run(contact.fullName, bold, TYPE.name, undefined, ink)], TYPE.name)]),
    ...(profile.headline === ''
      ? []
      : [line([run(profile.headline, regular, TYPE.headline, undefined, ink)], TYPE.headline)]),
    ...(pieces.length === 0
      ? []
      : [
          space(4),
          line(
            pieces.flatMap(({ text, link }, at) => [
              ...(at === 0 ? [] : [run(' \u00B7 ', regular, TYPE.contact, undefined, ink)]),
              run(text, regular, TYPE.contact, link, ink),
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

  const body: Block[] = [
    ...section(
      'Summary',
      profile.summary === ''
        ? []
        : [inColumn(line([run(profile.summary, regular, TYPE.body)], TYPE.body))],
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
      // In a column, skills with no category come first: under the last category, beside nothing
      // in the column, they'd read as its.
      ...(column !== undefined && uncategorised.length > 0
        ? [inColumn(line([run(uncategorised.join(', '), regular, TYPE.body)], TYPE.body))]
        : []),
      ...[...categories].map(([category, names]) =>
        column === undefined
          ? line(
              [run(`${category}: `, bold, TYPE.body), run(names.join(', '), regular, TYPE.body)],
              TYPE.body,
            )
          : beside(
              [run(names.join(', '), regular, TYPE.body)],
              [run(category, bold, TYPE.body)],
              TYPE.body,
            ),
      ),
      ...(column === undefined && uncategorised.length > 0
        ? [line([run(uncategorised.join(', '), regular, TYPE.body)], TYPE.body)]
        : []),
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
      profile.certifications.map((certificate): Block => {
        const start = named(
          certificate.name,
          certificate.issuer,
          certificate.url === '' ? undefined : webAddress(certificate.url),
        );
        const date = certificate.date === null ? '' : dateOf(certificate.date);
        return column === undefined
          ? {
              kind: 'ends',
              start,
              end: date === '' ? [] : [run(date, regular, TYPE.entry)],
              leading: TYPE.entry.leading,
            }
          : beside(start, date === '' ? [] : [run(date, regular, TYPE.small)], TYPE.entry);
      }),
    ),
    ...section(
      'Languages',
      profile.languages.length === 0
        ? []
        : [
            inColumn(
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
            ),
          ],
    ),
  ];

  return { header, body };
}

/**
 * `profile` set as Plain sets it, in `faces`: one frame, its header at the top; or in another look
 * of the same measures.
 */
export function plain(profile: Profile, faces: Faces, look: Look = PLAIN): SetResume {
  const { header, body } = partsOf(profile, faces, look);
  const paper = paperFor(profile);
  const frame = {
    x: SIDES,
    y: ENDS,
    width: paper.width - 2 * SIDES,
    height: paper.height - 2 * ENDS,
  };
  const main = [...header, ...body];
  return { layout: { paper, first: { main: frame }, rest: { main: frame } }, flows: { main } };
}
