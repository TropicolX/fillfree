import { describe, expect, it } from 'vitest';
import { parseResume, sectionOf, sectionsOf } from './parse';
import type { ResumeLine } from './text';

/** Lines as the readers give them; `#` marks a heading and `**` a line set in bold. */
const lines = (...texts: string[]): ResumeLine[] =>
  texts.map((text) => ({
    text: text.replace(/^(?:# |\*\* )/, ''),
    heading: text.startsWith('# '),
    bold: text.startsWith('** '),
  }));

/** Alex Rivera's one-column PDF, as the PDF reader reads it. */
const ALEX = lines(
  '# Alex Rivera',
  'alex.rivera@example.com · +1 555 0100 200 · Portland, OR · linkedin.com/in/alex-rivera-example',
  '# EXPERIENCE',
  'Senior Product Designer, Parcel\t2021 to now',
  '• Led the checkout redesign, lifting completed orders by 18%',
  '# SKILLS',
  'Figma, prototyping, user research, design systems',
);

/** Sam Okoro's two-column PDF: a sidebar with contact details, skills and languages. */
const SAM = lines(
  '# Sam Okoro',
  'Data Analyst',
  '# CONTACT',
  'sam.okoro@example.com',
  '+234 800 000 0000',
  'Lagos, Nigeria',
  '# SKILLS',
  'SQL',
  'Python',
  'Tableau',
  '# LANGUAGES',
  'English (native), Yoruba',
  '# SUMMARY',
  'Analyst who turns messy sales data into weekly decisions for retail',
  'teams.',
  '# EXPERIENCE',
  'Data Analyst, Bolu Stores\t2020 to now',
);

const nowhere = { city: '', region: '', country: '' };

describe('reading sections', () => {
  it('knows a section by the names resumes give it, in any case, with or without a colon', () => {
    expect(sectionOf('EXPERIENCE')).toBe('experience');
    expect(sectionOf('Work Experience:')).toBe('experience');
    expect(sectionOf('Professional Summary')).toBe('summary');
    expect(sectionOf('Technical Skills')).toBe('skills');
    expect(sectionOf('Licenses & Certifications')).toBe('certifications');
    // As fillfree's own resumes head it, in British English.
    expect(sectionOf('Certificates')).toBe('certifications');
    expect(sectionOf('Senior Product Designer, Parcel')).toBeUndefined();
  });

  it('knows a heading that joins two by its first, and sections a profile has no place for', () => {
    expect(sectionOf('EDUCATION & QUALIFICATIONS')).toBe('education');
    expect(sectionOf('Skills and Interests')).toBe('skills');
    expect(sectionOf('PROJECTS & OUTSIDE EXPERIENCE')).toBe('projects');
    expect(sectionOf('Volunteer Work')).toBe('other');
    expect(sectionOf('Writing & Open Source')).toBe('other');
    expect(sectionOf('V O L U N T E E R  WO R K')).toBe('other');
    // A role joined by "and" is no heading, though its first part names a section.
    expect(sectionOf('Research and Design Lead')).toBeUndefined();
    expect(sectionOf('Education and Outreach Coordinator')).toBeUndefined();
    // Nor is one with its dates or company on the line, whatever its last word.
    expect(sectionOf('Education and Outreach Coordinator\t2020–2022')).toBeUndefined();
    expect(sectionOf('Education and Outreach Coordinator, Kumo')).toBeUndefined();
    expect(sectionOf('Projects & Programs Lead\t2021–2023')).toBeUndefined();
    expect(sectionOf('Education & Outreach, Kumo')).toBeUndefined();

    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# PROJECTS',
        '** Atlas',
        'A map of design tokens.',
        '# Writing & Open Source',
        '• Wrote about forms for a design blog.',
        '# EDUCATION & QUALIFICATIONS',
        'B.Sc. Design, University of Lagos\t2014 - 2018',
      ),
    );
    expect(profile.projects?.map(({ name }) => name)).toEqual(['Atlas']);
    expect(profile.education).toMatchObject([{ institution: 'University of Lagos' }]);
  });

  it('keeps a role whose title joins two words of a section in its experience', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Designer, Parcel\t2016–2019',
        'Education and Outreach Coordinator\t2020–2022',
        'Kumo',
        '• Ran weekend workshops for 300 families',
        '# SKILLS',
        'Facilitation, curriculum design',
      ),
    );

    expect(profile.experience?.map(({ title, company }) => [title, company])).toEqual([
      ['Designer', 'Parcel'],
      ['Education and Outreach Coordinator', 'Kumo'],
    ]);
    expect(profile.education ?? []).toEqual([]);
  });

  it("opens a section it has no place for only on a line set as the resume's headings are", () => {
    // A role's own label isn't set as the headings are, so the roles after it stay.
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Designer, Parcel\t2016–2019',
        'Achievements:',
        '• Cut checkout time by 40%',
        'Product Designer, Kumo\t2020–2023',
      ),
    );
    expect(profile.experience?.map(({ title, company }) => [title, company])).toEqual([
      ['Designer', 'Parcel'],
      ['Product Designer', 'Kumo'],
    ]);

    // Headings in capitals at the body's size: one in capitals is still a heading.
    const plain = sectionsOf(
      lines(
        'Ada Okafor',
        'EXPERIENCE',
        'Designer, Parcel\t2016–2019',
        'VOLUNTEER WORK',
        'Taught design at a weekend school',
        'EDUCATION',
        'B.Sc. Design, University of Lagos\t2014 - 2018',
      ),
    );
    expect(plain.sections.map(({ kind }) => kind)).toEqual(['experience', 'other', 'education']);

    // Never beside its text, where it's a skills table's own label.
    const table = sectionsOf(
      lines(
        '# Ada Okafor',
        'EXPERIENCE\tDesigner, Parcel\t2016–2019',
        'SKILLS\tFigma, Sketch',
        'LEADERSHIP\tMentoring, hiring',
      ),
    );
    expect(table.sections.map(({ kind }) => kind)).toEqual(['experience', 'skills']);
  });

  it('knows a heading set in wide letter spacing, which a PDF reads as letters apart', () => {
    expect(sectionOf('W O R K  E X P E R I E N C E')).toBe('experience');
    expect(sectionOf('T E C H N I C A L S K I L L S')).toBe('skills');
    // Pairs the type kerned stay together.
    expect(sectionOf('S U M M A RY')).toBe('summary');
    expect(sectionOf('E M P L OY M E N T H I S TO RY')).toBe('experience');
    // One that joins two with "&" is the section its first part names.
    expect(sectionOf('S K I L L S & E X P E R T I S E')).toBe('skills');
    expect(sectionOf('L I C E N S E S & C E R T I F I C A T I O N S')).toBe('certifications');
    expect(sectionOf('A D A  O K A F O R')).toBeUndefined();
    expect(sectionOf('UI UX QA SEO')).toBeUndefined();
  });

  it('reads a resume whose headings are all set that way', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        'ada.okafor@example.com',
        'S U M M A RY',
        'Designer who ships small, careful product changes.',
        'W O R K  E X P E R I E N C E',
        'Product Designer, Kumo\t2019 to now',
        '• Redesigned onboarding for first-time sellers',
        'S K I L L S',
        'Figma, prototyping',
      ),
    );

    expect(profile.summary).toBe('Designer who ships small, careful product changes.');
    expect(profile.experience).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', start: '2019', current: true },
    ]);
    expect(profile.skills?.map(({ name }) => name)).toEqual(['Figma', 'prototyping']);
  });

  it('reads the skills under a heading set that way that joins two, not into the role above', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        'W O R K  E X P E R I E N C E',
        'Product Designer, Kumo\t2019 to now',
        '• Redesigned onboarding for first-time sellers',
        'S K I L L S & E X P E R T I S E',
        'Figma, prototyping, user research',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Figma',
      'prototyping',
      'user research',
    ]);
    expect(profile.experience?.[0]?.highlights).toEqual([
      'Redesigned onboarding for first-time sellers',
    ]);
  });

  it("reads headings set in a column of their own, on the line of their section's first line", () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        'ada.okafor@example.com',
        'ABOUT\tDesigner who ships small, careful product changes.',
        'WORK\tProduct Designer — Kumo\tApr 2021 - Present',
        '• Redesigned onboarding for first-time sellers',
        'Designer — Parcel\tJan 2019 - Mar 2021',
        '• Built the design system',
        'SKILLS\tFigma, prototyping, user research',
        'EDUCATION\tB.Sc. Design, University of Lagos\t2014 - 2018',
      ),
    );

    expect(profile.summary).toBe('Designer who ships small, careful product changes.');
    expect(profile.experience).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', start: '2021-04', current: true },
      { title: 'Designer', company: 'Parcel', start: '2019-01', end: '2021-03' },
    ]);
    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Figma',
      'prototyping',
      'user research',
    ]);
    expect(profile.education).toMatchObject([
      { degree: 'B.Sc.', field: 'Design', institution: 'University of Lagos', start: '2014' },
    ]);
  });

  it("never takes a role's own label, or two columns read across, for such a heading", () => {
    const { sections } = sectionsOf(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Product Designer, Kumo\t2021 to now',
        'Tools\tFigma, Jira',
        'Designer, Parcel\t2019 to 2021',
        'EDUCATION\tLANGUAGES',
        'University of Lagos\tEnglish, Yoruba',
      ),
    );

    expect(sections.map(({ kind }) => kind)).toEqual(['experience']);
    expect(sections[0]?.lines.map(({ text }) => text)).toContain('Tools\tFigma, Jira');
  });

  it('reads labels in capitals as labels in a resume whose headings stand on their own lines', () => {
    const resume = lines(
      '# Ada Okafor',
      '# EXPERIENCE',
      'Product Designer, Kumo\t2021 to now',
      'TOOLS\tFigma, Jira',
      'Designer, Parcel\t2019 to 2021',
      '# SKILLS',
      'LANGUAGES\tPython, Go',
      'FRAMEWORKS\tReact, Vue',
    );

    expect(sectionsOf(resume).sections.map(({ kind }) => kind)).toEqual(['experience', 'skills']);
    expect(parseResume(resume).profile.experience).toHaveLength(2);
  });

  it('takes "LANGUAGES" beside its text for a heading only beside a language people speak', () => {
    const kinds = (...texts: string[]) =>
      sectionsOf(lines('# Ada Okafor', 'SKILLS\tFigma', ...texts)).sections.map(({ kind }) => kind);

    expect(kinds('LANGUAGES\tPython, Go')).toEqual(['skills']);
    expect(kinds('LANGUAGES\tEnglish (native), Yoruba')).toEqual(['skills', 'languages']);
    // Names the browser lists under another, and a language that isn't first.
    expect(kinds('LANGUAGES\tMandarin (native), Farsi')).toEqual(['skills', 'languages']);
    expect(kinds('LANGUAGES\tSQL (fluent), English')).toEqual(['skills', 'languages']);
  });

  it("takes a group's label beside such a heading for its text, though it names a section", () => {
    const { sections } = sectionsOf(lines('# Ada Okafor', 'SKILLS\tLanguages\tPython, Go'));

    expect(sections).toEqual([
      { kind: 'skills', lines: [{ text: 'Languages\tPython, Go', heading: false, bold: false }] },
    ]);
  });
});

describe('reading a resume into a profile, by code alone', () => {
  it('reads contact details, a place and links from a one-line header', () => {
    const { profile, unsure } = parseResume(ALEX);

    expect(profile.contact).toEqual({
      fullName: 'Alex Rivera',
      email: 'alex.rivera@example.com',
      phone: '+1 555 0100 200',
      location: { city: 'Portland', region: 'OR', country: '' },
    });
    expect(profile.links).toEqual([
      { id: 'link-0', kind: 'linkedin', url: 'linkedin.com/in/alex-rivera-example' },
    ]);
    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Figma',
      'prototyping',
      'user research',
      'design systems',
    ]);
    expect(unsure).toEqual([]);
  });

  it('reads skills set with any bullet mark, and with "●" between them as with "•"', () => {
    const skills = (...texts: string[]) =>
      parseResume(lines('# Sam Okoro', '# SKILLS', ...texts)).profile.skills?.map(
        ({ name }) => name,
      );

    expect(skills('● Stata, Looker', '➢ Minitab', '\uF0B7 QGIS')).toEqual([
      'Stata',
      'Looker',
      'Minitab',
      'QGIS',
    ]);
    expect(skills('Stata ● Looker ● Minitab')).toEqual(['Stata', 'Looker', 'Minitab']);
  });

  it('reads a sidebar: contact details in their own section, one skill a line, languages', () => {
    const { profile } = parseResume(SAM);

    expect(profile.contact).toEqual({
      fullName: 'Sam Okoro',
      email: 'sam.okoro@example.com',
      phone: '+234 800 000 0000',
      location: { city: 'Lagos', region: '', country: 'Nigeria' },
    });
    expect(profile.headline).toBe('Data Analyst');
    expect(profile.skills?.map(({ name }) => name)).toEqual(['SQL', 'Python', 'Tableau']);
    expect(profile.languages).toEqual([
      { id: 'language-0', name: 'English', proficiency: 'native' },
      { id: 'language-1', name: 'Yoruba', proficiency: '' },
    ]);
    // A summary wrapped across lines reads as one paragraph.
    expect(profile.summary).toBe(
      'Analyst who turns messy sales data into weekly decisions for retail teams.',
    );
  });

  it("leaves empty what it can't find, rather than guessing", () => {
    const { profile, unsure } = parseResume(
      lines('# Experience', 'Data Analyst, Bolu Stores\t2019-2021'),
    );

    // A year range isn't a phone number, and a role and its company aren't a place.
    expect(profile.contact).toEqual({ fullName: '', email: '', phone: '', location: nowhere });
    expect(profile.links).toEqual([]);
    expect(unsure).toEqual([]);
  });
});

/** Mei Tanaka's Word resume, as the Word reader reads it (src/resume/docx.browser.test.ts). */
const MEI = lines(
  '# Mei Tanaka',
  'Contact',
  'Open to remote work',
  'mei.tanaka@example.com · +81 90 0000 0000 · Osaka, Japan',
  '# Experience',
  'Product Designer, Kumo',
  'Osaka\t2021 to now',
  'Led the checkout redesign',
  'Shipped the design system',
  'portfolio.example.com',
  '# Education',
  'B.A. Design, Example University',
  '2014 to 2018',
  '# Skills',
  'Figma, prototyping, user research',
);

describe('reading degrees written "School: Field [year]: notes"', () => {
  it('reads the school, the field, the year and the notes, one degree a line', () => {
    const { profile, unsure } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'University of Lagos: B.Sc. Architecture, Fine Art [2017]: Emphasis on housing, public',
        'space and research.',
        "Honors: Dean's List (2016)",
        'Design Lab: Product Design [2019 - 2020]: A one-year studio course.',
        'Lagos Business School: Strategy: A short course.',
        'Coursework: Surveying, Building Materials',
      ),
    );

    expect(profile.education).toMatchObject([
      {
        institution: 'University of Lagos',
        degree: 'B.Sc.',
        field: 'Architecture, Fine Art',
        start: '2017',
        end: '2017',
        highlights: [
          'Emphasis on housing, public space and research.',
          "Honors: Dean's List (2016)",
        ],
      },
      {
        institution: 'Design Lab',
        degree: '',
        field: 'Product Design',
        start: '2019',
        end: '2020',
      },
      {
        institution: 'Lagos Business School',
        field: 'Strategy',
        start: null,
        highlights: ['A short course.', 'Coursework: Surveying, Building Materials'],
      },
    ]);
    // The layout says which part is the school, so there's no order to check.
    expect(unsure).toEqual([]);
  });

  it('reads a course with no degree in its name as the field of study', () => {
    const { profile } = parseResume(
      lines('# Ada Okafor', '# EDUCATION', 'Naval Architecture — University of Lagos'),
    );

    expect(profile.education).toMatchObject([
      { institution: 'University of Lagos', degree: '', field: 'Naval Architecture' },
    ]);
  });
});

describe('reading roles set out a line each: title, company, place, then dates', () => {
  it('reads each role from its four lines, and its bullets after them', () => {
    const { profile, unsure } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Product Designer',
        'KUMO',
        'ACCRA, GHANA',
        '03/2021 TO PRESENT',
        'Built the design system the web and app teams share.',
        'Designer',
        'PARCEL LABS',
        'LISBON, REMOTE',
        '01/2018 TO 02/2021',
        'Turned the checkout designs into code.',
        '# SKILLS',
        'Figma',
      ),
    );

    expect(profile.experience).toMatchObject([
      {
        title: 'Product Designer',
        company: 'KUMO',
        location: 'ACCRA, GHANA',
        start: '2021-03',
        current: true,
        highlights: ['Built the design system the web and app teams share.'],
      },
      {
        title: 'Designer',
        company: 'PARCEL LABS',
        location: 'LISBON, REMOTE',
        start: '2018-01',
        end: '2021-02',
        highlights: ['Turned the checkout designs into code.'],
      },
    ]);
    expect(unsure).toEqual([]);
  });

  it('reads one with no place line, its place before its dates if it gives one', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Product Designer',
        'Kumo',
        'Lagos\t2019 to 2021',
        'Redesigned onboarding for first-time sellers.',
      ),
    );

    expect(profile.experience).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', location: 'Lagos', start: '2019', end: '2021' },
    ]);
  });
});

describe('reading roles and degrees that lead with their dates', () => {
  it('reads the dates, then the role and its place, on one line', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Mar 2021 – Present\tProduct Designer, Kumo\tAccra, Ghana',
        '• Led the redesign of the intake flow.',
        'Jan 2019 – Feb 2021\tDesigner, Tessel\tRemote',
        '• Drew the first dispatch screens.',
      ),
    );

    expect(profile.experience).toMatchObject([
      {
        title: 'Product Designer',
        company: 'Kumo',
        location: 'Accra, Ghana',
        start: '2021-03',
        current: true,
        highlights: ['Led the redesign of the intake flow.'],
      },
      {
        title: 'Designer',
        company: 'Tessel',
        location: 'Remote',
        start: '2019-01',
        end: '2021-02',
        highlights: ['Drew the first dispatch screens.'],
      },
    ]);
  });

  it('reads the dates and a place over the role, and a degree over its school', () => {
    const roles = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Mar 2021 – Present\tAccra, Ghana',
        'Product Designer, Kumo',
        '• Led the redesign of the intake flow.',
      ),
    ).profile.experience;
    expect(roles).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', location: 'Accra, Ghana', current: true },
    ]);

    const degrees = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Sep 2016 – Jun 2020\tB.Sc. Statistics',
        'Example State University',
      ),
    ).profile.education;
    expect(degrees).toMatchObject([
      {
        institution: 'Example State University',
        degree: 'B.Sc.',
        field: 'Statistics',
        start: '2016-09',
        end: '2020-06',
      },
    ]);
  });

  it('reads the dates and a role with no job word over its place as the role, not the place', () => {
    const roles = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Mar 2021 – Present\tProduct Designer, Kumo',
        'Accra, Ghana',
        '• Led the redesign of the intake flow.',
        'Jan 2019 – Feb 2021\tCourier, Swift Parcels',
        'Kumasi, Ghana',
        '• Planned the routes for 12 vans.',
      ),
    ).profile.experience;
    expect(roles).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', location: 'Accra, Ghana', current: true },
      {
        title: 'Courier',
        company: 'Swift Parcels',
        location: 'Kumasi, Ghana',
        start: '2019-01',
        end: '2021-02',
        highlights: ['Planned the routes for 12 vans.'],
      },
    ]);
  });

  it("reads a note led by a year as a note where the section doesn't lead with dates", () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'B.Sc. Statistics, Example State University\t2016 – 2020',
        "2019\tDean's List",
      ),
    );
    // One degree, and the note among its bullets.
    expect(profile.education).toHaveLength(1);
    expect(profile.education?.[0]?.highlights).toHaveLength(1);
  });
});

describe("reading a role's own label that names a section", () => {
  it('keeps a plain "Projects" in its role when the headings are set apart', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        'EXPERIENCE',
        'Product Designer, Kumo\t2021 – now',
        'Projects',
        'Tide Tables: a tide chart for fishing crews.',
        '• Drew its first screens.',
        'Designer, Tessel\t2018 – 2021',
        '• Built its intake forms.',
        'SKILLS',
        'Figma',
      ),
    );

    expect(profile.experience).toMatchObject([
      { title: 'Product Designer', company: 'Kumo' },
      { title: 'Designer', company: 'Tessel', highlights: ['Built its intake forms.'] },
    ]);
    expect(profile.projects).toEqual([]);
    expect(profile.skills?.map(({ name }) => name)).toEqual(['Figma']);
    // Set apart itself, a section's name still opens it.
    const bold = parseResume([
      ...lines('# Ada Okafor', 'EXPERIENCE', 'Product Designer, Kumo\t2021 – now'),
      { text: 'Projects', heading: false, bold: true, links: [] },
      ...lines('Tide Tables | Swift'),
    ]).profile;
    expect(bold.projects).toMatchObject([{ name: 'Tide Tables' }]);
  });

  it("still opens every other section, however it's set", () => {
    const mixed = parseResume(
      lines(
        '# Ada Okafor',
        'SUMMARY',
        'Designer who ships small, careful product changes.',
        'Work Experience',
        'Product Designer, Kumo\t2021 – now',
        '• Led the redesign of the intake flow.',
        'Education',
        'B.Sc. Statistics, Example State University\t2016 – 2020',
      ),
    ).profile;
    expect(mixed.summary).toBe('Designer who ships small, careful product changes.');
    expect(mixed.experience).toHaveLength(1);
    expect(mixed.education).toMatchObject([{ institution: 'Example State University' }]);

    // After a role's bullets, a plain "Projects" is a section of its own.
    const after = parseResume(
      lines(
        '# Ada Okafor',
        'EXPERIENCE',
        'Product Designer, Kumo\t2021 – now',
        '• Led the redesign of the intake flow.',
        'Projects',
        'Tide Tables | Swift',
      ),
    ).profile;
    expect(after.projects).toMatchObject([{ name: 'Tide Tables' }]);
    // Whatever marks the bullets before it, or none.
    for (const bullet of [
      '● Led the redesign of the intake flow.',
      'Led the redesign of the intake flow.',
    ]) {
      const marked = parseResume(
        lines(
          '# Ada Okafor',
          'EXPERIENCE',
          'Product Designer, Kumo\t2021 – now',
          bullet,
          'Projects',
          'Tide Tables | Swift',
        ),
      ).profile;
      expect(marked.projects).toMatchObject([{ name: 'Tide Tables' }]);
    }
  });
});

describe("reading a role's company line that says more after the company", () => {
  it('takes the name before its comma for the company, and the rest for the role', () => {
    const { profile, unsure } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Software Engineer\tMarch 2024 – Present',
        'Kumo (YC W24), with the payments team',
        '• Built the billing service',
        'Designer\tJune 2021 – March 2024',
        'Freelance, for agencies in Accra and Lisbon',
        '• Designed onboarding flows',
      ),
    );

    expect(profile.experience).toMatchObject([
      {
        title: 'Software Engineer',
        company: 'Kumo (YC W24)',
        summary: 'with the payments team',
        start: '2024-03',
        current: true,
        highlights: ['Built the billing service'],
      },
      {
        title: 'Designer',
        company: 'Freelance',
        summary: 'for agencies in Accra and Lisbon',
        start: '2021-06',
        end: '2024-03',
      },
    ]);
    expect(unsure).toEqual([]);
  });

  it("keeps a bullet with no glyph that starts with verbs, and a degree's line, as they were", () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Designer\tJune 2021 – March 2024',
        'Designed, built and ran the billing service',
        'Led, with two others, the move to the new design system',
        '# EDUCATION',
        'BSc Naval Architecture\t2016 – 2020',
        'University of Lagos, with a full scholarship',
      ),
    );

    expect(profile.experience).toMatchObject([
      {
        title: 'Designer',
        company: '',
        highlights: [
          'Designed, built and ran the billing service',
          'Led, with two others, the move to the new design system',
        ],
      },
    ]);
    // A degree's line keeps its remark: only roles have somewhere else to put it.
    expect(JSON.stringify(profile.education)).toContain('with a full scholarship');
  });
});

describe('reading roles and degrees set as a line and its place over a line and its dates', () => {
  it('tells the role from the company, and reads a degree expected to end', () => {
    const { profile, unsure } = parseResume(
      lines(
        '# Ada Okafor',
        '# EXPERIENCE',
        'Product Designer\tLagos, Nigeria',
        'Kumo\tApr 2021 - Present',
        'Parcel\tRemote',
        'Developer Advocate\tJan 2019 - Mar 2021',
        '# EDUCATION',
        'University of Lagos\tLagos, Nigeria',
        'B.Sc. Architecture\tExpected 2028',
      ),
    );

    expect(profile.experience).toMatchObject([
      { title: 'Product Designer', company: 'Kumo', location: 'Lagos, Nigeria', current: true },
      { title: 'Developer Advocate', company: 'Parcel', location: 'Remote', end: '2021-03' },
    ]);
    expect(profile.education).toMatchObject([
      {
        institution: 'University of Lagos',
        degree: 'B.Sc.',
        field: 'Architecture',
        start: null,
        end: '2028',
      },
    ]);
    expect(unsure).toEqual([]);
  });
});

describe('reading roles and degrees', () => {
  it('reads each role and degree with its dates, place and bullets', () => {
    const { profile, unsure } = parseResume(MEI);

    expect(profile.experience).toEqual([
      {
        id: 'experience-0',
        title: 'Product Designer',
        company: 'Kumo',
        location: 'Osaka',
        start: '2021',
        end: null,
        current: true,
        highlights: ['Led the checkout redesign', 'Shipped the design system'],
      },
    ]);
    expect(profile.education).toEqual([
      {
        id: 'education-0',
        institution: 'Example University',
        degree: 'B.A.',
        field: 'Design',
        start: '2014',
        end: '2018',
        highlights: [],
      },
    ]);
    expect(unsure).toEqual([]);
  });

  it("marks what it read but doubts: dates it couldn't read, a role it couldn't tell apart", () => {
    const { profile, unsure } = parseResume(
      lines(
        '# Kofi Mensah',
        '# Experience',
        'Operations, Swift Parcels\t2019 to now',
        'Dispatcher, Swift Parcels\tSummer 2016 – Spring 2019',
        '# Education',
        'Logistics, Example Studio\t2012 to 2015',
      ),
    );

    expect(profile.experience?.map(({ title, start }) => [title, start])).toEqual([
      ['Operations', '2019'],
      ['Dispatcher', null],
    ]);
    expect(unsure).toEqual([
      {
        field: 'experience.experience-0.title',
        reason: 'Check which is the role and which the company',
      },
      { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
      {
        field: 'education.education-0.degree',
        reason: 'Check which is the degree and which the school',
      },
    ]);
  });
});

describe('reading a degree set out a line each, with no dates', () => {
  it('reads the school, its degree and its place, in either order, with no bullets', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Example State University',
        'B.Sc. Statistics',
        'Ibadan, Nigeria',
        '# SKILLS',
        'SQL',
      ),
    );
    expect(profile.education).toMatchObject([
      {
        institution: 'Example State University',
        degree: 'B.Sc.',
        field: 'Statistics',
        highlights: [],
      },
    ]);

    const flipped = parseResume(
      lines('# Ada Okafor', '# EDUCATION', 'M.A. History', 'Example State University'),
    ).profile;
    expect(flipped.education).toMatchObject([
      { institution: 'Example State University', degree: 'M.A.', field: 'History' },
    ]);
  });

  it('keeps the dates a degree line carries after a gap, and the place after it', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Example State University',
        'B.Sc. Statistics\t2016 – 2020',
        'Ibadan, Nigeria',
      ),
    );
    expect(profile.education).toMatchObject([
      {
        institution: 'Example State University',
        degree: 'B.Sc.',
        field: 'Statistics',
        start: '2016',
        end: '2020',
        highlights: [],
      },
    ]);
  });

  it('reads each degree set out so, after a place or bullets or neither, in either order', () => {
    const read = (...section: string[]) =>
      parseResume(lines('# Ada Okafor', '# EDUCATION', ...section)).profile.education;
    const first = { institution: 'Example State University', degree: 'B.Sc.', field: 'Statistics' };
    const second = { institution: 'Riverside College', degree: 'M.Sc.', field: 'Data Science' };

    expect(
      read(
        'Example State University',
        'B.Sc. Statistics',
        'Ibadan, Nigeria',
        'Riverside College',
        'M.Sc. Data Science\t2021 – 2022',
        'Kano, Nigeria',
      ),
    ).toMatchObject([
      { ...first, highlights: [] },
      { ...second, start: '2021', end: '2022', highlights: [] },
    ]);
    expect(
      read(
        'Example State University',
        'B.Sc. Statistics',
        'M.Sc. Data Science',
        'Riverside College',
      ),
    ).toMatchObject([
      { ...first, highlights: [] },
      { ...second, highlights: [] },
    ]);
    expect(
      read(
        'Example State University',
        'B.Sc. Statistics',
        '• Thesis on rainfall records',
        'M.Sc. Data Science\t2021 – 2022',
        'Riverside College',
      ),
    ).toMatchObject([
      { ...first, highlights: ['Thesis on rainfall records'] },
      { ...second, start: '2021', end: '2022', highlights: [] },
    ]);
  });

  it('reads a place with no comma, then the year a line of its own, and a note after them', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Master of Public Health',
        'Example State University',
        'Kano',
        '2021',
        'Graduated with distinction',
        'Bachelor of Science in Statistics',
        'Riverside College',
        'Jos',
        '2018',
      ),
    );

    expect(profile.education).toMatchObject([
      {
        institution: 'Example State University',
        degree: 'Master',
        field: 'Public Health',
        end: '2021',
        highlights: ['Graduated with distinction'],
      },
      { institution: 'Riverside College', field: 'Statistics', end: '2018', highlights: [] },
    ]);
    // A note before the year isn't taken for the place: it stays a note.
    const noted = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Example State University',
        'B.Sc. Statistics',
        'First Class Honours',
        '2019',
      ),
    ).profile.education;
    expect(noted).toMatchObject([{ institution: 'Example State University', end: '2019' }]);
    expect(noted?.[0]?.highlights).toContain('First Class Honours');
    // Nor is the next degree over its own dates, though its name holds a note's word.
    const next = (degree: string) =>
      parseResume(
        lines(
          '# Ada Okafor',
          '# EDUCATION',
          'Example State University',
          'B.Sc. Statistics',
          degree,
          '2021 – 2022',
        ),
      ).profile.education;
    expect(next('M.Sc. Data Science')).toMatchObject([
      { degree: 'B.Sc.', start: null, end: null },
      { degree: 'M.Sc.', field: 'Data Science', start: '2021', end: '2022' },
    ]);
    expect(next('Bachelor of Arts with Honours')).toMatchObject([
      { degree: 'B.Sc.', start: null, end: null, highlights: [] },
      { degree: 'Bachelor of Arts', start: '2021', end: '2022' },
    ]);
  });

  it('never takes a degree with a comma in it for the place of the degree above it', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Example State University',
        'B.Sc. Statistics',
        'Master of Science, Distinction',
        '2021 – 2022',
      ),
    );

    expect(profile.education).toMatchObject([
      { degree: 'B.Sc.', field: 'Statistics', start: null, end: null, highlights: [] },
      { degree: 'Master of Science', start: '2021', end: '2022' },
    ]);
  });
});

describe("reading a degree's grade", () => {
  it("puts the class or the score after a degree's field in its grade", () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# EDUCATION',
        'Example State University\tAbuja, Nigeria',
        'Bachelor of Design, Second Class Upper (4.2/5.0)\tExpected 2028',
      ),
    );

    expect(profile.education).toMatchObject([
      {
        degree: 'Bachelor',
        field: 'Design',
        grade: 'Second Class Upper (4.2/5.0)',
        end: '2028',
      },
    ]);
  });
});

describe('reading projects and certifications', () => {
  it('reads a project set as its name, a bar and what it is made with, then its dates', () => {
    const { profile } = parseResume(
      lines(
        '# Kofi Mensah',
        '# Projects',
        'Tide Tables | Swift, SwiftUI\t2024',
        '• An almanac for sailors, offline first',
        'tidetables.app | Swift\t2023 – 2024',
        '• Its website',
      ),
    );

    expect(profile.projects).toMatchObject([
      { name: 'Tide Tables', summary: 'Swift, SwiftUI', start: '2024' },
      { name: 'tidetables.app', url: 'tidetables.app', summary: 'Swift', start: '2023' },
    ]);
  });

  it('reads projects with no dates by their bold names, and one certification a line', () => {
    const { profile } = parseResume(
      lines(
        '# Kofi Mensah',
        '# Projects',
        '** Route Planner — a tool for dispatchers · github.com/kofi/routes',
        '• Cut planning time for twelve vans',
        '** Chess club website',
        'Built it for the club in Accra',
        '# Certifications',
        'First Aid at Work, St John Ambulance, March 2024',
      ),
    );

    expect(profile.projects).toEqual([
      {
        id: 'project-0',
        name: 'Route Planner',
        url: 'github.com/kofi/routes',
        summary: 'a tool for dispatchers',
        highlights: ['Cut planning time for twelve vans'],
        start: null,
        end: null,
      },
      {
        id: 'project-1',
        name: 'Chess club website',
        url: '',
        summary: '',
        highlights: ['Built it for the club in Accra'],
        start: null,
        end: null,
      },
    ]);
    expect(profile.certifications).toEqual([
      {
        id: 'certification-0',
        name: 'First Aid at Work',
        issuer: 'St John Ambulance',
        date: '2024-03',
        url: '',
        credentialId: '',
      },
    ]);
  });
});

describe('finding the name', () => {
  it('takes the name and the headline from one header line', () => {
    const { profile } = parseResume(lines('# Sam Okoro | Data Analyst', 'sam@example.com'));

    expect(profile.contact?.fullName).toBe('Sam Okoro');
    expect(profile.headline).toBe('Data Analyst');
  });

  it("finds the name below a sidebar that was read first, and says it wasn't at the top", () => {
    const { profile, unsure } = parseResume(
      lines(
        '# CONTACT',
        'kofi.mensah@example.com',
        '# SKILLS',
        'Route planning',
        '# Kofi Mensah',
        '# EXPERIENCE',
        'Operations Lead, Swift Parcels',
      ),
    );

    expect(profile.contact?.fullName).toBe('Kofi Mensah');
    expect(unsure).toEqual([{ field: 'contact.fullName', reason: 'It wasn’t at the top' }]);
  });

  it('skips a document title above the name', () => {
    const { profile, unsure } = parseResume(
      lines('# Curriculum Vitae', '# Jane Doe', 'jane@example.com'),
    );

    expect(profile.contact?.fullName).toBe('Jane Doe');
    expect(profile.headline).toBe('');
    expect(unsure).toEqual([]);
  });

  it("marks a name that wasn't set apart as one to check", () => {
    const { profile, unsure } = parseResume(lines('Senior Product Designer', 'jane@example.com'));

    expect(profile.contact?.fullName).toBe('Senior Product Designer');
    expect(unsure).toEqual([{ field: 'contact.fullName', reason: 'It wasn’t set as a heading' }]);
  });

  it('never takes a role set as a heading for the name', () => {
    const { profile } = parseResume(lines('# EXPERIENCE', '# Senior Designer', 'Parcel'));

    expect(profile.contact?.fullName).toBe('');
  });

  it('writes a name set in capitals the way names are written, and asks to check it', () => {
    const ada = parseResume(lines('# ADA OKAFOR', 'ada@example.com'));
    const mary = parseResume(lines("# MARY-JANE O'NEIL", 'mary@example.com'));

    expect(ada.profile.contact?.fullName).toBe('Ada Okafor');
    expect(ada.unsure).toEqual([
      { field: 'contact.fullName', reason: 'Changed from all capitals' },
    ]);
    expect(mary.profile.contact?.fullName).toBe("Mary-Jane O'Neil");
  });

  it("finds where a name set in spaced letters breaks, from the file's name or the email", () => {
    const fromFile = parseResume(lines('# A D A O K A F O R', 'hello@example.com'), {
      fileName: 'Ada_Okafor_Resume_2025.pdf',
    });
    const fromEmail = parseResume(lines('# A D A O K A F O R', 'ada.okafor@example.com'));

    expect(fromFile.profile.contact?.fullName).toBe('Ada Okafor');
    expect(fromFile.unsure).toEqual([
      { field: 'contact.fullName', reason: 'Changed from all capitals' },
    ]);
    expect(fromEmail.profile.contact?.fullName).toBe('Ada Okafor');
  });

  it('takes the name under a job title set the same way, and the title for the headline', () => {
    const titled = parseResume(
      lines('# PRODUCT DESIGNER', '# A D A O K A F O R', 'ada@example.com'),
      {
        fileName: 'Ada Okafor CV.pdf',
      },
    );
    const surname = parseResume(lines('# Tomi Driver', 'tomi@example.com'));

    expect(titled.profile.contact?.fullName).toBe('Ada Okafor');
    expect(titled.profile.headline).toBe('PRODUCT DESIGNER');
    // A surname that is also a job word, with no other name in the header.
    expect(surname.profile.contact?.fullName).toBe('Tomi Driver');
  });

  it('takes the name and the headline from one line that holds both, a comma between', () => {
    const { profile, unsure } = parseResume(
      lines('# Ada Okafor, Senior Product Designer', '+234 800 000 0000, ada@example.com'),
    );

    expect(profile.contact?.fullName).toBe('Ada Okafor');
    expect(profile.headline).toBe('Senior Product Designer');
    expect(unsure).toEqual([]);
    // A place, or a role and its company, stays whole.
    const placed = parseResume(
      lines('# Ada Okafor', 'Port Harcourt, Nigeria', 'Product Designer, Kumo'),
    ).profile;
    expect(placed.contact?.fullName).toBe('Ada Okafor');
    expect(placed.contact?.location).toMatchObject({ city: 'Port Harcourt', country: 'Nigeria' });
    expect(placed.headline).toBe('');
  });

  it('never takes a label above the name, an address or a number of years for the headline', () => {
    const headline = (...header: string[]) => parseResume(lines(...header)).profile.headline;

    expect(headline('OPEN TO WORK', '# Ada Okafor', 'ada@example.com')).toBe('');
    expect(headline('# Ada Okafor', '22 Allen Avenue', 'ada@example.com')).toBe('');
    expect(headline('# Ada Okafor', 'Lagos · 9 years of experience')).toBe('');
  });

  it('takes a job title above the name or below it, and a phrase below it', () => {
    const below = (line: string) => parseResume(lines('# Ada Okafor', line)).profile.headline;
    const above = (line: string) =>
      parseResume(lines(line, '# Ada Okafor', 'ada@example.com')).profile.headline;

    expect(above('DATA ANALYST')).toBe('DATA ANALYST');
    expect(above('CEO')).toBe('CEO');
    for (const title of ['Software Engineering Student', 'Photographer', 'Lawyer']) {
      expect(below(title)).toBe(title);
    }
    // Below the name, a phrase is one too, though it names no job word fillfree knows.
    for (const phrase of ['Product Owner', 'Full-Stack Dev', 'Building tools for designers']) {
      expect(below(phrase)).toBe(phrase);
    }
  });

  it('reads a name set a word to a line as one, without the symbols set around it for show', () => {
    const capitals = parseResume(lines('# ADA', '# OKAFOR', 'ada@example.com'));
    const coded = parseResume(lines('# <Ada', '# Okafor/>', 'ada@example.com'));

    expect(capitals.profile.contact?.fullName).toBe('Ada Okafor');
    expect(capitals.unsure).toEqual([
      { field: 'contact.fullName', reason: 'Changed from all capitals' },
    ]);
    expect(coded.profile.contact?.fullName).toBe('Ada Okafor');
    expect(coded.unsure).toEqual([]);
    expect(parseResume(lines('# {Ada Okafor}', 'ada@example.com')).profile.contact?.fullName).toBe(
      'Ada Okafor',
    );
    // A job word under a name of one word isn't part of it, and the name isn't guessed.
    const titled = parseResume(lines('# OKAFOR', '# DESIGNER', 'ada@example.com')).profile;
    expect(titled.contact?.fullName).toBe('');
  });

  it('keeps a name set in spaced letters run together when nothing says where it breaks', () => {
    const { profile, unsure } = parseResume(lines('# A D A O K A F O R', 'hello@example.com'), {
      fileName: 'resume.pdf',
    });

    expect(profile.contact?.fullName).toBe('Adaokafor');
    expect(unsure).toEqual([{ field: 'contact.fullName', reason: 'Joined from spaced letters' }]);
    // A label set that way, which isn't the name, isn't the headline either.
    expect(parseResume(lines('# Ada Okafor', 'L I N K S\tada.example.com')).profile.headline).toBe(
      '',
    );
    // Nor is one taken over a name set the usual way.
    expect(
      parseResume(lines('# P R O D U C T D E S I G N E R', '# Ada Okafor', 'hello@example.com'))
        .profile.contact?.fullName,
    ).toBe('Ada Okafor');
  });
});

describe('reading a summary set under the name, with no heading', () => {
  const PARAGRAPH = 'Designer of tools for small clinics, with six years of field work behind it.';

  it('reads the paragraph under the contact line as the summary', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        'ada@example.com · Portfolio',
        'Product designer with six years of work on tools for small clinics. I map',
        'how nurses work before I draw, and test every change with them in the',
        'room.',
        '# EXPERIENCE',
        'Product Designer, Kumo\t2021 – now',
      ),
    );

    expect(profile.summary).toBe(
      'Product designer with six years of work on tools for small clinics. I map how nurses work ' +
        'before I draw, and test every change with them in the room.',
    );
    expect(profile.headline).toBe('');
    expect(profile.experience).toHaveLength(1);
  });

  it('keeps a place after the paragraph, and a short line under the name as the headline', () => {
    const placed = parseResume(
      lines('# Ada Okafor', 'ada@example.com', PARAGRAPH, 'Accra, Ghana', '# SKILLS', 'Figma'),
    ).profile;
    expect(placed.summary).toBe(PARAGRAPH);
    expect(placed.contact?.location).toMatchObject({ city: 'Accra', country: 'Ghana' });
    // A sentence after a line that isn't the paragraph's isn't the summary either.
    const runOn = parseResume(
      lines(
        '# Ada Okafor',
        'ada@example.com',
        PARAGRAPH,
        'WHERE I HAVE WORKED',
        'Led the redesign of the intake flow used by nurses in four clinics.',
      ),
    ).profile;
    expect(runOn.summary).toBe(PARAGRAPH);

    const tagged = parseResume(
      lines('# Ada Okafor', 'Building tools for clinics', 'ada@example.com'),
    ).profile;
    expect(tagged.headline).toBe('Building tools for clinics');
    expect(tagged.summary).toBe('');
  });

  it('never takes an address or a line of contact details for the paragraph', () => {
    const read = (line: string) =>
      parseResume(lines('# Ada Okafor', 'ada@example.com', line, '# SKILLS', 'Figma')).profile;

    // Abbreviations end in a full stop, but a line with few lowercase words isn't prose.
    expect(read('1234 W. Elm St., Apt. 5, Chicago, IL 60601').summary).toBe('');
    // Parts set apart are contact details, which are still read.
    const linked = read(
      'Chicago, IL | Open to relocation | Available from Jan. 2027 | github.com/ada',
    );
    expect(linked.summary).toBe('');
    expect(linked.contact?.location).toMatchObject({ city: 'Chicago', region: 'IL' });
    expect(linked.links?.map(({ url }) => url)).toEqual(['github.com/ada']);
    // A link in the paragraph is read too.
    const paragraph =
      'Designer of tools for small clinics; my work is at ada.dev, with six years behind it.';
    const told = read(paragraph);
    expect(told.summary).toBe(paragraph);
    expect(told.links?.map(({ url }) => url)).toEqual(['ada.dev']);
  });

  it('leaves a summary section the summary', () => {
    const { profile } = parseResume(
      lines('# Ada Okafor', 'ada@example.com', PARAGRAPH, '# SUMMARY', 'Designer who ships small.'),
    );
    expect(profile.summary).toBe('Designer who ships small.');
  });
});

describe('finding where they live', () => {
  const location = (...texts: string[]) => parseResume(lines(...texts)).profile.contact?.location;

  it('tells a country from a region', () => {
    expect(location('# Kofi Mensah', 'kofi@example.com · Accra, Ghana')).toEqual({
      ...nowhere,
      city: 'Accra',
      country: 'Ghana',
    });
    expect(location('# Lee Park', 'lee@example.com · Toronto, Ontario, Canada')).toEqual({
      city: 'Toronto',
      region: 'Ontario',
      country: 'Canada',
    });
  });

  it('asks about a name that is a country and also a state', () => {
    const atlanta = parseResume(lines('# Jane Doe', 'jane@example.com · Atlanta, Georgia'));
    const savannah = parseResume(lines('# Jane Doe', 'jane@example.com · Savannah, Georgia, USA'));

    expect(atlanta.profile.contact?.location).toEqual({
      ...nowhere,
      city: 'Atlanta',
      region: 'Georgia',
    });
    expect(atlanta.unsure).toEqual([
      { field: 'contact.location', reason: 'It may be a state or a country' },
    ]);
    expect(savannah.profile.contact?.location).toEqual({
      city: 'Savannah',
      region: 'Georgia',
      country: 'USA',
    });
    expect(savannah.unsure).toEqual([]);
  });

  it('never reads a role and its company as a place, even beside an email address', () => {
    const { profile } = parseResume(
      lines('# Jane Doe', 'Senior Engineer, Acme · jane@example.com'),
    );

    expect(profile.contact?.location).toEqual(nowhere);
  });

  it('reads a place in the header only when it ends in a country or a short code', () => {
    expect(location('# Mei Tanaka', 'Osaka, Japan')).toEqual({
      ...nowhere,
      city: 'Osaka',
      country: 'Japan',
    });
    expect(location('# Alex Rivera', 'Portland, OR')).toEqual({
      ...nowhere,
      city: 'Portland',
      region: 'OR',
    });
    expect(location('# Alex Rivera', 'Product Designer, Parcel')).toEqual(nowhere);
  });

  it('reads a place after the label some resumes give it, and only a place', () => {
    expect(location('# Kofi Mensah', 'LOCATION: Kumasi, Ghana', 'EMAIL: kofi@example.com')).toEqual(
      { ...nowhere, city: 'Kumasi', country: 'Ghana' },
    );
    expect(location('# Kofi Mensah', '# CONTACT', 'Address: Tamale, Northern Region')).toEqual({
      ...nowhere,
      city: 'Tamale',
      region: 'Northern Region',
    });
    // Another label's list isn't one, even in a contact section, where a place needs no country.
    expect(location('# Kofi Mensah', '# CONTACT', 'Languages: English, Twi')).toEqual(nowhere);
  });
});

describe('finding links, email and phone', () => {
  it('reads the email and links a header sets as words over their addresses', () => {
    const linked = (text: string, ...links: string[]): ResumeLine => ({
      text,
      heading: false,
      bold: false,
      links,
    });
    const { profile } = parseResume([
      ...lines('# Ada Okafor'),
      linked(
        'Email | LinkedIn | linkedin.com/in/ada | github.com/ada-okafor-example',
        'mailto:ada.okafor@example.com',
        'https://www.linkedin.com/in/ada-okafor-example/',
      ),
      ...lines('# EXPERIENCE', 'Product Designer, Kumo\t2021 to now'),
    ]);

    expect(profile.contact?.email).toBe('ada.okafor@example.com');
    // A link's own address wins over a shortened one on its site; an address with no link over it
    // still counts.
    expect(profile.links?.map(({ url }) => url)).toEqual([
      'https://www.linkedin.com/in/ada-okafor-example/',
      'github.com/ada-okafor-example',
    ]);
    expect(profile.headline).toBe('');
  });

  it("reads a link's email as a person would: decoded, and the first when it names two", () => {
    const emailOf = (link: string) =>
      parseResume([
        ...lines('# Ada Okafor'),
        { text: 'Email · LinkedIn', heading: false, bold: false, links: [link] },
      ]).profile.contact?.email;

    expect(emailOf('mailto:ada.okafor%2Bjobs@example.com')).toBe('ada.okafor+jobs@example.com');
    expect(emailOf('mailto:ada@example.com,team@example.com?subject=Hello')).toBe(
      'ada@example.com',
    );
    // A path that isn't an address after decoding, as with a broken escape, gives none.
    expect(emailOf('mailto:ada%ZZ@example.com')).toBe('');
  });

  it('takes an email written out over one set as a link, and no address from a bullet', () => {
    const { profile } = parseResume([
      ...lines(
        '# Ada Okafor',
        'ada@example.com',
        '# EXPERIENCE',
        'Product Designer, Kumo\t2021 to now',
      ),
      {
        text: '• Wrote the guide',
        heading: false,
        bold: false,
        links: ['mailto:other@example.com'],
      },
    ]);

    expect(profile.contact?.email).toBe('ada@example.com');
    expect(profile.links).toEqual([]);
  });

  it('takes web addresses, never dotted names like Node.js or a degree', () => {
    const { profile } = parseResume(
      lines(
        '# Jane Doe',
        'Engineer · Node.js · M.Sc · ASP.NET · jane@example.com',
        'janedoe.design · LinkedIn.com/in/JaneDoe · https://jane.example/work',
      ),
    );

    expect(profile.links?.map(({ kind, url }) => [kind, url])).toEqual([
      ['website', 'janedoe.design'],
      ['linkedin', 'LinkedIn.com/in/JaneDoe'],
      ['website', 'https://jane.example/work'],
    ]);
    expect(profile.headline).toBe('Engineer');
  });

  it('takes the phone and email from the header and contact details only', () => {
    const { profile } = parseResume(
      lines(
        '# Jane Doe',
        '# EXPERIENCE',
        'Grew users to 12 000 000',
        '# REFERENCES',
        'Sam Lee, sam.lee@example.com',
      ),
    );

    expect(profile.contact?.phone).toBe('');
    expect(profile.contact?.email).toBe('');
  });

  it('keeps a phone number whole when it starts with a bracket', () => {
    const phone = (line: string) => parseResume(lines('# Ada Okafor', line)).profile.contact?.phone;

    expect(phone('(+234)8001234567 | ada@example.com')).toBe('(+234)8001234567');
    expect(phone('ada@example.com · (555) 010-0200')).toBe('(555) 010-0200');
    // A number all in brackets loses the bracket that would stand alone.
    expect(phone('Phone (+234 800 000 0000)')).toBe('+234 800 000 0000');
    // Years in brackets are still no phone.
    expect(phone('Lagos, Nigeria (2019 - 2021)')).toBe('');
  });
});

describe('reading lists', () => {
  it('reads skills under the labels some resumes group them by', () => {
    const { profile } = parseResume(
      lines('# SKILLS', 'Tools: Figma, Sketch', 'Methods: user research'),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual(['Figma', 'Sketch', 'user research']);
  });

  it("takes a label of a few words off its group's first skill, and a closing full stop off its last", () => {
    const { profile } = parseResume(
      lines(
        '# SKILLS',
        // Longer than 30 characters, and with a hyphen.
        'Photogrammetry and Retopology Tools: Meshroom, RealityScan, Instant Meshes.',
        'Hand-Drawn Animation: Toon Boom, TVPaint.',
        // Letters with a full stop after each keep theirs.
        'Writing: scripts, storyboards, S.E.O.',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Meshroom',
      'RealityScan',
      'Instant Meshes',
      'Toon Boom',
      'TVPaint',
      'scripts',
      'storyboards',
      'S.E.O.',
    ]);
    // A colon after a column gap belongs to the skill there, not to a label.
    expect(
      parseResume(lines('# SKILLS', 'Engines\tGodot: shaders, Unity')).profile.skills?.map(
        ({ name }) => name,
      ),
    ).toEqual(['Godot: shaders', 'Unity']);
  });

  it('leaves out prose among the skills: a sentence after a list, or a paragraph', () => {
    const { profile } = parseResume(
      lines(
        '# SKILLS',
        'Tools: Ableton, Blender, Reaper; I map how nurses work before I draw any of the screens.',
        'Sound design and the mixing of field recordings for small theatre groups, with a focus',
        'on dialogue.',
        // A list in lowercase is no prose, and a semicolon in brackets splits nothing.
        'sculpting, rigging, retopology, texture painting, scene lighting',
        'Houdini (rigid bodies; pyro), Nuke',
        // Small words in a list's items are no prose either.
        'Motion design and compositing, Design of Experiments, Statistics for Engineers',
        // But a line whose sentence runs on into prose is.
        'Sound design for small theatre groups, live mixing, and touring',
        'with them across the region for six years.',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Ableton',
      'Blender',
      'Reaper',
      'sculpting',
      'rigging',
      'retopology',
      'texture painting',
      'scene lighting',
      'Houdini (rigid bodies; pyro)',
      'Nuke',
      'Motion design and compositing',
      'Design of Experiments',
      'Statistics for Engineers',
    ]);
  });

  it('joins a skill that wraps onto the next line, and leaves out the "and" before the last', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# SKILLS',
        'Site surveys, costing, and design',
        'for small budgets',
        'Tools: Revit, Rhino, Lumion, Concept and',
        'massing studies.',
        'sketching',
        'model making',
        'Rendering: V-Ray, Enscape.',
        'in Twinmotion for walkthroughs',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Site surveys',
      'costing',
      'design for small budgets',
      'Revit',
      'Rhino',
      'Lumion',
      'Concept and massing studies',
      // One skill a line in lowercase stays one skill a line.
      'sketching',
      'model making',
      // A list that ends with a full stop ends there, though the next line starts with "in".
      'V-Ray',
      'Enscape',
      'in Twinmotion for walkthroughs',
    ]);
  });

  it('joins brackets that close on the next line to the skill that opened them', () => {
    const { profile } = parseResume(
      lines(
        '# Ada Okafor',
        '# SKILLS',
        // A table of skills read row by row: the first cell's brackets close a row down.
        'Modelling (Revit, Rhino,\tSketching (pencil)',
        'SketchUp)',
        'Costing (bills of quantities,',
        'tenders), site visits',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Modelling (Revit, Rhino, SketchUp)',
      'Sketching (pencil)',
      'Costing (bills of quantities, tenders)',
      'site visits',
    ]);
  });

  it("reads a label in a column of its own as a label, and a skill's brackets as part of it", () => {
    const { profile } = parseResume(
      lines(
        '# SKILLS',
        'Languages\tPython, TypeScript, Go',
        'Sound\tAbleton (warping, sidechain), Reaper (scripts, routing)',
        // Two skills side by side, and a group in brackets on a line of its own.
        'Figma\tSketch',
        '(Sculpting, Rigging)',
      ),
    );

    expect(profile.skills?.map(({ name }) => name)).toEqual([
      'Python',
      'TypeScript',
      'Go',
      'Ableton (warping, sidechain)',
      'Reaper (scripts, routing)',
      'Figma',
      'Sketch',
      'Sculpting',
      'Rigging',
    ]);
  });

  it('reads how well they speak each language, however it is set', () => {
    const { profile } = parseResume(lines('# LANGUAGES', 'French – fluent', 'German: basic'));

    expect(profile.languages).toEqual([
      { id: 'language-0', name: 'French', proficiency: 'fluent' },
      { id: 'language-1', name: 'German', proficiency: 'basic' },
    ]);
    expect(
      parseResume(lines('# LANGUAGES', 'Yoruba (native, spoken and written), English')).profile
        .languages,
    ).toEqual([
      { id: 'language-0', name: 'Yoruba', proficiency: 'native, spoken and written' },
      { id: 'language-1', name: 'English', proficiency: '' },
    ]);
  });

  it("reads a language's level set on its own, after the language", () => {
    expect(
      parseResume(
        lines(
          '# LANGUAGES',
          'Swahili',
          'C1',
          'Hausa, Native',
          'Igbo',
          'Limited working proficiency',
          'Twi',
        ),
      ).profile.languages,
    ).toEqual([
      { id: 'language-0', name: 'Swahili', proficiency: 'C1' },
      { id: 'language-1', name: 'Hausa', proficiency: 'Native' },
      { id: 'language-2', name: 'Igbo', proficiency: 'Limited working proficiency' },
      { id: 'language-3', name: 'Twi', proficiency: '' },
    ]);
  });

  it("reads a language's level before a list's closing full stop", () => {
    expect(
      parseResume(lines('# LANGUAGES', 'Swahili (fluent), Hausa (basic).')).profile.languages,
    ).toEqual([
      { id: 'language-0', name: 'Swahili', proficiency: 'fluent' },
      { id: 'language-1', name: 'Hausa', proficiency: 'basic' },
    ]);
  });

  it('never takes a line set as a heading that names no language, such as a footer, for one', () => {
    expect(
      parseResume(
        lines('# LANGUAGES', 'Swahili (Native)', '# Hausa', 'Twi (A2)', '# </PRODUCT DESIGNER>'),
      ).profile.languages,
    ).toEqual([
      { id: 'language-0', name: 'Swahili', proficiency: 'Native' },
      { id: 'language-1', name: 'Hausa', proficiency: '' },
      { id: 'language-2', name: 'Twi', proficiency: 'A2' },
    ]);
  });
});
