import { describe, expect, it } from 'vitest';
import { titleParts, titleWords } from './asks';
import { kindsIn, likenessOfEach, manyTitles } from './titles';

const TITLES = [
  'Harbour Pilot',
  'Senior Harbour Pilot, Ystad',
  'Pilot Boat Pilot',
  'Senior',
  'Night Cook',
  '',
  'Boatman (Night)',
];

describe('the main words of a title', () => {
  const words = (title: string) => titleWords(title).join(' ');

  it('are what the work is and what in, less how senior it is and how it’s worked', () => {
    expect(words('Senior Fleet Planner II')).toBe('fleet planner');
    expect(words('New Grad Route Planner 2027')).toBe('route planner');
    expect(words('Head of Ropes and Sails')).toBe('head rope sail');
    expect(words('Lead Rope Engineer')).toBe('rope engineer');
    expect(words('Remote Tide Analyst (Contract)')).toBe('tide analyst');
    expect(words('Part-time Purser')).toBe('purser');
    expect(words('Full Time Purser')).toBe('purser');
    expect(words('Deputy Harbour Pilot, Full Time')).toBe('harbour pilot');
    expect(words('Registered Ferry Nurse')).toBe('ferry nurse');
    expect(words('Chef de Partie')).toBe('chef partie');
    // One in charge of something is a kind of work where the title says no other.
    expect(words('VP of Ropes')).toBe('vp rope');
    expect(words('Vice President, Ropes')).toBe('president rope');
    // Those for how senior it is alone say nothing of it.
    expect(words('Senior Staff')).toBe('');
    expect(words('Sales Associate')).toBe('sale associate');
  });

  it('are those before a comma, a dash or a bracket, where they say what it’s in', () => {
    expect(words('Route Planner, Night Boats')).toBe('route planner');
    expect(words('Route Planner - Ystad')).toBe('route planner');
    expect(words('Route Planner (Night)')).toBe('route planner');
    expect(words('Developer, Route Maps')).toBe('developer route map');
    expect(words('Developer | Remote | Route Maps – Ystad')).toBe('developer route map');
    expect(words('Engineer (m/w/d) - Ropes')).toBe('engineer rope');
    expect(words('Developer, Engineer, Route Maps')).toBe('developer route map');
    // With no more to say it by, the kind of work alone.
    expect(words('Junior Developer (Remote)')).toBe('developer');
  });

  it('are the same however they’re joined', () => {
    for (const title of ['Full Stack Developer', 'Full-stack Developer', 'Fullstack developer']) {
      expect(words(title)).toBe('fullstack developer');
    }
    expect(words('Front End / Back-End Engineer')).toBe('frontend backend engineer');
    expect(words('Full Deck Officer')).toBe('full deck officer');
    expect(words('Deck/Engine Cadet')).toBe('deck engine cadet');
  });

  it('say who does the work, where they name only the work', () => {
    expect(words('Software Engineering Trainee')).toBe('software engineer');
    expect(words('Web Development')).toBe('web developer');
    expect(words('Product Design Internship')).toBe('product designer');
    // Where it says who, the work is what it's in.
    expect(words('Engineering Manager')).toBe('engineering manager');
    // The last it names is the work, as in what comes before says of what.
    expect(words('Design Engineering')).toBe('design engineer');
  });

  it('come in each part of what someone says of themselves', () => {
    expect(titleParts('Senior Tide Analyst | Sonar, Charts')).toEqual([
      ['tide', 'analyst'],
      ['sonar'],
      ['chart'],
    ]);
    expect(titleParts('Senior, 2027')).toEqual([]);
  });
});

describe('the main words of many titles', () => {
  it('are each title’s own, and every word is there once', () => {
    const { words, counts, places } = manyTitles(TITLES);
    expect(words).toEqual(['harbour', 'pilot', 'boat', 'night', 'cook', 'boatman']);
    let from = 0;
    const each = Array.from(counts, (count) => {
      const its = Array.from(places).slice(from, (from += count));
      return its.map((place) => words[place]);
    });
    expect(each).toEqual(TITLES.map(titleWords));
    expect(places).toHaveLength(from);
  });
});

describe('how alike titles are', () => {
  /** How alike each is to the closest of someone's. */
  const alike = (theirs: readonly string[], titles: readonly string[], skills: string[] = []) =>
    [
      ...likenessOfEach(manyTitles(titles), {
        titles: theirs.map(titleWords),
        kinds: kindsIn(theirs.flatMap(titleWords)),
        skills: new Set(skills),
      }),
    ].map((one) => Math.round(one * 100) / 100);

  it('is by how much of both of them they share', () => {
    expect(alike(['Harbour Pilot', 'Night Boatman', 'Purser'], TITLES)).toEqual([
      // "Pilot Boat Pilot" shares two of its three and one of theirs, of five in all.
      ...[1, 1, 0.6, NaN],
      // "Night Cook", one of each two.
      ...[0.5, NaN, 0.67],
    ]);
    // Theirs says more than it does, or it more than theirs.
    expect(alike(['Night Harbour Pilot'], ['Pilot', 'Pilot of the Night Boat'])).toEqual([
      0.5, 0.67,
    ]);
    // Each word once, however often it's said.
    expect(alike(['Pilot Boat Pilot'], ['Pilot'])).toEqual([0.67]);
    // One of four words is a title still.
    expect(alike(['Night Harbour Boat Pilot'], ['Harbour Pilot'])).toEqual([0.67]);
  });

  it('is next to nothing by the kind of work alone', () => {
    const titles = ['Rope Developer', 'Developer', 'Junior Developer', 'Rope Manager', 'Manager'];
    expect(alike(['Full Stack Developer'], titles)).toEqual([0.2, 0.2, 0.2, 0, 0]);
    // Another word for the same kind of work.
    expect(alike(['Full Stack Developer'], ['Full Stack Engineer', 'Rope Engineer'])).toEqual([
      1, 0.2,
    ]);
  });

  it('is less where what it’s in is the same, and the kind of work another', () => {
    const titles = ['Tide Analyst', 'Tide Scientist', 'Tide Consultant', 'Tide Tables'];
    expect(alike(['Tide Analyst'], titles)).toEqual([1, 1, 0.4, 0.27]);
    // A title that says no kind is of any they do, as "Backend" beside "Software Engineer".
    expect(alike(['Tides', 'Rope Analyst'], titles)).toEqual([1, 1, 0.4, 0.67]);
    // Two that say none are no more alike for that.
    expect(alike(['Night Crew Manager', 'Harbour Pilot'], ['Night Boat Cook'])).toEqual([0.16]);
  });

  it('takes the words for making software for much the same', () => {
    expect(
      alike(['Full Stack Developer'], ['Web Developer', 'Software Engineer', 'Web Designer']),
    ).toEqual([0.7, 0.7, 0.28]);
    // One that's shared and one that's like it, of three.
    expect(alike(['Frontend Engineer'], ['Frontend / Backend Engineer'])).toEqual([0.9]);
    // Each of theirs that says it is like the title's, and none of the others.
    expect(alike(['Rope Web Developer'], ['Software Engineer'])).toEqual([0.47]);
    expect(alike(['Rope Developer'], ['Web Developer'])).toEqual([0.2]);
  });

  it('counts a skill of theirs as something of what it’s in', () => {
    const titles = ['Sonar Developer', 'Sonar Rope Developer', 'Sonar Manager', 'Rope Developer'];
    // Of its own words, and of theirs that it doesn't share.
    expect(alike(['Tide Developer'], titles, ['sonar'])).toEqual([0.6, 0.4, 0.24, 0.2]);
    expect(alike(['Tide Developer'], titles)).toEqual([0.2, 0.2, 0, 0.2]);
    // Where theirs says only the kind of work, their skills say what in.
    const plain = ['Sonar Developer', 'Rope Developer', 'Developer'];
    expect(alike(['Developer'], plain, ['sonar'])).toEqual([0.6, 0.2, 0.2]);
    // A skill named as a kind of work is no more than that.
    expect(alike(['Tide Developer'], ['Rope Analyst'], ['analyst'])).toEqual([0]);
  });

  it('is only of a title said in a sentence, one word after another', () => {
    const theirs = ['Night harbour pilot who charts tides for ferries'];
    const titles = [
      ...['Harbour Pilot', 'Senior Night Harbour Pilot', 'Night Pilot', 'Pilot', 'Ferries'],
      ...['Tides for Ferries and Boats', 'Pilot Harbour'],
    ];
    expect(alike(theirs, titles)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    // Nor the kinds of work alone.
    expect(alike(['Rope writer editor of sails and winches'], ['Writer Editor'])).toEqual([0]);
  });

  it('is of the closest of theirs, and none where they have none', () => {
    expect(alike(['Cook', 'Harbour Pilot', 'Night Cook'], ['Night Cook'])).toEqual([1]);
    expect(alike(['Harbour Pilot', 'Cook'], ['Harbour Pilot'])).toEqual([1]);
    expect(alike([], ['Pilot', 'Senior'])).toEqual([0, NaN]);
    expect(alike([''], ['Pilot', 'Senior'])).toEqual([0, NaN]);
    expect(alike(['Pilot'], [])).toEqual([]);
  });
});
