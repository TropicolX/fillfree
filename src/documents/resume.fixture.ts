import { Profile } from '../profiles/profile';

/** A made-up deck officer's profile, every field filled, for setting resumes in tests. */
export const LINNEA = Profile.parse({
  id: 'linnea',
  createdAt: 0,
  updatedAt: 0,
  name: 'Pilotage roles',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea.haverkamp@example.com',
    phone: '+46 70 123 45 67',
    location: { city: 'Ystad', country: 'Sweden' },
  },
  headline: 'Harbour pilot and deck officer',
  summary:
    'Deck officer with eight years on Baltic ferries, now training as a harbour pilot. Known for ' +
    'calm bridge work in poor visibility and for teaching new crew the Ystad approaches.',
  links: [{ id: 'l', kind: 'linkedin', url: 'https://www.linkedin.com/in/linnea-haverkamp' }],
  experience: [
    {
      id: 'e1',
      title: 'Harbour pilot (trainee)',
      company: 'Ystad Pilot Station',
      location: 'Ystad, Sweden',
      start: '2023-09',
      current: true,
      highlights: [
        'Brought 140 vessels into Ystad under supervision, up to 200 m in length.',
        'Wrote the station’s checklist for boarding in winter, now used by all six pilots.',
      ],
    },
    {
      id: 'e2',
      title: 'Deck officer',
      company: 'Harbour Ferries',
      location: 'Ystad, Sweden',
      start: '2019-04',
      end: '2023-08',
      summary: 'Second officer on a 150 m passenger ferry, then chief officer from 2022.',
      highlights: [
        'Kept the bridge watch on the Ystad crossing, four sailings a day, all year.',
        'Led the crew’s monthly man-overboard drills, and cut the time to recover a dummy from ' +
          'nine minutes to six.',
        'Trained 12 new deck cadets on radar and electronic charts.',
      ],
    },
    {
      id: 'e3',
      title: 'Deck cadet',
      company: 'Northwind Freight',
      location: 'Gothenburg, Sweden',
      start: '2017-06',
      end: '2019-03',
      highlights: ['Stood watches on a 9,000 t general cargo ship on North Sea routes.'],
    },
  ],
  education: [
    {
      id: 's1',
      institution: 'Ystad School of Seamanship',
      degree: 'BSc',
      field: 'Nautical Science',
      start: '2013',
      end: '2016',
      highlights: ['Thesis on squat in shallow harbour approaches.'],
    },
  ],
  skills: [
    { id: 'k1', name: 'Pilotage', category: 'Navigation' },
    { id: 'k2', name: 'Radar navigation', category: 'Navigation' },
    { id: 'k3', name: 'Bridge resource management', category: 'Safety' },
    { id: 'k4', name: 'Crew training' },
    { id: 'k5', name: 'Electronic charts', category: 'Navigation' },
  ],
  projects: [
    {
      id: 'p1',
      name: 'Winter boarding checklist',
      url: 'example.com/boarding-checklist',
      summary: 'A one-page checklist for boarding ships from the pilot boat in ice and swell.',
    },
  ],
  certifications: [
    {
      id: 'c1',
      name: 'Officer in charge of a navigational watch',
      issuer: 'Maritime Authority',
      date: '2019-03',
    },
    { id: 'c2', name: 'Radio operator’s certificate', date: '2016' },
  ],
  languages: [
    { id: 'g1', name: 'Swedish', proficiency: 'native' },
    { id: 'g2', name: 'English', proficiency: 'fluent' },
    { id: 'g3', name: 'German' },
  ],
});
