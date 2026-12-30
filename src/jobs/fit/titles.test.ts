import { describe, expect, it } from 'vitest';
import { titlesIn, titleWords } from './asks';
import { kindsOf, likenessOfEach, manyTitles } from './titles';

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
    expect(words('Lead Rope Engineer')).toBe('rope engineer');
    expect(words('Experienced Rope Engineer')).toBe('rope engineer');
    expect(words('Remote Tide Analyst (Contract)')).toBe('tide analyst');
    expect(words('Part-time Purser')).toBe('purser');
    expect(words('Full Time Purser')).toBe('purser');
    expect(words('Deputy Harbour Pilot, Full Time')).toBe('harbour pilot');
    expect(words('Registered Ferry Nurse')).toBe('ferry nurse');
    expect(words('Chef de Partie')).toBe('chef partie');
    expect(words('Vice President, Ropes')).toBe('president rope');
    // What it's in, where it says nothing else of that.
    expect(words('IT Manager')).toBe('it manager');
    expect(words('Student Advisor')).toBe('student advisor');
    expect(words('Contracts Manager')).toBe('contract manager');
    expect(words('Contract Rope Engineer')).toBe('rope engineer');
    expect(words('Hiring Manager')).toBe('hiring manager');
    expect(words('Now Hiring Night Cook')).toBe('night cook');
  });

  it('say a head of something or a lead does the work, where they name no one else', () => {
    expect(words('Team Lead')).toBe('team lead');
    expect(words('Ferry Associate, Part-time')).toBe('ferry associate');
    expect(words('Sail Lead Intern')).toBe('sail lead');
    // Said first, it's how senior a cook they are.
    expect(words('Head Cook')).toBe('cook');
    expect(words('Lead Diver')).toBe('diver');
    expect(words('Rope Engineer Lead')).toBe('rope engineer');
    // Those for how senior it is alone say nothing of it.
    expect(words('Senior Staff')).toBe('');
    expect(words('Sales Associate')).toBe('sale associate');
  });

  it('end with the kind of work said before an “of” or a “for”', () => {
    expect(words('Manager of Rope Engineers')).toBe('rope engineer manager');
    // Whoever an assistant is to, their own work is an assistant's.
    expect(words('Rope Assistant to the Manager')).toBe('rope assistant');
    expect(words('Personal Assistant to the Rope Manager')).toBe('personal rope assistant');
    expect(words('Assistant for the Rope Manager')).toBe('rope manager assistant');
    // As short as many write it. By itself, or after a town or other work, it can be a state.
    expect(words('PA to the Rope Director')).toBe('rope assistant');
    expect(words('Rope EA to Director')).toBe('rope assistant');
    expect(words('Senior Executive PA, Ystad')).toBe('executive assistant');
    expect(words('Team PA for Ropes')).toBe('team rope assistant');
    expect(words('Experienced PA and Diver')).toBe('assistant diver');
    for (const both of ['EA/PA', 'PA & EA', 'PA and EA', 'EA PA']) {
      expect(words(`${both} to the Rope Director`), both).toBe('rope assistant');
      expect(words(`Rope ${both}, Ystad`), both).toBe('rope assistant');
    }
    expect(words('Rope Diver, Erie PA')).toBe('rope diver');
    expect(words('Rope Diver PA')).toBe('rope diver pa');
    for (const alone of ['PA', 'EA', 'PA (Night Cover)', 'PA, Ystad', 'Fulltime EA']) {
      expect(words(alone), alone).toBe('assistant');
    }
    expect(words('Senior')).toBe('');
    // An officer who's a chief is one.
    expect(words('Chief Rope Officer')).toBe('rope chief');
    expect(words('Chief Officer, Night Ferry')).toBe('chief night ferry');
    expect(words('Rope Officer to the Chief')).toBe('rope officer chief');
    // And a chief executive, with their "officer" or without.
    expect(words('Chief Executive Officer')).toBe('executive chief');
    expect(words('Chief Executive')).toBe('executive chief');
    expect(words('Group Chief Executive, Ferries')).toBe('group executive chief');
    expect(words('Executive Assistant')).toBe('executive assistant');
    expect(words('Chief Rope Executive')).toBe('chief rope executive');
    expect(words('Rope Engineer in Training')).toBe('rope training engineer');
    // A head or a lead of something, whoever they're of.
    expect(words('Head of Ropes and Sails')).toBe('rope sail head');
    expect(words('Head of Developer Relations')).toBe('developer relation head');
    // Where nothing before it says a kind, the last one is what it is.
    expect(words('Head Cook of the Boat')).toBe('cook boat');
    expect(words('Sailing for Ferries Manager')).toBe('sailing ferry manager');
    expect(words('On Board Rope Manager')).toBe('board rope manager');
    expect(words('Assistant Front of House Manager')).toBe('assistant front house manager');
    expect(words('Front of House Manager for Engineers')).toBe('front house engineer manager');
    // Only an assistant is "to" someone: another is on their way from one to the other.
    expect(words('Rope Engineer to Tide Manager')).toBe('rope engineer tide manager');
    // Nor when they're on their way from being one.
    expect(words('From rope assistant to manager')).toBe('rope assistant manager');
    // Said by itself, what it's of is what it's in, though it can say elsewhere how they'd work.
    expect(words('Regional Director of Contracts')).toBe('regional contract director');
    expect(words('Director of Harbour Contracts')).toBe('harbour contract director');
    expect(words('Chief of Staff')).toBe('staff chief');
    expect(words('Chief of Staff for Harbours')).toBe('staff harbour chief');
    expect(words('Chief of Staff Remote')).toBe('staff chief');
    // Beside a word that says more, it's left out, as it is where the title's the other way round.
    expect(words('Head of New Harbours')).toBe('harbour head');
    expect(words('New Harbours Head')).toBe('harbour head');
    expect(words('Head of Student Harbours')).toBe('harbour head');
    expect(words('Head of Harbours, Remote')).toBe('harbour head');
    expect(words('Head of Harbours Remote')).toBe('harbour head');
    expect(words('Rope Engineer on Contract')).toBe('rope engineer');
  });

  it('are those before a comma, a dash or a bracket, where they say what it’s in', () => {
    expect(words('Route Planner, Night Boats')).toBe('route planner');
    expect(words('Route Planner - Ystad')).toBe('route planner');
    expect(words('Route Planner (Night)')).toBe('route planner');
    expect(words('Developer, Route Maps')).toBe('developer route map');
    expect(words('Developer | Remote | Route Maps – Ystad')).toBe('developer route map');
    expect(words('Engineer (m/w/d) - Ropes')).toBe('engineer rope');
    expect(words('A/V Technician (f/m/x)')).toBe('v technician');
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
    expect(words('Manager, Rope Engineering')).toBe('manager rope engineering');
    expect(words('Engineering, Route Maps')).toBe('engineer route map');
  });

  it('come in all that someone says of themselves, and in each part', () => {
    expect(titlesIn('Senior Tide Analyst | Sonar, Rope Design')).toEqual([
      ['tide', 'analyst'],
      ['sonar'],
      ['rope', 'designer'],
    ]);
    expect(titlesIn('Crew and Safety Manager')).toEqual([
      ['crew', 'safety', 'manager'],
      ['crew'],
      ['safety', 'manager'],
    ]);
    for (const said of ['Pilot and cook', 'Pilot OR cook', 'Pilot & cook']) {
      expect(titlesIn(said)).toEqual([['pilot', 'cook'], ['pilot'], ['cook']]);
    }
    // And by any mark a headline puts between them, but those that can be in a word.
    for (const mark of ['•', '; ', ' ➜ ', ': ', ' · ', '·', ' / ', ' + ']) {
      expect(titlesIn(`Pilot${mark}Cook`), mark).toEqual([['pilot', 'cook'], ['cook'], ['pilot']]);
    }
    // None goes on over a sentence's end, but a word cut short doesn't end one.
    for (const end of ['\n', '. ', '! ', '? ']) {
      expect(titlesIn(`Pilot${end}Cook`), end).toEqual([['pilot'], ['cook']]);
    }
    expect(titlesIn('Asst. Rope Manager')).toContainEqual(['asst', 'rope', 'manager']);
    expect(titlesIn('Pilot J. Rope Manager')).toContainEqual(['pilot', 'j', 'rope', 'manager']);
    for (const one of ['Pilot/Cook', 'Pilot-cook', 'Pilot\u00a0cook']) {
      expect(titlesIn(one), one).toEqual([['pilot', 'cook']]);
    }
    for (const word of ['c++', 'c#', 'tide.js', 'q2q', 'pilot’e']) {
      expect(titlesIn(`Harbour ${word}`), word).toEqual([['harbour', word]]);
    }
    // An accent typed as a mark of its own is in the word.
    expect(titlesIn('Harbour Pilo\u0301t')).toHaveLength(1);
    expect(titlesIn('Pilot to cook')).toEqual([['pilot', 'cook'], ['pilot'], ['cook']]);
    for (const one of ['assistant', 'aide', 'secretary']) {
      expect(titlesIn(`${one} to the cook`)).toEqual([['cook', one], [one]]);
    }
    expect(titlesIn('Pilot-to-cook')).toEqual([['pilot', 'cook']]);
    // As far as where they do it, or how, too.
    expect(titlesIn('Harbour pilot with a boat')).toEqual([
      ['harbour', 'pilot', 'boat'],
      ['harbour', 'pilot'],
    ]);
    expect(titlesIn('Harbour inlet pilot')).toEqual([['harbour', 'inlet', 'pilot']]);
    expect(titlesIn('Harbour boat pilot')).toEqual([['harbour', 'boat', 'pilot']]);
    expect(titlesIn('Harbour Pilot')).toEqual([['harbour', 'pilot']]);
    expect(titlesIn('Senior, 2027')).toEqual([]);
  });

  it('come once from a long answer, and from the start of one that goes on', () => {
    const said = 'Night pilot and boat pilot and harbour pilot at sea';
    const sentences = titlesIn(said).filter((words) => words.length > 4);
    expect(sentences).toEqual([['night', 'pilot', 'boat', 'pilot', 'harbour', 'pilot', 'sea']]);
    // Only one that's all in the other, by whole words.
    const both = ['Boat', 'Lifeboat'].map((one) => `${one} and sea and tide and reef pilot. `);
    expect(titlesIn(both.join('')).filter((words) => words.length > 4)).toEqual([
      ['boat', 'sea', 'tide', 'reef', 'pilot'],
      ['lifeboat', 'sea', 'tide', 'reef', 'pilot'],
    ]);
    const goesOn = titlesIn(`${'We sail at night. '.repeat(200)}Rope Manager`);
    expect(goesOn).toEqual([['sail', 'night'], ['sail']]);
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
  const rounded = (many: Float64Array) => [...many].map((one) => Math.round(one * 100) / 100);
  /** How alike each is to the closest of the titles of someone's roles. */
  const alike = (theirs: readonly string[], titles: readonly string[], skills: string[] = []) => {
    const roles = theirs.map(titleWords);
    const compared = { roles, said: [], kinds: kindsOf(roles), skills: new Set(skills) };
    return rounded(likenessOfEach(manyTitles(titles), compared));
  };
  /** How alike each is to what someone says of themselves. */
  const alikeSaid = (theirs: string, titles: readonly string[]) => {
    const said = titlesIn(theirs);
    const compared = { roles: [], said, kinds: kindsOf(said), skills: new Set<string>() };
    return rounded(likenessOfEach(manyTitles(titles), compared));
  };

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

  it('is by the last kind of work a title says, the ones before it being what in', () => {
    const titles = ['Executive Assistant', 'Assistant Manager', 'Rope Engineering Manager'];
    expect(alike(titles, titles)).toEqual([1, 1, 1]);
    expect(alike(['Executive Assistant'], ['Rope Assistant', 'Account Executive'])).toEqual([
      0.2, 0,
    ]);
    // Written the other way round it's the same, and an engineer's job is another.
    const manager = ['Manager, Rope Engineering'];
    expect(alike(['Rope Engineering Manager'], manager)).toEqual([1]);
    expect(alike(['Rope Engineer'], manager)).toEqual([0.27]);
    // Two words for one kind of work say nothing more.
    expect(alike(['Rope Engineer'], ['Rope Engineer / Developer'])).toEqual([1]);
  });

  it('is of the kind of work where that’s all either says', () => {
    const titles = ['Developer', 'Engineer', 'Rope Developer', 'Manager'];
    expect(alike(['Senior Developer'], titles)).toEqual([1, 0.2, 0.2, 0]);
  });

  it('is less where what it’s in is the same, and the kind of work another', () => {
    const titles = ['Tide Analyst', 'Tide Scientist', 'Tide Consultant', 'Tide Tables'];
    expect(alike(['Tide Analyst'], titles)).toEqual([1, 1, 0.4, 0.27]);
    // A title that says no kind is of any they do, as "Backend" beside "Software Engineer".
    expect(alike(['Tides', 'Rope Analyst'], titles)).toEqual([1, 1, 0.4, 0.67]);
    const both = ['Tides', 'Rope Analyst', 'Sail Designer'];
    expect(alike(both, ['Tide Analyst', 'Tide Designer'])).toEqual([1, 1]);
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
    expect(alike(['Developer'], plain, ['sonar'])).toEqual([0.6, 0.2, 1]);
    // A skill named as a kind of work is no more than that.
    expect(alike(['Tide Developer'], ['Rope Analyst'], ['analyst'])).toEqual([0]);
    expect(alike(['Rope Clerk'], ['Executive Assistant'], ['executive'])).toEqual([0.2]);
  });

  it('is of a role’s title however long that is', () => {
    const long = ['Ferry Crew and Night Safety Manager'];
    const titles = ['Ferry Crew Manager', 'Night Safety Manager', ...long, 'Rope Manager'];
    expect(alike(long, titles)).toEqual([0.67, 0.67, 1, 0.2]);
  });

  it('is whole for a title in what they say of themselves, whatever is said around it', () => {
    const before = [
      ...['', 'Looking for a ', 'Interested in ', 'BSc | ', 'Diver, ', 'Diver • ', 'Diver and '],
      ...['From diver to ', 'I’m a ', "I'm currently a ", 'Aspiring ', 'Open to ', 'Diver. '],
      ...['Moved from diving, now ', 'Seeking a remote '],
    ];
    const after = [
      ...['', ' role', ' roles at a harbour', ' with ten years at sea', ' | Knots', ' and writer'],
      ...[' who loves boats', ' based in Ystad', ', ex-Kelpline', ' (open to work)', '. Diver.'],
      ...[' @ Kelpline', ' – ten years at sea', ' role in a crew that sings on boats'],
    ];
    const titles = ['Rope Manager', 'Ropes and Sails Manager', 'Ropes & Sails Manager'];
    for (const title of [...titles, 'Night Nurse', 'Registered Nurse', 'Head of Ropes']) {
      for (const [first, then] of before.flatMap((one) => after.map((two) => [one, two]))) {
        const said = `${first ?? ''}${title}${then ?? ''}`;
        expect(alikeSaid(said, [title]), said).toEqual([1]);
      }
    }
  });

  it('is of a title in what they say of themselves, with where or for whom beside it', () => {
    const titles = ['Rope Manager', 'Rope Assistant', 'Tide Manager', 'Manager', 'Rope'];
    for (const said of [
      'Rope manager at a startup',
      'Looking for a rope manager role',
      'Diver, looking for a rope manager role',
      'Senior rope manager',
      'Diver at sea, rope manager at a night harbour',
    ]) {
      expect(alikeSaid(said, titles)[0], said).toBe(1);
    }
    expect(alikeSaid('Rope manager at a startup', titles)).toEqual([1, 0.4, 0.2, 0.2, 0.4]);
    // Who it's for says nothing of the kind of work, nor does the next title in a headline.
    expect(alikeSaid('Rope manager for tide assistants', titles)[0]).toBe(1);
    expect(alikeSaid('Rope Manager • Tide Assistant', titles)[0]).toBe(1);
    const heads = ['Head of Ropes', 'Ropes', 'Head of Sails'];
    for (const said of [
      'Head of ropes at a harbour',
      'Head of ropes at a night ferry harbour',
      'Seasoned head of ropes who sings on boats',
    ]) {
      expect(alikeSaid(said, heads)[0], said).toBe(1);
    }
    // Before where it is or how they do it, it's compared as any title is.
    const nurse = ['Registered Nurse', 'Night Nurse', 'Nursery'];
    for (const how of [
      'at',
      'based at',
      'for',
      'IN',
      'on',
      'that has',
      'to',
      'who loves',
      'with',
      'where',
    ]) {
      const said = `Registered nurse ${how} a harbour that never sleeps`;
      expect(alikeSaid(said, nurse), said).toEqual([1, 0.67, 0]);
    }
    expect(alikeSaid('In-harbour rope pilot at Kelpline', ['In-harbour Rope Pilot'])).toEqual([1]);
    // One with a comma in it is one, wherever it's said.
    const engineers = ['Manager, Rope Engineers'];
    expect(alikeSaid('Manager, Rope Engineers at a harbour', engineers)).toEqual([1]);
    expect(alikeSaid('Diver • Manager, Rope Engineers', engineers)).toEqual([1]);
    // Nor what they're moving from.
    expect(alikeSaid('Tide engineer to rope manager', titles)[0]).toBe(1);
    expect(alikeSaid('From rope assistant to night nurse', nurse)[1]).toBe(1);
    expect(alikeSaid('Assistant to the night nurse', nurse)[1]).toBe(0.4);
    // One who's "to" someone doesn't do that one's work, however long it's said.
    const boss = ['Rope Safety Director', 'Chief Rope Officer'];
    for (const said of [
      'Executive assistant to the rope safety director',
      'Executive assistant to the rope safety director at Kelpline Boats',
      'Moved from the docks. Now executive assistant to the rope safety director',
      'Executive assistant to the chief rope officer at Kelpline Boats',
    ]) {
      expect(Math.max(...alikeSaid(said, boss)), said).toBeLessThan(0.4);
      expect(alikeSaid(said, ['Executive Assistant']), said).toEqual([1]);
    }
    // It's in the same thing, and other work.
    expect(alikeSaid('PA to the rope safety director at Kelpline', boss)[0]).toBe(0.4);
    expect(alikeSaid('From PA to rope safety director', boss)[0]).toBe(1);
    for (const said of [
      'Looking for an executive PA role',
      'I’m an executive PA',
      'Rope manager and executive PA',
      'Executive PA/EA to a rope director',
    ]) {
      expect(alikeSaid(said, ['Executive PA', 'Executive Assistant']), said).toEqual([1, 1]);
    }
    expect(alikeSaid('Now working as a PA', ['PA to the Director'])).toEqual([0.2]);
    for (const said of [
      ...['PA', 'PA at Kelpline', 'I’m a PA', 'Looking for an EA role, or diving'],
      ...['• PA', '“PA”', '✨ “PA” and office manager', '• Purser\n• EA in Ystad'],
      ...['PA and rope manager', 'PA / Rope Manager', 'EA for ten years, or rope manager'],
    ]) {
      expect(alikeSaid(said, ['PA', 'EA (Night Cover)', 'Assistant']), said).toEqual([1, 1, 1]);
    }
    expect(alike(['PA'], ['PA', 'Executive PA to the Director'])).toEqual([1, 0.2]);
    // Living in a state called that is no kind of work.
    for (const said of [
      'Rope diver in Erie, PA',
      'Rope diver • Erie, PA with ten years at sea',
      'Rope diver, remote in PA',
      'Senior rope diver, remote, PA',
      'Rope diver | PA',
      'Rope diver licensed in NJ and PA',
    ]) {
      expect(alikeSaid(said, ['Assistant', 'Tide Assistant']), said).toEqual([0, 0]);
    }
    expect(alikeSaid('Chief rope officer', boss)).toEqual([0.67, 1]);
    // A "from" in another thing they list is nothing to do with it.
    const now = 'Moved from diving, now assistant to the night nurse';
    expect(alikeSaid(now, nurse)[1]).toBeLessThan(0.5);
    expect(alikeSaid('Rope manager. Writer. Diver.', titles)[0]).toBe(1);
    // A letter with a mark on it is one of its word's, at a sentence's end or beside an "or".
    for (const said of [
      'Rope manager diplômé. Writer.',
      'Diver at a café. Rope manager.',
      'Engineer in tech. Rope manager.',
    ]) {
      expect(alikeSaid(said, titles)[0], said).toBe(1);
    }
    expect(titlesIn('Señor Rope')).toEqual([['senor', 'rope']]);
    expect(titlesIn('Rope Orderly')).toEqual([['rope', 'orderly']]);
    // What comes after can say it's other work.
    expect(alikeSaid('Rope manager assistant', titles)[0]).toBe(0.27);
    // A role's title has only what's in it.
    expect(alike(['Rope Manager at a startup'], titles)[0]).toBe(0.67);
  });

  it('is only of a title said in a sentence, one word after another', () => {
    const theirs = 'Night harbour pilot charting tides beside ferries';
    const titles = [
      ...['Harbour Pilot', 'Senior Night Harbour Pilot', 'Night Pilot', 'Pilot', 'Ferries'],
      ...['Tides for Ferries and Boats', 'Pilot Harbour'],
    ];
    expect(alikeSaid(theirs, titles)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    // Whatever other work it goes on to name.
    const more = 'Tide analyst training every new assistant aboard';
    expect(alikeSaid(more, ['Tide Analyst', 'Tide Tables'])).toEqual([1, 0]);
    // Four words are a title still, and shared as one is.
    expect(alikeSaid('Night harbour boat pilot', ['Night Pilot'])).toEqual([0.67]);
    // Nor the kinds of work alone.
    expect(alikeSaid('Rope writer editor of sails', ['Writer Editor'])).toEqual([0.2]);
    expect(alikeSaid('Rope writer editor', ['Writer Editor'])).toEqual([0.2]);
    expect(alikeSaid('Rope writer editor of sails beside winches', ['Writer Editor'])).toEqual([0]);
  });

  it('is of the closest of theirs, and none where they have none', () => {
    expect(alike(['Cook', 'Harbour Pilot', 'Night Cook'], ['Night Cook'])).toEqual([1]);
    expect(alike(['Harbour Pilot', 'Cook'], ['Harbour Pilot'])).toEqual([1]);
    expect(alike([], ['Pilot', 'Senior'])).toEqual([0, NaN]);
    expect(alike([''], ['Pilot', 'Senior'])).toEqual([0, NaN]);
    expect(alike(['Pilot'], [])).toEqual([]);
  });
});
