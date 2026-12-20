import { describe, expect, it } from 'vitest';
import { PAGE_TEXT_RULE } from '../ai/prompt';
import { scriptedProvider } from '../ai/scripted-provider';
import { Profile } from '../profiles/profile';
import { asksFor, checkedFills, fillTask, type Fill } from './ai-fill';

/* A made-up person's resume, as fillfree's readers give its text. */
const RESUME = [
  'ADA OKAFOR',
  'Product Designer',
  'ada.okafor@example.com · Lagos, Nigeria',
  'EXPERIENCE',
  'Parcel, Senior Designer',
  'Summer 2019 – March 2021',
  'Led the checkout redesign',
  'Kumo — Designer',
  '04/2017 to 2019',
  'EDUCATION',
  'University of Lagos',
  'B.Sc. Naval Architecture, 2013 – 2017',
  'SKILLS',
  'Figma · Prototyping · User research',
].join('\n');

const profile = Profile.parse({
  id: 'profile-1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Product Designer',
  contact: { fullName: 'Ada Okafor', email: 'ada.okafor@example.com' },
  experience: [
    { id: 'experience-0', title: 'Parcel', company: 'Senior Designer', start: null, end: null },
    { id: 'experience-1', title: 'Designer', company: 'Kumo', start: '2017-04', end: '2019' },
  ],
  education: [
    { id: 'education-0', institution: 'University of Lagos', start: '2013', end: '2017' },
  ],
});

const unsure = [
  { field: 'contact.fullName', reason: 'changed from all capitals' },
  {
    field: 'experience.experience-0.title',
    reason: 'check which is the role and which the company',
  },
  { field: 'experience.experience-0.dates', reason: 'the dates were unclear' },
];

describe('what fillfree asks an AI to fill from the resume', () => {
  it('asks about what code doubted or missed, and nothing it read cleanly', () => {
    expect(asksFor(profile, unsure)).toEqual([
      {
        fields: ['contact.fullName'],
        read: '"Ada Okafor"',
        why: 'changed from all capitals',
        marks: 'contact.fullName',
      },
      { fields: ['headline'], read: 'nothing', why: 'nothing was read', marks: 'headline' },
      { fields: ['summary'], read: 'nothing', why: 'nothing was read', marks: 'summary' },
      {
        fields: ['experience.experience-0.title', 'experience.experience-0.company'],
        read: 'title "Parcel", company "Senior Designer"',
        why: 'check which is the role and which the company',
        marks: 'experience.experience-0.title',
      },
      {
        fields: ['experience.experience-0.start', 'experience.experience-0.end'],
        read: 'no dates',
        why: 'the dates were unclear',
        marks: 'experience.experience-0.dates',
      },
      {
        fields: [
          'education.education-0.degree',
          'education.education-0.field',
          'education.education-0.institution',
        ],
        read: 'degree nothing, field nothing, school "University of Lagos"',
        why: 'part of it was missing',
        marks: 'education.education-0.degree',
      },
      { fields: ['skills'], read: 'nothing', why: 'nothing was read', marks: 'skills' },
    ]);
  });

  it('asks nothing when code read everything and doubted none of it', () => {
    const whole = Profile.parse({
      ...profile,
      headline: 'Product Designer',
      summary: 'Designs checkouts.',
      experience: [profile.experience[1]],
      education: [{ ...profile.education[0], degree: 'B.Sc.', field: 'Naval Architecture' }],
      skills: [{ id: 'skill-0', name: 'Figma' }],
    });

    expect(asksFor(whole, [])).toEqual([]);
  });
});

describe('what fillfree keeps of what the AI fills (SPEC 2.4: never invent)', () => {
  const asks = asksFor(profile, unsure);
  const fill = (field: string, value: string, quote: string): Fill => ({ field, value, quote });

  it("keeps values that are in the resume's own words, however they're spaced or dashed", () => {
    const fills = [
      fill('experience.experience-0.title', 'Senior Designer', 'Parcel, Senior Designer'),
      fill('experience.experience-0.company', 'Parcel', 'Parcel,   Senior Designer'),
      fill('experience.experience-0.start', '2019', 'Summer 2019 - March 2021'),
      fill('experience.experience-0.end', '2021-03', 'Summer 2019 – March 2021'),
      fill('education.education-0.degree', 'B.Sc.', 'B.Sc. Naval Architecture, 2013 – 2017'),
      fill('skills', 'Figma', 'Figma · Prototyping · User research'),
      fill('skills', 'User research', 'Figma · Prototyping · User research'),
    ];

    expect(checkedFills(RESUME, asks, fills)).toEqual([
      fills[0],
      fills[1],
      fills[2],
      fills[3],
      fills[4],
      fills[5],
      fills[6],
    ]);
  });

  it("drops what isn't in the resume, what wasn't asked, and anything twice", () => {
    const fills = [
      // Made up: the quote isn't in the resume.
      fill('headline', 'Senior Product Designer', 'Senior Product Designer'),
      // The value isn't in its quote.
      fill('summary', 'Designs delightful checkouts', 'Led the checkout redesign'),
      // Not asked: code read the second role cleanly.
      fill('experience.experience-1.title', 'Designer', 'Kumo — Designer'),
      // A month the quote doesn't name, a year it doesn't hold, and a start that's still going.
      fill('experience.experience-0.start', '2019-06', 'Summer 2019 – March 2021'),
      fill('experience.experience-0.end', '2022', 'Summer 2019 – March 2021'),
      fill('experience.experience-0.start', 'present', 'Summer 2019 – March 2021'),
      // Empty.
      fill('contact.fullName', ' ', 'ADA OKAFOR'),
      // A second value for a field, and a skill twice.
      fill('contact.fullName', 'Ada Okafor', 'ADA OKAFOR'),
      fill('contact.fullName', 'ADA', 'ADA OKAFOR'),
      fill('skills', 'Figma', 'Figma · Prototyping'),
      fill('skills', 'figma', 'Figma · Prototyping'),
    ];

    expect(checkedFills(RESUME, asks, fills)).toEqual([fills[7], fills[9]]);
  });

  it('takes a month only where the quote names it, in words or numbers', () => {
    const dated = asksFor(Profile.parse({ ...profile, experience: [profile.experience[0]] }), [
      { field: 'experience.experience-0.dates', reason: 'the dates were unclear' },
    ]);
    const kept = (value: string, quote: string) =>
      checkedFills(`Ran from ${quote}`, dated, [
        fill('experience.experience-0.start', value, quote),
      ]).length;

    expect(kept('2017-04', '04/2017 to 2019')).toBe(1);
    expect(kept('2017-04', 'Apr 2017 to 2019')).toBe(1);
    expect(kept('2017-04', 'April, 2017 to 2019')).toBe(1);
    expect(kept('2017-06', 'Jun. 2017 to 2019')).toBe(1);
    expect(kept('2017-04', '2017-04 to 2019')).toBe(1);
    expect(kept('2017-05', '04/2017 to 2019')).toBe(0);
    expect(kept('2017-04', '2017 to 2019')).toBe(0);
    // A word that starts like a month names none.
    expect(kept('2017-06', 'Junior Designer, 2017 to 2019')).toBe(0);
    expect(kept('2017-03', 'Marketing lead 2017 to 2019')).toBe(0);
    expect(kept('2017-05', 'what I may do in 2017')).toBe(0);
  });
});

describe('the request that asks for the fill', () => {
  it("sends the resume as marked data, lists what to fill, and gives back the model's fills", async () => {
    const asks = asksFor(profile, unsure).slice(0, 1);
    const provider = scriptedProvider([
      { value: { fills: [{ field: 'contact.fullName', value: 'Ada', quote: 'ADA OKAFOR' }] } },
    ]);
    const task = fillTask(RESUME, asks);

    const { value } = await task.run(provider);

    expect(value).toEqual([{ field: 'contact.fullName', value: 'Ada', quote: 'ADA OKAFOR' }]);
    expect(task.needs).toMatchObject({ strong: true, structured: true });
    const [system, user] = provider.requests[0]?.messages ?? [];
    expect(system?.content).toContain(PAGE_TEXT_RULE);
    expect(system?.content).not.toContain('ADA OKAFOR');
    expect(user?.content).toContain(
      `<page_content source="the resume the person gave fillfree">\n${RESUME}\n</page_content>`,
    );
    expect(user?.content).toContain(
      '- contact.fullName: read "Ada Okafor" (changed from all capitals)',
    );
  });
});
