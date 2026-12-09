import { describe, expect, it } from 'vitest';
import { blocksOf, colonBlocksOf } from './blocks';
import type { ResumeLine } from './text';

const lines = (...texts: string[]): ResumeLine[] =>
  texts.map((text) => ({ text, heading: false, bold: false }));

const now = (start: string) => ({ start, end: null, current: true });
const span = (start: string, end: string) => ({ start, end, current: false });

describe('splitting a section into roles and degrees', () => {
  it('starts a role at a line with its dates after a gap, with the bullets below it', () => {
    expect(
      blocksOf(
        lines(
          'Senior Product Designer, Parcel\t2021 to now',
          '• Led the checkout redesign, lifting completed orders by 18%',
          '• Built the design system the web and app teams',
          'share',
          'Product Designer, Tessel\t2017 to 2021',
          '• Designed the onboarding flow for new shops',
        ),
      ),
    ).toEqual([
      {
        heading: 'Senior Product Designer, Parcel',
        subtitle: '',
        place: '',
        link: '',
        range: now('2021'),
        datesUnclear: false,
        highlights: [
          'Led the checkout redesign, lifting completed orders by 18%',
          'Built the design system the web and app teams share',
        ],
      },
      {
        heading: 'Product Designer, Tessel',
        subtitle: '',
        place: '',
        link: '',
        range: span('2017', '2021'),
        datesUnclear: false,
        highlights: ['Designed the onboarding flow for new shops'],
      },
    ]);
  });

  it('takes the text after a bullet glyph set on a line of its own, and no empty bullet', () => {
    expect(
      blocksOf(
        lines('Data Analyst, Bolu Stores\t2020 to now', '•', 'Built the weekly dashboard', '-'),
      ),
    ).toMatchObject([{ highlights: ['Built the weekly dashboard'] }]);
  });

  it('takes the text after each mark that templates set bullets with', () => {
    // Dots, squares, diamonds, arrows and ticks, and Word's Symbol and Wingdings bullets as the
    // private-use characters some PDFs keep them as.
    const marks = ['●', '○', '■', '◆', '►', '➢', '✓', '·', '\uF0B7', '\uF0A7', '\uF0D8'];
    expect(
      blocksOf(
        lines(
          'Data Analyst, Bolu Stores\t2020 to now',
          ...marks.map((mark) => `${mark} Built the weekly dashboard`),
        ),
      ),
    ).toMatchObject([{ highlights: marks.map(() => 'Built the weekly dashboard') }]);
  });

  it('reads the Word layout: the role, its place and dates below, then bullets with no marks', () => {
    expect(
      blocksOf(
        lines(
          'Product Designer, Kumo',
          'Osaka\t2021 to now',
          'Led the checkout redesign',
          'Launched the 2023 design system',
          'portfolio.example.com',
          'Visual Designer, Hikari',
          '2018 to 2021',
          'Designed the spring campaign',
        ),
      ),
    ).toEqual([
      {
        heading: 'Product Designer, Kumo',
        subtitle: '',
        place: 'Osaka',
        link: 'portfolio.example.com',
        range: now('2021'),
        datesUnclear: false,
        highlights: ['Led the checkout redesign', 'Launched the 2023 design system'],
      },
      {
        heading: 'Visual Designer, Hikari',
        subtitle: '',
        place: '',
        link: '',
        range: span('2018', '2021'),
        datesUnclear: false,
        highlights: ['Designed the spring campaign'],
      },
    ]);
  });

  it('reads a school or company first with its dates, and the degree or title on the line under it', () => {
    expect(
      blocksOf(
        lines(
          'University of Lagos\t2014 – 2018',
          'B.Sc. Naval Architecture',
          'Lagos Business School\t2019 – 2020',
          'MBA',
        ),
      ),
    ).toMatchObject([
      {
        heading: 'University of Lagos',
        subtitle: 'B.Sc. Naval Architecture',
        range: span('2014', '2018'),
      },
      { heading: 'Lagos Business School', subtitle: 'MBA', range: span('2019', '2020') },
    ]);
    expect(
      blocksOf(
        lines(
          'Parcel\t2019 – 2021',
          'Senior Designer',
          '• Led the checkout redesign',
          'Tessel\t2017 – 2019',
          'Designer',
          'Designed the onboarding flow',
        ),
      ),
    ).toMatchObject([
      { heading: 'Parcel', subtitle: 'Senior Designer', highlights: ['Led the checkout redesign'] },
      { heading: 'Tessel', subtitle: 'Designer', highlights: ['Designed the onboarding flow'] },
    ]);
  });

  it('reads the company under a title heading, and a title that starts with its role', () => {
    expect(
      blocksOf(
        lines(
          'Senior Product Designer\t2021 to now',
          'Parcel, Portland',
          '• Led the checkout redesign',
          'Atlas Freight\t2016 to 2021',
          'Head of Product',
          'Ran the roadmap',
        ),
      ),
    ).toMatchObject([
      {
        heading: 'Senior Product Designer',
        subtitle: 'Parcel, Portland',
        highlights: ['Led the checkout redesign'],
      },
      { heading: 'Atlas Freight', subtitle: 'Head of Product', highlights: ['Ran the roadmap'] },
    ]);
  });

  it('keeps the first bullet a bullet, under a heading that is a title or a company alone', () => {
    expect(
      blocksOf(lines('Senior Designer\t2019 – 2021', 'Led the checkout redesign', 'Ran research')),
    ).toMatchObject([
      {
        heading: 'Senior Designer',
        subtitle: '',
        highlights: ['Led the checkout redesign', 'Ran research'],
      },
    ]);
    expect(blocksOf(lines('Parcel\t2019 – 2021', 'Led the checkout redesign'))).toMatchObject([
      { heading: 'Parcel', subtitle: '', highlights: ['Led the checkout redesign'] },
    ]);
  });

  it("keeps a role whose dates it can't read after a gap, and reads the section as dated", () => {
    expect(
      blocksOf(
        lines(
          'Barista, Bean There\tSummer 2019 – Fall 2020',
          'Trained new staff',
          'Bean There\t2021 – 2022',
          'Shift Lead',
          'Ran the morning shift',
        ),
      ),
    ).toMatchObject([
      { heading: 'Barista, Bean There', datesUnclear: true, highlights: ['Trained new staff'] },
      {
        heading: 'Bean There',
        subtitle: 'Shift Lead',
        range: span('2021', '2022'),
        highlights: ['Ran the morning shift'],
      },
    ]);
  });

  it("keeps a role whose dates below it can't be read, and marks them unclear", () => {
    expect(
      blocksOf(
        lines(
          'Shift Lead, Bean There',
          'Spring 2021',
          '• Ran the morning shift',
          'Barista, Bean There',
          'Summer 2019 – Fall 2020',
          '• Trained new staff',
        ),
      ),
    ).toMatchObject([
      { heading: 'Shift Lead, Bean There', range: undefined, datesUnclear: true },
      { heading: 'Barista, Bean There', range: undefined, datesUnclear: true },
    ]);
  });
});

describe('joining a bullet that wraps onto the next line', () => {
  it('joins a line that carries on a phrase cut at a comma, a word like "with", or in a bracket', () => {
    expect(
      blocksOf(
        lines(
          'Data Analyst, Bolu Stores\t2020 to now',
          'Built the weekly dashboard for the buying,',
          'Finance and Ops teams.',
          'Cut the month-end close from five days to two with',
          'Airtable and a shared checklist.',
          'Rebuilt the stock report (sales, returns,',
          'Transfers) in one sheet.',
          'Wrote the pricing engine in C++',
          'Secured the finance team buy-in',
          'Published the stock guide at stockguide.example/',
          'Trained 4 new analysts.',
        ),
      ),
    ).toMatchObject([
      {
        highlights: [
          'Built the weekly dashboard for the buying, Finance and Ops teams.',
          'Cut the month-end close from five days to two with Airtable and a shared checklist.',
          'Rebuilt the stock report (sales, returns, Transfers) in one sheet.',
          'Wrote the pricing engine in C++',
          'Secured the finance team buy-in',
          'Published the stock guide at stockguide.example/',
          'Trained 4 new analysts.',
        ],
      },
    ]);
  });

  it("joins a line with no mark under a marked bullet that hasn't ended its sentence", () => {
    expect(
      blocksOf(
        lines(
          'Data Analyst, Bolu Stores\t2020 to now',
          '• Built the weekly dashboard the regional managers open every',
          'Monday before the planning call.',
          '• Moved the stock counts into one shared sheet.',
          'Stock Planner, a tool the buyers use to plan orders.',
          '• Trained 4 new analysts',
          'Tools used: Airtable, Looker',
        ),
      ),
    ).toMatchObject([
      {
        highlights: [
          'Built the weekly dashboard the regional managers open every Monday before the planning call.',
          'Moved the stock counts into one shared sheet.',
          'Stock Planner, a tool the buyers use to plan orders.',
          'Trained 4 new analysts',
          'Tools used: Airtable, Looker',
        ],
      },
    ]);
  });

  it('starts a bullet with the line after a mark set alone, though it starts in lowercase', () => {
    expect(
      blocksOf(
        lines(
          'Data Analyst, Bolu Stores\t2020 to now',
          '•',
          'Built the weekly dashboard',
          '•',
          'ran the stock counts',
        ),
      ),
    ).toMatchObject([{ highlights: ['Built the weekly dashboard', 'ran the stock counts'] }]);
  });
});

describe("finding a block's place where its layout sets it", () => {
  it('reads a place on its own line under a heading that carries its dates', () => {
    expect(
      blocksOf(
        lines(
          'Operations Lead — Swift Parcels\tMar 2019 – Jun 2021',
          'Accra, Ghana',
          'Planned the routes for 12 vans.',
          'B.Sc. Geography, Example State University\t2014',
          'Cape Coast, Ghana',
        ),
      ),
    ).toMatchObject([
      {
        heading: 'Operations Lead — Swift Parcels',
        place: 'Accra, Ghana',
        highlights: ['Planned the routes for 12 vans.'],
      },
      {
        heading: 'B.Sc. Geography, Example State University',
        place: 'Cape Coast, Ghana',
        highlights: [],
      },
    ]);
  });

  it("takes a place set at the right of a bullet's row, when the block has none", () => {
    expect(
      blocksOf(
        lines(
          'Swift Parcels, Operations Lead\t03/2019 – present',
          '• Planned the routes for 12 vans\tAccra, Ghana',
          '• Kept the dispatch log.\tKumasi, Ghana',
        ),
      ),
    ).toMatchObject([
      {
        place: 'Accra, Ghana',
        highlights: ['Planned the routes for 12 vans', 'Kept the dispatch log.\tKumasi, Ghana'],
      },
    ]);
  });

  it("takes no tech stack for a place, and only a role's first bullet's row", () => {
    expect(
      blocksOf(
        lines(
          'Fleet Analyst — Swift Parcels\tMar 2012 – Jun 2014',
          'Elixir, Phoenix',
          '• Built a price tracker\tElixir, Phoenix',
          '• Ran the nightly jobs\tAccra, Ghana',
        ),
      ),
    ).toMatchObject([
      {
        place: '',
        highlights: [
          'Elixir, Phoenix',
          'Built a price tracker\tElixir, Phoenix',
          'Ran the nightly jobs\tAccra, Ghana',
        ],
      },
    ]);
    // A project is nowhere: its lines stay its own.
    expect(
      blocksOf(
        lines('Price Tracker — Swift Parcels\t2021', 'Accra, Ghana', '• Built it\tKumasi, Ghana'),
        { boldStarts: true, places: false },
      ),
    ).toMatchObject([{ place: '', highlights: ['Accra, Ghana', 'Built it\tKumasi, Ghana'] }]);
  });

  it('reads a heading led by its dates that wraps after a comma', () => {
    expect(
      blocksOf(
        lines(
          'Sep 2010 – Jun 2014\tB.Sc. Geography, Example State University,',
          'Ghana',
          'Mar 2015 – Present\tSenior Product Designer,',
          'Kumo',
          'Planned the routes for 12 vans.',
        ),
      ),
    ).toMatchObject([
      { heading: 'B.Sc. Geography, Example State University', place: 'Ghana', highlights: [] },
      {
        heading: 'Senior Product Designer, Kumo',
        place: '',
        highlights: ['Planned the routes for 12 vans.'],
      },
    ]);
  });
});

describe('leaving out a label for a part of a role', () => {
  it('leaves out "Projects", "Key achievements:" and the like, wherever they come in the role', () => {
    expect(
      blocksOf(
        lines(
          'Operations Lead — Swift Parcels\tMar 2019 – Jun 2021',
          'Projects',
          'Route Planner, a tool the dispatchers use.',
          '• Planned the routes for 12 vans',
          'Key achievements:',
          '• Kept the dispatch log.',
          'MAIN DUTIES',
          '• Trained 4 new dispatchers.',
          // The same words in lowercase are a bullet that wrapped, not a label.
          '• Moved the dispatch board to shared',
          'work',
          '• Tracked the fleet’s weekly',
          'results',
        ),
      ),
    ).toMatchObject([
      {
        highlights: [
          'Route Planner, a tool the dispatchers use.',
          'Planned the routes for 12 vans',
          'Kept the dispatch log.',
          'Trained 4 new dispatchers.',
          'Moved the dispatch board to shared work',
          'Tracked the fleet’s weekly results',
        ],
      },
    ]);
  });
});

describe('reading a line and its place over a line and its dates', () => {
  it('reads each pair as one role, the line above its dates as its other half', () => {
    expect(
      blocksOf(
        lines(
          'Kumo\tLagos, Nigeria',
          'Product Designer\tApr 2021 - Present',
          '• Redesigned onboarding',
          'Parcel\tRemote',
          'Designer\tJan 2019 - Mar 2021',
        ),
      ),
    ).toMatchObject([
      {
        heading: 'Product Designer',
        subtitle: 'Kumo',
        place: 'Lagos, Nigeria',
        range: now('2021-04'),
        highlights: ['Redesigned onboarding'],
      },
      {
        heading: 'Designer',
        subtitle: 'Parcel',
        place: 'Remote',
        range: span('2019-01', '2021-03'),
      },
    ]);
  });

  it('keeps a role and its company over a place and its dates as it was', () => {
    // "Kumo" may be a place or a company, so this isn't such a pair; nor is "Kumo, Inc.".
    expect(blocksOf(lines('Product Designer\tKumo', 'Lagos\t2021 to now'))).toMatchObject([
      { heading: 'Product Designer\tKumo', place: 'Lagos', range: now('2021') },
    ]);
    expect(blocksOf(lines('Product Designer\tKumo, Inc.', 'Lagos\t2021 to now'))).toMatchObject([
      { heading: 'Product Designer\tKumo, Inc.', place: 'Lagos', range: now('2021') },
    ]);
    // A state's code after the comma is still a place.
    expect(blocksOf(lines('Kumo\tDenver, CO', 'Designer\t2021 to now'))).toMatchObject([
      { heading: 'Designer', subtitle: 'Kumo', place: 'Denver, CO' },
    ]);
  });

  it('keeps a role set the other way, dates on its first line, as it was', () => {
    expect(
      blocksOf(
        lines('Product Designer, Kumo\t2021 to now', 'Lagos\tRemote', 'Designer\t2019 to 2021'),
      ),
    ).toMatchObject([{ heading: 'Product Designer, Kumo' }, { heading: 'Designer' }]);
  });
});

describe('reading degrees written "School: Field [year]: notes"', () => {
  it("leaves a school's line with its dates or place after a colon to the usual reading", () => {
    // These are a school's line over its degree, which blocksOf reads.
    expect(
      colonBlocksOf(lines('Stanford University: Sep 2018 – Jun 2022', 'B.S. Naval Architecture')),
    ).toBeUndefined();
    expect(
      colonBlocksOf(lines('University of Lagos: Lagos, Nigeria', 'B.Sc. Design')),
    ).toBeUndefined();
    // Nor does a school and a bare course claim it, with nothing to show it's a degree.
    expect(colonBlocksOf(lines('University of Lagos: Design'))).toBeUndefined();
    // A degree's name, a year in brackets, or what it covered does.
    expect(colonBlocksOf(lines('University of Lagos: B.Sc. Design'))).toHaveLength(1);
    expect(colonBlocksOf(lines('University of Lagos: Design [2020]'))).toHaveLength(1);
    expect(colonBlocksOf(lines('University of Lagos: Design: Studio work.'))).toHaveLength(1);
  });

  it('keeps a bulleted line under a degree as a note, though it is written as one', () => {
    const [degree, ...rest] =
      colonBlocksOf(
        lines(
          'University of Lagos: B.Sc. Design [2020]',
          "• Honors: Dean's List (2019)",
          '- Thesis: Accessible forms [2020]',
        ),
      ) ?? [];

    expect(rest).toEqual([]);
    // A section that starts with a bullet is read as blocks are.
    expect(colonBlocksOf(lines('• University of Lagos: B.Sc. Design [2020]'))).toBeUndefined();
    expect(degree?.highlights).toEqual([
      "Honors: Dean's List (2019)",
      'Thesis: Accessible forms [2020]',
    ]);
  });
});
