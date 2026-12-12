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
  /** The face the name and each section's heading are set in, where it isn't the bold. */
  readonly display?: Face;
}

/** A resume as a template sets it: its pages' layout, and the blocks of each of its flows. */
export interface SetResume {
  readonly layout: Layout;
  readonly flows: Readonly<Record<string, readonly Block[]>>;
}

/** A kind of text's size, and the leading its lines are set on. */
export interface Type {
  readonly size: number;
  readonly leading: number;
}

/**
 * Each kind of text a resume has: the header's three, each section's heading, an entry's first
 * line, the line under it and a date in a column, and the body.
 */
export interface Scale {
  readonly name: Type;
  readonly headline: Type;
  readonly contact: Type;
  readonly heading: Type;
  readonly entry: Type;
  readonly small: Type;
  readonly body: Type;
}

const BULLET = '\u2022';

/** An entry's parts: its first line's start and dates, then what's under it. */
interface Entry {
  readonly start: readonly Run[];
  readonly dates: string;
  readonly under?: string;
  readonly summary?: string;
  readonly highlights?: readonly string[];
}

/** The space above each section's heading, and between one entry and the next, in points. */
export interface Gaps {
  readonly section: number;
  readonly entry: number;
}

/** The sizes, spaces, colours and rule a template sets the parts every resume has in. */
export interface Look {
  readonly type: Scale;
  readonly gaps: Gaps;
  /** Whether the header's lines are centred, not set from the left. */
  readonly centred?: boolean;
  /** The header's text: the name, the headline and the contact line. */
  readonly header?: Colour;
  /** The name alone, where it differs from the rest of the header. */
  readonly name?: Colour;
  /** Each section's heading, and the rule under it. */
  readonly headings?: Colour;
  /** Whether each section's heading is set in capitals. */
  readonly capitals?: boolean;
  /**
   * A band behind each section's heading, across the column: its colour, how far it reaches above
   * and below the heading's line, and how far in from its left the heading starts.
   */
  readonly shade?: { readonly colour: Colour; readonly pad: number; readonly inset: number };
  /**
   * How thick the rule under a heading is, in points; 0 for none, the heading then 8 points above
   * what follows it.
   */
  readonly rule: number;
  /**
   * Where each section's text starts, in points from the frame's left, with each entry's dates, a
   * skill category's name and a certificate's date in the column before it. Without one, the text
   * takes the frame's width, the dates flush right.
   */
  readonly column?: number;
}

/** Plain's look: black, with a hairline under each heading. */
export const PLAIN: Look = {
  type: {
    name: { size: 24, leading: 30 },
    headline: { size: 11.5, leading: 16 },
    contact: { size: 9.5, leading: 14 },
    heading: { size: 12, leading: 17 },
    entry: { size: 10.5, leading: 15 },
    small: { size: 9.5, leading: 13 },
    body: { size: 10, leading: 14 },
  },
  gaps: { section: 18, entry: 10 },
  rule: 0.6,
};

/**
 * What a template sets under its header, in its faces and look: a resume's sections where it's
 * not given, or another document's text, such as a cover letter's.
 */
export type Content = (faces: Faces, look: Look) => readonly Block[];

/** A page's margins, in points: at its left and right, and at its top and foot. */
export interface Margins {
  readonly sides: number;
  readonly ends: number;
}

/** Plain's margins. */
const MARGINS: Margins = { sides: 54, ends: 50 };

/** Between the column's dates and names and the text beside them. */
const GUTTER = 12;

/** A resume's parts, set in `faces` in `look`: its header, then its sections. */
export interface Parts {
  readonly header: readonly Block[];
  readonly body: readonly Block[];
}

/** `profile`'s parts as Plain sets them, in `faces`, in `look`, `content` under its header. */
export function partsOf(
  profile: Profile,
  faces: Faces,
  look: Look = PLAIN,
  content?: Content,
): Parts {
  const { regular, bold, display = bold } = faces;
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
  const { column, type } = look;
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
          space(look.gaps.section),
          {
            ...line(
              [
                run(
                  look.capitals === true ? name.toUpperCase() : name,
                  display,
                  type.heading,
                  undefined,
                  look.headings,
                ),
              ],
              type.heading,
              true,
            ),
            role: 'heading',
            ...(look.shade === undefined
              ? {}
              : {
                  inset: look.shade.inset,
                  shade: { colour: look.shade.colour, pad: look.shade.pad },
                }),
          },
          ...(look.rule === 0
            ? [space(8)]
            : [
                space(2),
                {
                  kind: 'rule',
                  thickness: look.rule,
                  keepWithNext: true,
                  ...(look.headings === undefined ? {} : { colour: look.headings }),
                } satisfies Block,
                space(7),
              ]),
          ...body,
        ];

  const entry = ({ start, dates, under = '', summary = '', highlights = [] }: Entry): Block[] => {
    const below: Block[] = [
      ...(summary === '' ? [] : [inColumn(line([run(summary, regular, type.body)], type.body))]),
      ...highlights.map((highlight): Block =>
        inColumn({
          ...line([run(highlight, regular, type.body)], type.body),
          inset: 12,
          marker: [run(BULLET, regular, type.body)],
        }),
      ),
    ];
    const kept = under !== '' || below.length > 0;
    const when =
      dates === '' ? [] : [run(dates, regular, column === undefined ? type.entry : type.small)];
    return [
      column === undefined
        ? { kind: 'ends', start, end: when, leading: type.entry.leading, keepWithNext: kept }
        : beside(start, when, type.entry, kept),
      ...(under === ''
        ? []
        : [inColumn(line([run(under, regular, type.small)], type.small, below.length > 0))]),
      ...(below.length === 0 ? [] : [space(3), ...below]),
    ];
  };
  const entries = (list: readonly Entry[]): Block[] =>
    list.flatMap((each, at) => (at === 0 ? entry(each) : [space(look.gaps.entry), ...entry(each)]));

  /** A bold name, and ", " and the rest in regular where there's a rest. */
  const named = (name: string, rest: string, link?: string): Run[] => {
    const [first, second] = name === '' ? [rest, ''] : [name, rest];
    return [
      run(first, bold, type.entry, link),
      ...(second === '' ? [] : [run(`, ${second}`, regular, type.entry)]),
    ];
  };

  const { contact } = profile;
  const pieces = contactOf(profile);
  const ink = look.header;
  /** A line of the header, centred where the look centres it. */
  const headerLine = (runs: Run[], kind: Type): Paragraph => ({
    ...line(runs, kind),
    ...(look.centred === true ? { align: 'centre' } : {}),
  });
  const header: Block[] = [
    ...(contact.fullName === ''
      ? []
      : [
          {
            ...headerLine(
              [run(contact.fullName, display, type.name, undefined, look.name ?? ink)],
              type.name,
            ),
            role: 'name',
          } satisfies Paragraph,
        ]),
    ...(profile.headline === ''
      ? []
      : [
          headerLine(
            [run(profile.headline, regular, type.headline, undefined, ink)],
            type.headline,
          ),
        ]),
    ...(pieces.length === 0
      ? []
      : [
          space(4),
          headerLine(
            pieces.flatMap(({ text, link }, at) => [
              ...(at === 0
                ? []
                : [
                    {
                      ...run(' \u00B7 ', regular, type.contact, undefined, ink),
                      whole: true,
                      separator: true,
                    },
                  ]),
              // Each detail on one line, the line breaking between them, not in an address.
              { ...run(text, regular, type.contact, link, ink), whole: true },
            ]),
            type.contact,
          ),
        ]),
  ];

  const categories = new Map<string, string[]>();
  for (const { name, category } of profile.skills) {
    categories.set(category, [...(categories.get(category) ?? []), name]);
  }
  const uncategorised = categories.get('') ?? [];
  categories.delete('');

  const sections = (): Block[] => [
    ...section(
      'Summary',
      profile.summary === ''
        ? []
        : [inColumn(line([run(profile.summary, regular, type.body)], type.body))],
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
        ? [inColumn(line([run(uncategorised.join(', '), regular, type.body)], type.body))]
        : []),
      ...[...categories].map(([category, names]) =>
        column === undefined
          ? line(
              [run(`${category}: `, bold, type.body), run(names.join(', '), regular, type.body)],
              type.body,
            )
          : beside(
              [run(names.join(', '), regular, type.body)],
              [run(category, bold, type.body)],
              type.body,
            ),
      ),
      ...(column === undefined && uncategorised.length > 0
        ? [line([run(uncategorised.join(', '), regular, type.body)], type.body)]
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
              end: date === '' ? [] : [run(date, regular, type.entry)],
              leading: type.entry.leading,
            }
          : beside(start, date === '' ? [] : [run(date, regular, type.small)], type.entry);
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
                    type.body,
                  ),
                ],
                type.body,
              ),
            ),
          ],
    ),
  ];

  return { header, body: content === undefined ? sections() : content(faces, look) };
}

/**
 * `profile` set as Plain sets it, in `faces`: one frame, its header at the top; or in another look,
 * inside other margins, or with other `content` under its header.
 */
export function plain(
  profile: Profile,
  faces: Faces,
  look: Look = PLAIN,
  { sides, ends }: Margins = MARGINS,
  content?: Content,
): SetResume {
  const { header, body } = partsOf(profile, faces, look, content);
  const paper = paperFor(profile);
  const frame = {
    x: sides,
    y: ends,
    width: paper.width - 2 * sides,
    height: paper.height - 2 * ends,
  };
  const main = [...header, ...body];
  return { layout: { paper, first: { main: frame }, rest: { main: frame } }, flows: { main } };
}
