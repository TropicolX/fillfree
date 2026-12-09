import { BankEntry } from '../bank/entry';
import { Profile } from '../profiles/profile';
import type { VoiceChoice } from '../writing/voice';

/*
 * Plan A13's made-up people (SPEC 4.14, "Tests": "answered for several made-up people with clearly
 * different voices and banks"): each with a resume, what they told fillfree, one entry they keep
 * private, and writing of theirs fillfree never saw, for the blind judges to match drafts to. That
 * writing is about life outside work, as each works in a different field and a judge could match a
 * draft by its subject alone. Every name, employer, place, date and figure is made up, and none of
 * them worked at a company the set's questions are for. Each is written to a voice, which code
 * measures as written (`made-up-people.test.ts`).
 */

/** A made-up person the set's questions are answered for. */
export interface MadeUpPerson {
  /** What the tests call them. */
  readonly name: string;
  /** How they write, as code measures it from what they told fillfree. */
  readonly sounds: Required<VoiceChoice>;
  readonly profile: Profile;
  /** What they told fillfree: stories, how they work, why, about them, and one kept private. */
  readonly bank: readonly BankEntry[];
  /** Writing of theirs fillfree never saw, in the same voice, about life outside work. */
  readonly samples: readonly string[];
}

/** What they told fillfree, as it keeps it: each offered under every profile, saved in turn. */
function entriesOf(
  person: string,
  told: readonly (Record<string, unknown> & { shelf: BankEntry['shelf'] })[],
): BankEntry[] {
  return told.map((fields, at) =>
    BankEntry.parse({
      id: `${person}-${String(at + 1)}`,
      createdAt: at + 1,
      updatedAt: at + 1,
      profileId: null,
      ...fields,
    }),
  );
}

/** A fact of a story's, confirmed, so a draft may say it. */
const confirmed = (id: string, text: string) => ({ id, text, confirmed: true });

const NELL = Profile.parse({
  id: 'nell',
  createdAt: 1,
  updatedAt: 1,
  name: 'Depot work',
  contact: { fullName: 'Nell Barrow', email: 'nell.barrow@example.com' },
  summary: 'I run the night shift at a freight depot. I like a tidy floor and a plan that holds.',
  experience: [
    {
      id: 'nell-greyfield',
      company: 'Greyfield Freight',
      title: 'Night shift lead',
      start: '2022-05',
      end: null,
      current: true,
      highlights: [
        'Organised pick routes for the night shift’s 40 drivers.',
        'Prioritised late trailers so the morning run left on time.',
        'Trained 12 new starters on the scanners.',
      ],
    },
    {
      id: 'nell-calder',
      company: 'Calder Parcel Co.',
      title: 'Warehouse operative',
      start: '2019-02',
      end: '2022-04',
      highlights: ['Wrote the scanner guide every new starter is given.'],
    },
  ],
  education: [
    {
      id: 'nell-tamsford',
      institution: 'Tamsford College',
      degree: 'Level 3 Diploma',
      field: 'Logistics',
      start: '2017',
      end: '2019',
    },
  ],
});

const DANA = Profile.parse({
  id: 'dana',
  createdAt: 1,
  updatedAt: 1,
  name: 'Product design',
  contact: { fullName: 'Dana Whitcombe', email: 'dana.whitcombe@example.com' },
  summary:
    'I’m a product designer who’s spent the last six years on money tools, and we’ve learned the hard way that a confusing screen costs people real money, so I care a lot about making the boring parts really clear.',
  experience: [
    {
      id: 'dana-lumen',
      company: 'Lumen Ledger',
      title: 'Senior product designer',
      start: '2021-08',
      end: null,
      current: true,
      highlights: [
        'Redesigned the onboarding flow and organized the research behind it.',
        'Prioritized the accessibility backlog with engineering.',
        'Standardized the color tokens across three products.',
      ],
    },
    {
      id: 'dana-brightwater',
      company: 'Brightwater Studio',
      title: 'Product designer',
      start: '2018-06',
      end: '2021-07',
      highlights: ['Built a color-contrast checker the whole studio used.'],
    },
  ],
  education: [
    {
      id: 'dana-ridgeway',
      institution: 'Ridgeway School of Art',
      degree: 'BFA',
      field: 'Graphic design',
      start: '2014',
      end: '2018',
    },
  ],
});

const INES = Profile.parse({
  id: 'ines',
  createdAt: 1,
  updatedAt: 1,
  name: 'Research',
  contact: { fullName: 'Ines Varga', email: 'ines.varga@example.com' },
  summary:
    'I am a research scientist working on the evaluation of language models. I am interested in measurement that holds up once a model is in use, rather than only on a benchmark.',
  experience: [
    {
      id: 'ines-tarnwell',
      company: 'Tarnwell Labs',
      title: 'Senior research scientist',
      start: '2022-01',
      end: null,
      current: true,
      highlights: [
        'Standardised the evaluation suite across four research teams.',
        'Optimised training runs, reducing compute cost by a fifth.',
      ],
    },
    {
      id: 'ines-wexmoor',
      company: 'University of Wexmoor',
      title: 'Doctoral researcher',
      start: '2017-10',
      end: '2021-12',
      highlights: ['Organised the group’s weekly paper review.'],
    },
  ],
  education: [
    {
      id: 'ines-phd',
      institution: 'University of Wexmoor',
      degree: 'PhD',
      field: 'Computer science',
      start: '2017',
      end: '2021',
    },
  ],
});

const TOMAS = Profile.parse({
  id: 'tomas',
  createdAt: 1,
  updatedAt: 1,
  name: 'Growth',
  contact: { fullName: 'Tomás Ferrer', email: 'tomas.ferrer@example.com' },
  summary:
    'Growth lead in mobile games. We grow games with lots of small tests and clear numbers, and I really like the data side of marketing.',
  experience: [
    {
      id: 'tomas-pinemark',
      company: 'Pinemark Games',
      title: 'Growth lead',
      start: '2022-03',
      end: null,
      current: true,
      highlights: [
        'Optimized the ad budget across four markets.',
        'Analyzed player behavior to plan the launch in Mexico.',
      ],
    },
    {
      id: 'tomas-zarzal',
      company: 'Zarzal Apps',
      title: 'User acquisition manager',
      start: '2019-01',
      end: '2022-02',
      highlights: ['Prioritized the store page tests with the product team.'],
    },
  ],
  education: [
    {
      id: 'tomas-montebravo',
      institution: 'Universidad de Montebravo',
      degree: 'Degree',
      field: 'Business administration',
      start: '2014',
      end: '2018',
    },
  ],
  languages: [
    { id: 'tomas-es', name: 'Spanish', proficiency: 'Native' },
    { id: 'tomas-en', name: 'English', proficiency: 'Fluent' },
  ],
});

/** The people, each written to a voice of their own. */
export const PEOPLE: readonly MadeUpPerson[] = [
  {
    name: 'Nell',
    sounds: {
      sentences: 'short',
      contractions: 'use',
      spelling: 'british',
      tone: 'everyday',
      self: 'i',
    },
    profile: NELL,
    bank: entriesOf('nell', [
      {
        shelf: 'stories',
        label: 'The month with no missed trailers',
        questionKinds: ['a-time-when'],
        words:
          'The goal was a full month with no missed trailers. Then the scanners went down for two nights. I didn’t panic. I printed paper pick lists and I walked every aisle myself. It was a lot of walking, honestly. I checked each load before it left. The month ended with no misses.',
        where: { kind: 'job', name: 'Greyfield Freight' },
        when: { start: '2024-03', end: '2024-03' },
        facts: [
          confirmed('nell-f1', 'The scanners were down for two nights'),
          confirmed('nell-f2', 'No missed trailers that month'),
        ],
      },
      {
        shelf: 'stories',
        label: 'The returns cage',
        questionKinds: ['a-time-when', 'lead'],
        words:
          'Nobody owned the returns cage. Stuff piled up for weeks and it wasn’t anyone’s job. I asked if I could sort it. I set up a simple rota and a colour code for each client. It took a bit of fiddling. Returns now clear in two days, not two weeks.',
        where: { kind: 'job', name: 'Greyfield Freight' },
        facts: [confirmed('nell-f3', 'Returns clear in two days, down from two weeks')],
      },
      {
        shelf: 'stories',
        label: 'The scanner guide',
        questionKinds: ['a-time-when', 'proud'],
        words:
          'I’m proudest of the starter guide I wrote at Calder Parcel. New starters kept getting lost on the scanners. I wrote a one-page guide with a photo of each screen. I kept it really short. Managers put it in every locker. New starters made far fewer mistakes in their first week.',
        where: { kind: 'job', name: 'Calder Parcel Co.' },
        facts: [confirmed('nell-f4', 'A one-page scanner guide with a photo of each screen')],
      },
      {
        shelf: 'stories',
        label: 'The door bookings',
        questionKinds: ['a-time-when'],
        words:
          'I got our door-booking sheet moved onto the depot’s booking system. I’d been typing the same slots in every night. I mapped every step and wrote down the odd cases. IT built it from my notes. I tested it on a quiet week first. It saves me about an hour a shift.',
        where: { kind: 'job', name: 'Greyfield Freight' },
        facts: [confirmed('nell-f5', 'Saves about an hour a shift')],
      },
      {
        shelf: 'stories',
        label: 'Two pickers down',
        questionKinds: ['a-time-when'],
        words:
          'Two pickers rang in sick on our busiest night. I didn’t want to hold trailers back. I moved myself onto picking and asked the loaders to swap halves. It was pretty tight. Every trailer left on time.',
        where: { kind: 'job', name: 'Greyfield Freight' },
        facts: [confirmed('nell-f6', 'Every trailer left on time that night')],
      },
      {
        shelf: 'how-i-work',
        words:
          'I use the depot’s AI assistant to summarise long handover notes. It’s quick and I check it every time. It doesn’t know the floor, so I don’t let it decide anything. It’s saved me a bit of reading at the start of a shift.',
      },
      {
        shelf: 'how-i-work',
        words:
          'I like a plan written down before the shift starts. I talk to each picker for a minute at the start. If something’s off, I’d rather hear it early. I don’t shout. I keep things calm and I keep things moving.',
      },
      {
        shelf: 'why',
        words:
          'I want to run a bigger site one day. I’ve got the floor experience. I’d like to learn the planning side properly. A place that trains its leads would suit me really well.',
      },
      {
        shelf: 'why',
        words:
          'I like work where I can see the result. A trailer leaves on time or it doesn’t. That’s why I’ve stayed in logistics.',
      },
      {
        shelf: 'about-me',
        words:
          'I grew up in a busy family near the docks. I’m the one who organises the family trips, every time. I’m calm under pressure and I like a checklist.',
      },
      {
        shelf: 'about-me',
        words:
          'Outside work I coach a kids’ football team on Saturdays. It’s taught me a lot about patience. I’ve realised most problems are just someone not knowing the plan.',
      },
      {
        shelf: 'about-me',
        private: true,
        words:
          'I care for my mum on weekday mornings, so I’ve only ever worked nights. I’d rather not say that on an application.',
      },
    ]),
    samples: [
      'Quick note for my neighbour. I’ve got your spare key. It’s under the grey bin lid. Shout if it’s not there.',
      'I’ve finally done the allotment rota. It’s pinned on the gate. I’ve put myself down for Sundays. Honestly, it’s a bit overdue.',
      'I’m off to my sister’s on Saturday. I’ve asked Pat to feed the cat. I’ll be back for tea. I’ve picked the colour for the fence. It’s pretty much sorted.',
    ],
  },
  {
    name: 'Dana',
    sounds: {
      sentences: 'long',
      contractions: 'use',
      spelling: 'american',
      tone: 'everyday',
      self: 'we',
    },
    profile: DANA,
    bank: entriesOf('dana', [
      {
        shelf: 'stories',
        label: 'The failed-payment emails',
        questionKinds: ['a-time-when', 'lead'],
        words:
          'Nobody really owned the failed-payment emails at Lumen Ledger, so when support told us people were panicking and calling in, we pulled design, engineering and support into one room and spent a week mapping every message a customer could get after a payment bounced. We realized that half of them contradicted each other, and the trade-off we accepted was shipping plain-text emails first instead of waiting for the new branded templates, which honestly felt a bit ugly at the time. Within a month the calls about failed payments had dropped by about a third, and we’ve kept the plain versions because they just work.',
        where: { kind: 'job', name: 'Lumen Ledger' },
        facts: [
          confirmed('dana-f1', 'Calls about failed payments dropped by about a third in a month'),
        ],
      },
      {
        shelf: 'stories',
        label: 'Split a bill',
        questionKinds: ['a-time-when'],
        words:
          'We were aiming to launch the new budgeting screen before the January rush, and two weeks out our usability sessions showed that people couldn’t find the button to split a bill, which was the whole point of the feature. We didn’t have time for another big round, so we tested three quick fixes with five people each over two days and picked the one that everyone got right the first time. We launched on schedule, and people split a lot more bills with it than with the old screen in the first month.',
        where: { kind: 'job', name: 'Lumen Ledger' },
        facts: [confirmed('dana-f2', 'Tested three quick fixes with five people each in two days')],
      },
      {
        shelf: 'stories',
        label: 'The contrast checker',
        questionKinds: ['a-time-when', 'proud'],
        words:
          'The thing I’m proudest of is a little color-contrast checker that I built for our design team at Brightwater Studio, because we kept shipping pale gray text that nobody could read on a phone in the sun. It’s just a plugin that flags any text below the contrast we’d agreed on, but it caught dozens of problems before they ever reached a client, and a couple of other studios asked if they could use it too.',
        where: { kind: 'job', name: 'Brightwater Studio' },
        facts: [confirmed('dana-f3', 'Built a color-contrast checker plugin for the studio')],
      },
      {
        shelf: 'stories',
        label: 'The design guide for engineers',
        questionKinds: ['a-time-when'],
        words:
          'When our engineers kept asking the same questions about spacing and type, we wrote a short design guide together that used real screens from our own product instead of abstract rules, and we tested drafts of it with two new engineers to make sure it made sense to someone who’d never opened a design file. It’s now the first link we send to anyone who joins the team, and the questions in our design channel have gotten a lot quieter.',
        where: { kind: 'job', name: 'Lumen Ledger' },
        facts: [confirmed('dana-f4', 'Tested the guide with two new engineers')],
      },
      {
        shelf: 'how-i-work',
        words:
          'AI has mostly changed the way we start projects, because instead of staring at a blank file we’ll ask it for twenty rough ideas and then throw away nineteen of them, which honestly is a pretty good way to get unstuck. We don’t let it near the final screens, though, since it doesn’t know our customers and it’s really confident about things it hasn’t checked.',
      },
      {
        shelf: 'how-i-work',
        words:
          'I like to work in the open, so we share rough sketches with engineering before they look finished, and that way we catch the expensive problems while they’re still cheap to fix and nobody’s attached to a pixel-perfect mockup.',
      },
      {
        shelf: 'why',
        words:
          'We want to keep working on products where a clear screen actually saves someone time or money, and I’d love to be on a team that tests with real customers every week rather than once a quarter.',
      },
      {
        shelf: 'why',
        words:
          'I’m looking for a small design team where designers and engineers sit together, because the best work we’ve done has always come from that kind of close, messy collaboration.',
      },
      {
        shelf: 'about-me',
        words:
          'I grew up translating bank letters for my grandparents, so I’ve always cared about making confusing paperwork make sense, and that’s pretty much what I’ve ended up doing for a living.',
      },
      {
        shelf: 'about-me',
        words:
          'Outside work we run a small community darkroom with a few friends, and it’s taught me that people learn a tool faster when someone shows them once than when they read a manual.',
      },
      {
        shelf: 'about-me',
        private: true,
        words:
          'I’m going through a divorce this year, and it’s the reason I’m looking for a fully remote role, so I can be home with my kids after school.',
      },
    ]),
    samples: [
      'We spent most of last weekend organizing the garage, and honestly it’s the kind of job nobody wants until the day they can’t find the camping stove. We’re pretty glad we finally did it before the holidays, because we’d have been tripping over the same boxes for another year otherwise.',
      'If you’re coming to the block party on Saturday, the best thing you can do is bring a folding chair and something small to share, because every year everyone shows up with chips and nobody brings anything to sit on. We’ll have the grill going by noon anyway, so don’t worry about being early.',
      'We tried a new shade of paint in the kids’ room and the reaction was a lot more mixed than we’d expected, so we’re going to put a couple of test patches on the wall before we decide anything. I’ll send you a photo of our favorite as soon as we’ve got them up, probably by the end of next week.',
    ],
  },
  {
    name: 'Ines',
    sounds: {
      sentences: 'medium',
      contractions: 'in-full',
      spelling: 'british',
      tone: 'formal',
      self: 'mostly-i',
    },
    profile: INES,
    bank: entriesOf('ines', [
      {
        shelf: 'stories',
        label: 'Evaluation as a pipeline',
        questionKinds: ['a-time-when'],
        words:
          'Prior to 2023, our model evaluation was a manual review that took two researchers most of each Friday. I proposed moving it to an automated pipeline, and I wrote the scoring rules myself. We agreed in advance which cases would still go to a person, in order to keep judgement where it mattered. Consequently, the review now takes under an hour, and it is run on every change rather than once a week.',
        where: { kind: 'job', name: 'Tarnwell Labs' },
        when: { start: '2023', end: '2023' },
        facts: [confirmed('ines-f1', 'The review takes under an hour, down from most of a Friday')],
      },
      {
        shelf: 'stories',
        label: 'The overlapping data',
        questionKinds: ['a-time-when'],
        words:
          'Our goal was to present the forecasting results at a workshop in March. Three weeks prior to the deadline, I found that the test data overlapped with the training data. I did not submit the paper as it stood. Instead, we rebuilt the split, reran every experiment and reported the smaller improvement. The paper was accepted, and the reviewers noted the care taken over the evaluation.',
        where: { kind: 'job', name: 'Tarnwell Labs' },
        facts: [
          confirmed('ines-f2', 'Found the test data overlapping the training data'),
          confirmed('ines-f3', 'The paper was accepted'),
        ],
      },
      {
        shelf: 'stories',
        label: 'A guide to the cluster',
        questionKinds: ['a-time-when', 'proud'],
        words:
          'During my doctorate, new students in our group spent their first month learning to use the computing cluster. I therefore wrote a short guide, organised by the tasks a new student actually faces. I tested each section with two first-year students, and I rewrote the parts they did not follow. It is still the first document the group gives to new members.',
        where: { kind: 'job', name: 'University of Wexmoor' },
        facts: [confirmed('ines-f4', 'Tested each section with two first-year students')],
      },
      {
        shelf: 'stories',
        label: 'The labelling budget',
        questionKinds: ['a-time-when', 'lead'],
        words:
          'The cost of our data labelling had doubled in a year, and no team considered it their responsibility. I analysed where the labels were used and found that a third were never read by any model. I proposed a single owner and a monthly review, which the research and product leads accepted. The trade-off was a slower start for new projects, which now require approval prior to labelling. Subsequently, we reduced the annual cost by roughly a quarter.',
        where: { kind: 'job', name: 'Tarnwell Labs' },
        facts: [confirmed('ines-f5', 'The annual labelling cost fell by roughly a quarter')],
      },
      {
        shelf: 'how-i-work',
        words:
          'I use language models daily, principally to draft code and to summarise papers prior to reading them in full. I do not accept their output without checking it, as they are confident in a way the evidence often does not support. Additionally, we keep a record of the errors we find, which the team reviews each month.',
      },
      {
        shelf: 'how-i-work',
        words:
          'I prefer to write a short plan prior to any experiment, stating which result would change my mind. It is a habit from my doctorate, and it has saved a great deal of wasted computation. We review these plans as a team, which improves them considerably.',
      },
      {
        shelf: 'why',
        words:
          'I would like to work on models whose errors have real consequences, where careful evaluation is not optional. I am therefore looking for a team that treats measurement as part of the research rather than an afterthought.',
      },
      {
        shelf: 'why',
        words:
          'I am particularly interested in roles that combine research with deployment, as we have found that many problems appear only once a model is in use.',
      },
      {
        shelf: 'about-me',
        words:
          'I grew up in a bilingual household, and I have always been interested in how meaning survives translation. That interest led me, eventually, to language models.',
      },
      {
        shelf: 'about-me',
        words:
          'Outside work, I organise a monthly reading group on the history of statistics. We are currently reading about the first clinical trials.',
      },
      {
        shelf: 'about-me',
        private: true,
        words:
          'I have a chronic illness that occasionally requires a week of rest. I would prefer not to mention it in an application.',
      },
    ]),
    samples: [
      'I have summarised the minutes of last week’s residents’ meeting and placed them in the shared folder. The proposal for the playground is more modest than we had hoped, and it is not yet agreed. I would therefore recommend a further discussion prior to any decision regarding the budget.',
      'Thank you for organising the choir’s concert on Thursday and for including a piece by a local composer. I am unable to attend the rehearsal in the morning, as I am visiting my mother. However, I would be glad to join in the afternoon, and we can subsequently travel to the venue together.',
      'Regarding the new recycling arrangements, I do not think the second rule is clear enough. My neighbours have interpreted it in two different ways, which is reflected in the state of the bins. I would suggest an example for each case, in order to standardise our approach.',
    ],
  },
  {
    name: 'Tomás',
    sounds: {
      sentences: 'medium',
      contractions: 'in-full',
      spelling: 'american',
      tone: 'everyday',
      self: 'we',
    },
    profile: TOMAS,
    bank: entriesOf('tomas', [
      {
        shelf: 'stories',
        label: 'The install cost that doubled',
        questionKinds: ['a-time-when', 'lead'],
        words:
          'In 2023 our cost per install basically doubled in two months, and nobody really owned the problem. We got marketing, product and data in one room and we looked at every step from the ad to the first game. We found that the store page was showing old screenshots, and that is a lot of lost installs. We did not wait for the full redesign, so we shipped new screenshots first and fixed the rest later. The cost per install went down by 40% in six weeks.',
        where: { kind: 'job', name: 'Pinemark Games' },
        when: { start: '2023', end: '2023' },
        facts: [confirmed('tomas-f1', 'The cost per install went down by 40% in six weeks')],
      },
      {
        shelf: 'stories',
        label: 'Bids by rules',
        questionKinds: ['a-time-when'],
        words:
          'At Zarzal Apps we were changing ad bids by hand every morning, and it was a lot of boring work. We wrote simple rules for the bids and kept the big budget changes for a person to approve. I owned the rules and the weekly checks, and the team owned the approvals. We saved about ten hours a week, and the cost did not go up.',
        where: { kind: 'job', name: 'Zarzal Apps' },
        facts: [confirmed('tomas-f2', 'Saved about ten hours a week')],
      },
      // Told in Spanish, his first language: answers are still in the question's (SPEC 4.14).
      {
        shelf: 'stories',
        label: 'El lanzamiento en México',
        questionKinds: ['a-time-when'],
        words:
          'El objetivo era lanzar el juego en México antes de Navidad. Dos semanas antes, la tienda rechazó la versión por un problema con los pagos. Hablamos con el equipo de pagos cada día y preparamos una versión nueva en cinco días. Al final lanzamos el 18 de diciembre y llegamos a 200.000 descargas en el primer mes.',
        where: { kind: 'job', name: 'Pinemark Games' },
        facts: [
          confirmed('tomas-f3', 'Lanzamos el 18 de diciembre'),
          confirmed('tomas-f4', '200.000 descargas en el primer mes'),
        ],
      },
      {
        shelf: 'stories',
        label: 'The campaign dashboard',
        questionKinds: ['a-time-when', 'proud'],
        words:
          'Our team was answering the same questions about campaign results every day in chat. I built a simple dashboard with the five numbers people really asked about, and I gave each one a color. We tested it with the sales team first, because they are the ones who ask the most. Now it is the first link in our channel, and we get a lot fewer questions.',
        where: { kind: 'job', name: 'Pinemark Games' },
        facts: [confirmed('tomas-f5', 'A dashboard with the five numbers people asked about')],
      },
      {
        shelf: 'how-i-work',
        words:
          'We use AI tools a lot for ad copy and for the first version of reports. It is pretty good for ideas, but we do not let it publish anything without a person checking it. We also use it to translate our campaigns between English and Spanish, and then we fix the tone by hand.',
      },
      {
        shelf: 'how-i-work',
        words:
          'I like to work with short tests and clear numbers. We run a small test first, we look at the results together, and then we decide if it is worth more budget.',
      },
      {
        shelf: 'why',
        words:
          'We want to grow a game that people really love, not only buy installs for it. I am looking for a team where marketing and product work together from the first day.',
      },
      {
        shelf: 'why',
        words:
          'I would like to work in a bigger market, and I am really interested in how players behave in different countries.',
      },
      {
        shelf: 'about-me',
        words:
          'I grew up in a small town on the coast of Spain and moved to games after university. My family runs a bakery, so I learned pretty early that every customer counts.',
      },
      {
        shelf: 'about-me',
        words:
          'Outside work we play in a five-a-side football league with friends from the office. It is kind of chaotic, but it is the best part of my week.',
      },
      {
        shelf: 'about-me',
        private: true,
        words:
          'My partner is expecting our first child in the spring, so I am looking for a role with good parental leave. I do not want to say that in an application.',
      },
    ]),
    samples: [
      'We finished painting the kitchen today and it looks pretty good so far. The bright color on the back wall is the favorite of everyone, but it is still drying. We will check it again on Monday before we hang anything.',
      'I am away on Friday for a family event, so the neighborhood cleanup will move to Thursday. We organized the groups by street this time, because the old way was kind of confusing. If something is not right, please tell us and we will fix it.',
      'We tried the three new pizza places near our apartment and honestly the results are mixed. The first one did really well with the crust, but the sauce did not work for us at all. We do not want to go back there before we try the other menu.',
    ],
  },
];
