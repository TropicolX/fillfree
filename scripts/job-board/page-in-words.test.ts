import { describe, expect, it } from 'vitest';
import type { Titles } from './known-titles';
import { jobInWords } from './page-in-words';
import type { Places } from './place-in-lines';

const TITLES: Titles = {
  titles: new Set([
    'night pilot',
    'fleet planner',
    // Some have these for a job on their board, to hear from anyone.
    'early careers',
    'open positions',
    'career opportunities at kelpline',
    'aktuelle stellenangebote',
    // And this, which is as often a kind of work.
    'sailing',
  ]),
  roles: new Set(['pilot', 'pilots', 'adviser']),
};
/** Words enough for a job's page. */
const MUCH = `<p>${'You sail our boats at night. '.repeat(14)}Send us your CV.</p>`;
const PILOT = `<h1>Night Pilot</h1>${MUCH}`;

interface From {
  at?: string;
  said?: readonly string[];
  country?: Places['country'];
}
/** The towns there are. */
const TOWNS = new Map([['Pellworth', { country: 'NO', size: 9000 }]]);
const read = (markup: string, { at = 'night-pilot', said = [], country }: From = {}) =>
  jobInWords({ at: `https://kelpline.example/jobs/${at}`, markup }, said, {
    titles: TITLES,
    country,
    named: (name) => TOWNS.get(name),
    isTown: (name) => TOWNS.has(name),
  });
const titled = (heading: string, from?: From) => read(`<h1>${heading}</h1>${MUCH}`, from)?.title;
/** The words of the posting that's read from a page. */
const wordsOf = (markup: string) =>
  read(markup)
    ?.posting?.map((piece) => piece.markup)
    .join('');

describe('the job on a page that has it only in words', () => {
  it('has the heading for its title, what comes after it for its posting, and a place', () => {
    expect(read(`<h2>Kelpline</h2>${PILOT.replace('</h1>', '</h1><p>Hamburg</p>')}`)).toEqual({
      title: 'Night Pilot',
      place: 'Hamburg',
      posting: [{ markup: `</h1><p>Hamburg</p>${MUCH}` }],
    });
  });

  it('is headed by what its address says, else a link to it', () => {
    const page = `<h2>Fleet Planner</h2><h2>Harbour Pilot</h2><h2>Night Pilot</h2>${MUCH}`;
    expect(read(page)?.title).toBe('Night Pilot');
    expect(read(page, { at: '104233', said: ['Harbour Pilot (Ystad)'] })?.title).toBe(
      'Harbour Pilot',
    );
    // What the address says goes before what a link does, such as the job's team.
    const team = `<h2>Harbour Operations</h2>${PILOT}`;
    expect(read(team, { said: ['Night Pilot', 'Harbour Operations'] })?.title).toBe('Night Pilot');
    // One word of a link can be the team's.
    expect(read(page, { at: '104233', said: ['Pilot'] })).toBeUndefined();
    // Nor is one that neither says, whatever it's like.
    expect(read(page, { at: 'our-boats', said: ['Lamp Trimmer', 'Apply now'] })).toBeUndefined();
  });

  it('is headed by one word of a link only where that’s all of a title', () => {
    const from = { at: '104233', said: ['Pilot', 'Ystad'] };
    expect(titled('Pilot', from)).toBe('Pilot');
    expect(titled('Pilot (m/f)', from)).toBe('Pilot (m/f)');
    expect(titled('Night Pilot', from)).toBeUndefined();
    expect(titled('Pilot', { at: '104233', said: ['Pilot boats for sale'] })).toBeUndefined();
    // What says more goes before it.
    const page = `<h2>Pilot</h2><h2>Ystad</h2>${PILOT}`;
    expect(read(page, { at: '104233', said: ['Pilot', 'Night Pilot'] })?.title).toBe('Night Pilot');
  });

  it('is headed by the next that’s said where one isn’t like a title', () => {
    const page = `<h2>Ropes and Sails</h2>${PILOT}`;
    const said = ['Ropes and Sails', 'Night Pilot'];
    expect(read(page, { at: 'ropes-and-sails', said })?.title).toBe('Night Pilot');
    expect(read(page, { at: '104233', said })?.title).toBe('Night Pilot');
  });

  it('isn’t one of the jobs on the page of a team', () => {
    const team = `<h1>Night Boats</h1><h2>Night Boats Pilot</h2>${MUCH}`;
    expect(read(team, { at: 'night-boats', said: ['Night Boats'] })).toBeUndefined();
    expect(read(team, { at: '104233', said: ['Night Boats'] })).toBeUndefined();
    // Another heading can go on from a title.
    const more = `<h1>Sailing</h1><h2>Sailing all year</h2>${MUCH}`;
    expect(read(more, { at: 'sailing' })?.title).toBe('Sailing');
    // That job's own page can have the team's name above its title.
    expect(read(team, { at: 'night-boats-pilot' })?.title).toBe('Night Boats Pilot');
    expect(read(team, { at: '104233', said: ['Night Boats Pilot'] })?.title).toBe(
      'Night Boats Pilot',
    );
  });

  it.each(['Night Boats at Kelpline', 'Night Boats team', 'Our night boats and their crew'])(
    'isn’t one below a team’s heading that says more than the address: “%s”',
    (heading) => {
      const team = `<h1>${heading}</h1><h2>Night Boats Pilot</h2>${MUCH}`;
      expect(read(team, { at: 'night-boats' })).toBeUndefined();
      expect(read(team, { at: '104233', said: ['Night Boats'] })).toBeUndefined();
      expect(read(team, { at: 'night-boats-pilot' })?.title).toBe('Night Boats Pilot');
    },
  );

  it('isn’t one below a team’s heading that says less, or is spelled another way there', () => {
    const of = (team: string, job: string) =>
      `<h1>Kelpline</h1><h2>${team}</h2><h2>${job}</h2>${MUCH}`;
    const boats = of('Night Boats', 'Night Boats Pilot');
    expect(read(boats, { at: 'night-boats-team' })).toBeUndefined();
    expect(read(boats, { at: 'night-boats-pilot' })?.title).toBe('Night Boats Pilot');
    const kitchen = of('Küche', 'Pilot Küche');
    expect(read(kitchen, { at: 'kueche' })).toBeUndefined();
    expect(read(kitchen, { at: 'pilot-kueche' })?.title).toBe('Pilot Küche');
    // Each has some of the words, and the job the most.
    expect(read(boats, { at: 'night-boats-pilot-ystad' })?.title).toBe('Night Boats Pilot');
    const north = of('Haus Nord', 'Pilot Küche Köln');
    expect(read(north, { at: 'pilot-kueche-koeln-nord' })?.title).toBe('Pilot Küche Köln');
    // A job with as many words, and not all the same.
    const harbour = of('Harbour Night Boats', 'Harbour Night Pilot');
    expect(read(harbour, { at: 'harbour-night-boats' })).toBeUndefined();
  });

  it('is one above a heading that says more of what the address does', () => {
    const page = `<h1>Fleet Planner</h1>${MUCH}<h2>Apply for fleet planner in Ystad</h2>`;
    expect(read(page, { at: 'fleet-planner-ystad' })?.title).toBe('Fleet Planner');
  });

  it('is one below a heading that has all of its title in it', () => {
    const page = `<h1>Start sailing with us</h1><h2>Sailing (m/f)</h2>${MUCH}`;
    expect(read(page, { at: 'sailing' })?.title).toBe('Sailing (m/f)');
  });

  it('is one below a heading that has only some of the words', () => {
    const page = `<h1>Working at night</h1><h2>Night Pilot, Ystad</h2>${MUCH}`;
    expect(read(page, { at: 'night-pilot-ystad' })?.title).toBe('Night Pilot, Ystad');
  });

  it('has a title that’s like those that are known', () => {
    expect(titled('Lamp Trimmer', { at: 'lamp-trimmer' })).toBeUndefined();
    expect(titled('Harbour Pilot', { at: 'harbour-pilot' })).toBe('Harbour Pilot');
    expect(titled('Sailing', { at: 'sailing' })).toBe('Sailing');
  });

  it.each([
    ['early-careers', 'Early careers'],
    ['open-positions', 'Open Positions'],
    ['career-opportunities', 'Career opportunities at Kelpline'],
    ['aktuelle-stellenangebote', 'Aktuelle Stellenangebote'],
    ['sailing', 'Sailing / Rope Jobs: 12 open positions'],
    ['sailing', 'Sailing | Careers at Kelpline'],
    ['pilots', 'Why pilots join us'],
    ['pilots', 'Meet our pilots'],
    ['pilots', 'I’m one of the pilots'],
    ['pilots', 'About pilots'],
  ])('isn’t on a page about jobs or people: %s, “%s”', (at, heading) => {
    // The links to it say as much.
    expect(titled(heading, { at, said: [heading] })).toBeUndefined();
  });

  it.each([
    ['careers-adviser', 'Careers Adviser'],
    ['careers-adviser-ystad', 'Careers Adviser, Ystad'],
    ['careers-adviser', 'Careers Adviser (m/f/d)'],
    ['fleet-planner', 'Fleet Planner | Careers at Kelpline'],
    ['fleet-planner', 'Fleet Planner (2 vacancies)'],
    ['meet-and-greet-pilot', 'Meet and Greet Pilot'],
    ['meet-greet-pilot', 'Meet &amp; Greet Pilot'],
    ['welder-pilot', 'Welder Pilot'],
    ['night-pilot-jobsharing', 'Night Pilot Jobsharing'],
    ['pilot-in-deckjobs', 'Pilot in Deckjobs'],
  ])('can have such a word in its title: %s', (at, heading) => {
    expect(titled(heading, { at })).toBe(heading.replace('&amp;', '&'));
  });

  it.each([
    'Apply now',
    'Send your application to the crew',
    'For applicants',
    'We look forward to your résumé',
    'Jetzt bewerben',
    'Bewirb dich',
    'Solliciteer direct',
    'Postulez',
    'Envía tu currículum',
    'Ansök senast 2 maj',
    'Søknadsfrist',
    'Ansøg nu',
    'Candidatar-se',
    'Aplica ahora',
    'Aplikuj teraz',
    'Kandidatura',
    'Wyślij CV',
    'Hakemus',
    'Jelentkezés',
    'Başvuru',
    'この求人に応募する',
  ])('is one that asks for whoever wants the job: “%s”', (asks) => {
    const page = `<h1>Night Pilot</h1><p>${'You sail our boats at night. '.repeat(14)}</p>`;
    expect(read(page)).toBeUndefined();
    expect(read(`${page}<p>${asks}</p>`)).toBeDefined();
    // Its button can be above the title, or below all the rest.
    expect(read(`<button>${asks}</button>${page}`)).toBeDefined();
    expect(read(`<main>${page}</main><form>${asks}</form>`)).toBeDefined();
    // Every page of a site can have as much around it.
    expect(read(`<header>${asks}</header><nav>${asks}</nav>${page}`)).toBeUndefined();
    expect(read(`${page}<footer>${asks}</footer>`)).toBeUndefined();
    // The title can have a header of its own.
    const own = page.replace('</h1>', `</h1><a>${asks}</a></header>`);
    expect(read(`<header>${own}`)).toBeDefined();
  });

  it.each(['As applicable', 'An applied art', 'The CVT gearbox', 'We reapply it', 'Wettbewerb'])(
    'isn’t one that says something like it: “%s”',
    (words) => {
      const page = `<h1>Night Pilot</h1><p>${'You sail our boats at night. '.repeat(14)}</p>`;
      expect(read(`${page}<p>${words}</p>`)).toBeUndefined();
    },
  );

  it('isn’t where there’s little to say of it', () => {
    const page = (length: number) => `<h1>Night Pilot</h1><p>CV ${'a'.repeat(length - 3)}</p>`;
    expect(read(page(399))).toBeUndefined();
    expect(read(page(400))).toBeDefined();
    // What's beside it doesn't count.
    expect(read(`${page(300)}<aside>${'a'.repeat(300)}</aside>`)).toBeUndefined();
  });

  it.each(['Lorem ipsum dolor sit amet.', 'This is placeholder text. Click to change it.'])(
    'isn’t where nobody has written of it yet: “%s”',
    (words) => {
      expect(read(`${PILOT}<p>${words}</p>`)).toBeUndefined();
    },
  );

  it('has a posting without what the page has around it', () => {
    const around = [
      '<nav>Boats</nav>',
      '<form><label>Your name</label></form>',
      '<select><option>Oslo</option></select>',
      '<button>Apply</button>',
      '<aside>Fleet Planner</aside>',
    ];
    const posting = wordsOf(`${PILOT}${around.join('')}<p>Ahoy</p>`);
    expect(posting).toContain('Ahoy');
    for (const words of ['Boats', 'Your name', 'Oslo', 'Apply', 'Fleet Planner']) {
      expect(posting).not.toContain(words);
    }
    expect(wordsOf(`${PILOT}<nav>Ahoy`)).not.toContain('Ahoy');
    expect(wordsOf(`${PILOT}<footer>Ahoy</footer>`)).not.toContain('Ahoy');
    expect(wordsOf(`<main>${PILOT}</main><p>Ahoy</p>`)).not.toContain('Ahoy');
  });

  it('has its place in a few lines after its title, beside it, or right before it', () => {
    const lines = (count: number) => '<li>Rope</li>'.repeat(count);
    const at = (after: string, before = '') =>
      read(`${before}<h1>Night Pilot</h1>${after}${MUCH}`)?.place;
    expect(at(`${lines(13)}<li>Hamburg</li>`)).toBe('Hamburg');
    expect(at(`${lines(14)}<li>Hamburg</li>`)).toBe('');
    expect(at('<aside><b>Location</b><span>Hamburg</span></aside>')).toBe('Hamburg');
    expect(at('', `<p>Hamburg</p>${lines(2)}`)).toBe('Hamburg');
    expect(at('', `<p>Hamburg</p>${lines(3)}`)).toBe('');
    expect(at('<nav><a>Hamburg</a></nav>')).toBe('');
    expect(at('', '<nav><a>Hamburg</a></nav>')).toBe('');
    expect(at('', '<select><option>Oslo</option><option>Hamburg</option></select>')).toBe('');
    expect(at('', '<header><p>Hamburg</p></header>')).toBe('');
    expect(at('</header>', '<header><p>Hamburg</p>')).toBe('Hamburg');
    // One that's open still can be around all of the page.
    expect(at('', '<form><nav><a>Oslo</a></nav><p>Hamburg</p>')).toBe('Hamburg');
  });

  it('has the place that a link to it says', () => {
    expect(read(PILOT, { said: ['Night Pilot', 'Hamburg'] })?.place).toBe('Hamburg');
  });

  it.each([
    ['', ['SE']],
    ['Remote', ['SE']],
    ['Location: quay 4', ['SE']],
    ['Location: Pellworth', ['NO']],
    // What names a country, or a part of the world, is read as any other place is.
    ['Hamburg', undefined],
    ['Remote, Europe', undefined],
  ])('is in its place’s country, else the site’s own: %s', (line, countries) => {
    expect(read(PILOT, { country: 'SE', said: [line] })?.countries).toEqual(countries);
  });

  it('has no country where neither its place nor the site says one', () => {
    expect(read(PILOT)).not.toHaveProperty('countries');
    expect(read(PILOT, { said: ['Remote'] })).toMatchObject({ place: 'Remote' });
    expect(read(PILOT, { said: ['Remote'] })).not.toHaveProperty('countries');
  });

  it.each([
    'Closed',
    'Closed Now',
    'Vervuld',
    'Geschlossen!',
    'Closed · 12 May',
    'Hamburg · Closed',
    'Full-time | Closed | 12 May',
    'Hamburg • Closed',
    'Hamburg / Closed',
    'Hamburg - Closed',
    'Status: Closed',
    'Job status:filled',
  ])('isn’t one that’s marked as taken beside its title: “%s”', (word) => {
    expect(read(PILOT.replace('</h1>', `</h1><p>${word}</p>`))).toBeUndefined();
    expect(read(PILOT, { said: ['Night Pilot', word] })).toBeUndefined();
    for (const said of [
      `Night Pilot (${word})`,
      `Night Pilot - ${word}`,
      `Night Pilot: ${word}`,
      `${word} | Night Pilot`,
    ]) {
      expect(titled(said)).toBeUndefined();
    }
    // It can be a shop's hours, or what's beside another job.
    const hours = `${'<p>Rope</p>'.repeat(14)}<p>Sunday</p><p>${word}</p>`;
    expect(read(PILOT + hours)).toBeDefined();
    expect(read(PILOT.replace('</h1>', `</h1><aside>${word}</aside>`))).toBeDefined();
  });

  it.each(['&middot;', '&bull;'])('isn’t one that’s marked as taken after a “%s”', (dot) => {
    expect(read(PILOT.replace('</h1>', `</h1><p>Hamburg ${dot} Closed</p>`))).toBeUndefined();
  });

  it.each(['Status: Open', 'Semi-closed decks', 'Semi-closed'])('is open beside “%s”', (line) => {
    expect(read(PILOT.replace('</h1>', `</h1><p>${line}</p>`))?.title).toBe('Night Pilot');
  });

  it.each([
    'This role is now closed.',
    'The position has been filled!',
    'This position has already been filled',
    'Unfortunately, this posting has expired.',
    'Applications are closed',
    'This position has been filled. Thank you for your interest.',
    'This vacancy is now closed for applications.',
    'This job is closed to new applicants! See our others.',
    'Applications are no longer accepted',
    'Thank you for your interest. This position has been filled.',
    'Thank you. We are no longer accepting applications.',
    'We’re sorry, but this job is no longer available.',
    'We are sorry, this job has closed',
    'Applications are no longer being accepted.',
    'This job has expired!',
    'Job expired',
    'Sorry, this job posting has closed',
    'This position is no longer open to applicants',
    'This job is no longer accepting applications.',
    'This role is no longer available',
    'This listing is no longer active.',
    'We are no longer accepting applications.',
    'We’re currently no longer accepting applications',
    'Diese Stelle ist bereits besetzt.',
    'Deze vacature is vervuld',
    'L’offre est pourvue',
  ])('isn’t one that’s said to be taken, wherever that is: “%s”', (line) => {
    expect(read(`${PILOT}${'<p>Rope</p>'.repeat(20)}<p>${line}</p>`)).toBeUndefined();
    expect(read(PILOT, { said: ['Night Pilot', line] })).toBeUndefined();
    expect(titled(`Night Pilot (${line})`)).toBeUndefined();
    expect(titled(`Night Pilot | ${line}`)).toBeUndefined();
    expect(titled(`Night Pilot - ${line}`)).toBeUndefined();
  });

  it.each([
    'Closed on Sundays',
    'The harbour is closed',
    'Filled with boats',
    'Open until filled',
    'Open until <strong>the position is filled</strong>.',
    '<b>Closing date:</b> until <b>position is filled</b>',
    'The job is filled with boats',
    'The position is closed to the wind',
    'The harbour is no longer open',
    'The position will be closed when it’s filled',
  ])('can say something else of that: “%s”', (line) => {
    expect(read(PILOT.replace('</h1>', `</h1><p>${line}</p>`))).toBeDefined();
  });

  it.each([
    'This position is <strong>no longer available</strong>.',
    'This position has been <b>filled</b>.',
    'This <a href="/jobs">position</a> has been filled',
    'This <span>position</span> has been filled',
    '<b>Night boats</b><span>This position is filled</span><b>See our others</b>',
    '<strong>This job has expired</strong> <a>View similar jobs</a>',
  ])('is said to be taken whatever is around some of the words: “%s”', (line) => {
    expect(read(`${PILOT}${'<p>Rope</p>'.repeat(20)}<p>${line}</p>`)).toBeUndefined();
  });

  it('goes on after what’s quoted there, with who said it', () => {
    const said = '<blockquote><p>I like it.</p><footer>A pilot</footer> </blockquote>';
    expect(read(PILOT.replace('</h1>', `</h1>${said}`))).toBeDefined();
    expect(wordsOf(`${PILOT}${said}<p>Ahoy</p>`)).toContain('Ahoy');
    expect(wordsOf(`${PILOT}<footer-top>Ahoy</footer></blockquote>`)).toContain('Ahoy');
    // The page's own is where it ends, whatever's in it.
    expect(wordsOf(`${PILOT}<footer>Kelp</footer>${said}<p>Ahoy</p>`)).not.toContain('Ahoy');
  });

  it('has parts of its own, whose names only start as others’ do', () => {
    const own = (name: string) => `<${name}-menu>Share</${name}-menu>`;
    for (const name of ['nav', 'header', 'form', 'select', 'button', 'footer', 'aside']) {
      expect(read(PILOT.replace('</h1>', `</h1>${own(name)}`)), name).toBeDefined();
      expect(read(`${own(name)}${PILOT}`), name).toBeDefined();
    }
    // One that's closed is taken out up to its own end, not to such a part's.
    for (const name of ['nav', 'header', 'form', 'select', 'button']) {
      const place = `<${name}>${own(name)}<p>Hamburg</p></${name}><h1>`;
      expect(read(PILOT.replace('<h1>', place))?.place, name).toBe('');
      const unopened = `${own(name)}<p>Hamburg</p></${name}><h1>`;
      expect(read(PILOT.replace('<h1>', unopened))?.place, name).toBe('Hamburg');
    }
  });

  it('can have as long a menu as any page that’s read', () => {
    expect(read(`<nav>${'a'.repeat(15_000_000)}</nav>${PILOT}`)).toBeDefined();
  });

  it('is read in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of [
      '<nav>',
      '<header>',
      '<aside',
      '<form ',
      '<p',
      '</main',
      '<footer',
      '<footer>',
      '<',
    ]) {
      const many = broken.repeat(600_000 / broken.length);
      read(PILOT + many);
      read(many + PILOT);
    }
    expect(performance.now() - began).toBeLessThan(3000);
  });
});
