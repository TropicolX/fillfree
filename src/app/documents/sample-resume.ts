import { Profile } from '../../profiles/profile';

/**
 * The made-up resume the Documents page sets in each template while there's no profile yet (DESIGN
 * 7, "An empty page shows what comes"), so a template can be picked before a resume is in. All of
 * it is made up: the email and link are on reserved example domains, and the phone number is in
 * the range kept for drama.
 */
export const SAMPLE_RESUME: Profile = Profile.parse({
  id: 'sample',
  createdAt: 0,
  updatedAt: 0,
  name: 'Sample',
  contact: {
    fullName: 'Robin Hale',
    email: 'robin@hale.example',
    phone: '+44 7700 900461',
    location: { city: 'London', country: 'United Kingdom' },
  },
  headline: 'Software engineer',
  summary:
    'Eight years building web products on small teams that ship every week, from checkout flows ' +
    'to the tools a support team works in all day. Happiest where design and engineering meet.',
  links: [{ id: 'link-0', kind: 'portfolio', url: 'https://robinhale.example' }],
  experience: [
    {
      id: 'role-0',
      company: 'Quillmark',
      title: 'Senior software engineer',
      location: 'London',
      start: '2021-04',
      current: true,
      highlights: [
        'Led the rebuild of checkout in React and TypeScript, and abandoned orders fell by 18%.',
        'Started the design system the web and mobile teams share, now 60 components.',
        'Mentor three engineers and run the team’s weekly code review.',
      ],
    },
    {
      id: 'role-1',
      company: 'Tallow Transit',
      title: 'Software engineer',
      location: 'Manchester',
      start: '2018-09',
      end: '2021-03',
      highlights: [
        'Built the live departures board in the journey planner, used by 40,000 riders a day.',
        'Moved the timetable service from PHP to Node, and its answers came twice as fast.',
      ],
    },
    {
      id: 'role-2',
      company: 'Harrow Lane Health',
      title: 'Junior developer',
      location: 'Leeds',
      start: '2016-07',
      end: '2018-08',
      highlights: ['Wrote the appointment reminders that cut missed visits by a fifth.'],
    },
  ],
  education: [
    {
      id: 'school-0',
      institution: 'Westmere University',
      degree: 'BSc',
      field: 'Computer Science',
      start: '2013',
      end: '2016',
      grade: 'First-class honours',
    },
  ],
  skills: [
    'TypeScript',
    'React',
    'Node.js',
    'PostgreSQL',
    'GraphQL',
    'AWS',
    'Accessibility',
    'Design systems',
    'Testing',
  ].map((name, at) => ({ id: `skill-${String(at)}`, name })),
});
