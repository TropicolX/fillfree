import { BankEntry } from '../bank/entry';
import type { PostingPart } from '../boards/description';
import { Profile } from '../profiles/profile';

/*
 * A made-up planner, a story of theirs and a posting, each about the size of a real one, for
 * tailoring's live check.
 */

/** A made-up planner's profile, about the size of a real one. */
export const PLANNER = Profile.parse({
  id: 'p',
  createdAt: 0,
  updatedAt: 0,
  name: 'Planning roles',
  contact: { fullName: 'Ines Marlow', email: 'ines.marlow@example.com' },
  headline: 'Transport planner',
  summary:
    'Transport planner who keeps vans, drivers and depots running to time. Known for calm ' +
    'rotas, clear handovers and spotting a late route before it happens.',
  experience: [
    {
      id: 'j1',
      title: 'Route Planner',
      company: 'Northwind Freight',
      location: 'Leeds',
      start: '2021-04',
      current: true,
      highlights: [
        'Plan daily delivery routes for 40 drivers across three depots.',
        'Moved the weekly rota from paper to a shared spreadsheet the depots update themselves.',
        'Helped cut fuel costs by 12% by shifting long runs to the night.',
        'Trained six new planners on the routing software.',
      ],
    },
    {
      id: 'j2',
      title: 'Dispatcher',
      company: 'Harbour Ferries',
      location: 'Hull',
      start: '2018-03',
      end: '2021-03',
      highlights: [
        'Answered drivers’ calls on the night desk and re-sent loads when a ferry ran late.',
        'Kept the dispatch log for the port’s weekly checks.',
      ],
    },
    {
      id: 'j3',
      title: 'Warehouse Operative',
      company: 'Tidewell Stores',
      location: 'Hull',
      start: '2016-06',
      end: '2018-02',
      highlights: ['Picked and packed orders for next-day delivery.'],
    },
  ],
  education: [
    {
      id: 'e1',
      institution: 'Hull College',
      degree: 'BTEC',
      field: 'Business',
      start: '2014',
      end: '2016',
    },
  ],
  skills: ['Route planning', 'Excel', 'Driver rotas', 'Dispatch', 'Fleet tracking'].map(
    (name, at) => ({ id: `s${String(at)}`, name }),
  ),
});

/** A story told at the planning job, its facts confirmed. */
export const FLOOD = BankEntry.parse({
  id: 'flood',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'The winter the depot flooded',
  where: { kind: 'job', name: 'Northwind Freight' },
  words: 'The winter the Leeds depot flooded I moved every route to the other two in a night.',
  facts: [
    {
      id: 'f1',
      text: 'moved every route from a flooded depot to the other two in one night',
      confirmed: true,
    },
    { id: 'f2', text: 'no deliveries missed that week', confirmed: true },
  ],
});

/** A made-up posting, about the length of a real one. */
export const PARTS: PostingPart[] = [
  {
    headings: [],
    lines: [
      'Practice Studio delivers groceries to 200,000 homes across the north of England.',
      'We are looking for a Transport Planner to join our Leeds hub.',
    ],
  },
  {
    headings: ['What you’ll do'],
    lines: [
      'Build and adjust daily routes for our van fleet so every delivery arrives in its slot.',
      'Plan driver rotas and cover for sickness and holidays.',
      'Spot routes at risk of running late and fix them before they do.',
      'Work with the depots to keep fuel use and mileage down.',
      'Train and support new planners.',
    ],
    items: [0, 1, 2, 3, 4],
  },
  {
    headings: ['What you’ll bring'],
    lines: [
      'Experience planning routes or rotas for a delivery fleet.',
      'Confidence with spreadsheets; experience with routing software is a plus.',
      'Calm problem solving when plans change at short notice.',
      'Clear communication with drivers and depot teams.',
    ],
    items: [0, 1, 2, 3],
  },
];
