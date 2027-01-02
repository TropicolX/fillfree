import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { keptIn, namedOn, namesIn, peopleIn, saidByRole, unplaced } from './people';

/*
 * Other people said by who they are (SPEC 4.14): made-up crew at Harbour Ferries, where a
 * deckhand worked before Coastal Crossings.
 */

const said = (text: string, known: readonly string[] = []) =>
  saidByRole(text, peopleIn([text], known), known);

describe('the people in their words', () => {
  it('are said by who their words say they are, beside the name, before it or after', () => {
    expect(said('My manager, Priya Shah, asked me to redraw the rota. Priya checked it.')).toBe(
      'My manager asked me to redraw the rota. My manager checked it.',
    );
    expect(said('I showed my manager Priya the rota, and Priya’s notes made it better.')).toBe(
      'I showed my manager the rota, and my manager’s notes made it better.',
    );
    expect(said('Dana Lee, our biggest client, rang twice. I called Dana back.')).toBe(
      'Our biggest client rang twice. I called our biggest client back.',
    );
    expect(said('I asked Sam (the skipper) first.')).toBe('I asked the skipper first.');
    expect(said('One evening a regular passenger, Mrs. Bello, missed the last boat.')).toBe(
      'One evening a regular passenger missed the last boat.',
    );
    expect(said('Our CEO, Ana de Souza, came aboard. Ana stayed an hour.')).toBe(
      'Our CEO came aboard. Our CEO stayed an hour.',
    );
    expect(said('My team lead (Kemi Adeyemi) asked me to own the rota.')).toBe(
      'My team lead asked me to own the rota.',
    );
    expect(said('The skipper, a quiet man called Femi, let me steer. Femi never said much.')).toBe(
      'The skipper, a quiet man, let me steer. The quiet man never said much.',
    );
    // Family, as an answer on a gap or on caring for someone names them.
    expect(said('I looked after my dad, Femi Bello, after his operation. Femi is well now.')).toBe(
      'I looked after my dad after his operation. My dad is well now.',
    );
    expect(said('My mother-in-law (Kemi) moved in, and my son Tunde started school.')).toBe(
      'My mother-in-law moved in, and my son started school.',
    );
  });

  it('are "someone", then "someone else", where only what they did says it', () => {
    expect(said('I covered for Tunde when Mrs Bello complained.')).toBe(
      'I covered for someone when someone else complained.',
    );
    expect(said('Then Tunde and I redrew it. Tunde said it would hold.')).toBe(
      'Then someone and I redrew it. Someone said it would hold.',
    );
    expect(said('Dr Okafor thanked the crew, and I thanked Jo, and Kemi agreed.')).toBe(
      'Someone thanked the crew, and I thanked someone else, and another person agreed.',
    );
    expect(said('Sarah O’Neil, who runs the port, said yes. I asked Tunde’s crew to help.')).toBe(
      'Someone, who runs the port, said yes. I asked someone else’s crew to help.',
    );
    expect(said('I gave Mrs Bello a seat.')).toBe('I gave someone a seat.');
    expect(said('Tunde said it would hold. Priya led the drill.')).toBe(
      'Someone said it would hold. Someone else led the drill.',
    );
    expect(said('The skipper and Lars said no.')).toBe('The skipper and someone said no.');
    expect(said('Tunde and I redrew it.')).toBe('Someone and I redrew it.');
    expect(said('The skipper sent me and Kemi home.')).toBe(
      'The skipper sent me and someone home.',
    );
    expect(said('- Tunde asked me to cover\n- I covered for Tunde twice')).toBe(
      '- Someone asked me to cover\n- I covered for someone twice',
    );
  });

  it('are someone where only a word of them is what the profile names, or a role says so', () => {
    expect(said('Dayo asked me to cover the till.', ['Dayo Hart'])).toBe(
      'Someone asked me to cover the till.',
    );
    expect(said('My manager, Tola, asked me to help.', ['Tola Foods'])).toBe(
      'My manager asked me to help.',
    );
    expect(said('My manager, Tola, asked me to help.', ['Tola'])).toBe(
      'My manager asked me to help.',
    );
    expect(said('I gave Mrs Bello a seat.', ['Bello'])).toBe('I gave someone a seat.');
    // What the profile names stays whole where someone shares a word of it.
    expect(
      said('I joined Tola Foods in 2021. My manager, Tola, asked me to help.', ['Tola Foods']),
    ).toBe('I joined Tola Foods in 2021. My manager asked me to help.');
    expect(
      said('Dayo Hart hired me as a cashier. Dayo asked me to cover the till.', ['Dayo Hart']),
    ).toBe('Dayo Hart hired me as a cashier. Someone asked me to cover the till.');
    // A word inside what the profile names, where the text names it, is no one.
    expect(said('Bank of Lagos asked me to stay.', ['Bank of Lagos'])).toBe(
      'Bank of Lagos asked me to stay.',
    );
  });

  it('are one person where their words name them two ways, said one way', () => {
    expect(said('Tunde said it would hold. Later I told Tunde Bakare and Mr Bakare agreed.')).toBe(
      'Someone said it would hold. Later I told someone and someone agreed.',
    );
    expect(said('Priya, my manager, asked Dana Lee. Dana said no, and Lee agreed.')).toBe(
      'My manager asked someone. Someone said no, and someone agreed.',
    );
    expect(said('My manager, Tunde, asked first. Later Tunde Bakare said no.')).toBe(
      'My manager asked first. Later my manager said no.',
    );
    expect(said('Tunde said it would hold, and Kemi agreed. Later Tunde Bakare thanked me.')).toBe(
      'Someone said it would hold, and someone else agreed. Later someone thanked me.',
    );
  });

  it('are found in one of their words and said so in all of them', () => {
    const texts = ['My manager, Priya, saw the gap.', 'helped Priya cut the queue'];
    const people = peopleIn(texts);
    expect(people).toEqual([{ name: 'Priya', first: 'my manager', as: 'my manager' }]);
    expect(saidByRole(texts[1] ?? '', people)).toBe('helped my manager cut the queue');
  });

  it('are never a company, a team, a day, a word a sentence starts with or a thing', () => {
    for (const text of [
      'Harbour Ferries asked me to run the night rota.',
      'I spoke to Coastal Crossings about it.',
      'Everyone agreed, and Finance said yes on Monday.',
      'In March we moved the deploys from Jenkins to GitHub Actions.',
      'When the radar failed, I told the crew.',
      'Results showed a 20% drop in late sailings.',
      'Automation led to a 30% cut in delays.',
      'Passengers complained about the delays, so I rewrote the notices.',
      'Fog decided it for us, and the fog stayed all night.',
      'Feedback showed a drop in complaints.',
      'Fog led to a late crossing.',
      'I spoke to Coastal Crossings Ltd about it.',
      // Looking after a system isn't looking after a person.
      'I looked after Salesforce for the sales team.',
    ]) {
      expect(said(text, ['Harbour Ferries', 'Coastal Crossings'])).toBe(text);
    }
  });

  it('are never where they were or what they used, where the words before it plainly say so', () => {
    for (const text of [
      'Every team at Pinemark Games wanted to launch in March.',
      'A customer at Kelp & Line wanted a refund.',
      'Support at Pinemark Games told us, and nobody at Kelpline Labs thought so.',
      'I was running nights at Kelpline and I wanted one full month.',
      'I was at Kelpline and I moved to nights.',
      'I trained a nurse on the ward at Kelpline who hated calling the doctor.',
      'I made a guide at the University of Saltmarsh who still use it.',
      'It used to be in Excel and I rebuilt it in Power BI.',
      'I had built it in Knotwise or Ropebook and I moved it.',
      'I built it using Kelpscript and I got it working.',
      'We already used Knotwise and I could start that day.',
      'On the client, React Query kept the last results.',
      'Matron wanted it on paper, and Theatre said no.',
    ]) {
      expect(said(text), text).toBe(text);
    }
    // Anyone else after the same words is someone still, and so is anyone after a month or a place.
    for (const [text, told] of [
      ['He shouted at Tunde and I stepped in.', 'He shouted at someone and I stepped in.'],
      ['He shouted all day at Tunde and I left.', 'He shouted all day at someone and I left.'],
      ['He threw a cup at Tunde and I left.', 'He threw a cup at someone and I left.'],
      ['She was angry at Tunde, a client of ours.', 'She was angry at a client of ours.'],
      ['I was at Tunde, a client, for an hour.', 'I was at a client for an hour.'],
      ['I was at Tunde (my client) yesterday.', 'I was at my client yesterday.'],
      ['I glanced at Priya, who nodded.', 'I glanced at someone, who nodded.'],
      ['He confided in Priya and I.', 'He confided in someone and I.'],
      ['I called in Priya, my manager, to look.', 'I called in my manager to look.'],
      [
        'I noticed it in Tunde, a patient recovering well.',
        'I noticed it in a patient recovering well.',
      ],
      ['When I came in Priya asked me to cover.', 'When I came in someone asked me to cover.'],
      [
        'When everyone was in Priya asked us to start.',
        'When everyone was in someone asked us to start.',
      ],
      ['Once it was in Priya asked us to start.', 'Once it was in someone asked us to start.'],
      ['Once they were in Priya and I started.', 'Once they were in someone and I started.'],
      ['We used Tunde, who had a van.', 'We used someone, who had a van.'],
      ['In March Priya asked me to cover.', 'In March someone asked me to cover.'],
      [
        'I was at Kelpline and Priya asked me to stay.',
        'I was at Kelpline and someone asked me to stay.',
      ],
      ['I relied on the client, Priya, for that.', 'I relied on the client for that.'],
      [
        'I called on the client, Tunde and his son, weekly.',
        'I called on the client and his son, weekly.',
      ],
      ['I relied on the client, Ana de Souza, for that.', 'I relied on the client for that.'],
      ['On the client, Ana de Souza, I was firm.', 'On the client I was firm.'],
      ['I called on the client, Priya every week.', 'I called on the client every week.'],
      ['When I was at Kelpline Priya asked me.', 'When I was at someone asked me.'],
      ['My first week at Kelpline Priya asked me.', 'My first week at someone asked me.'],
      ['Matron Bello asked me to stay.', 'Someone asked me to stay.'],
    ] as const) {
      expect(said(text), text).toBe(told);
    }
  });

  it('are someone after the title of their job, which stays, and a title alone is nobody', () => {
    const crew = 'Crew Manager, and the Duty Manager too.';
    for (const [words, as] of [
      ['I reported to Store Manager Femi Bello.', 'I reported to Store Manager someone.'],
      ['Reported to Femi Bello.', 'Reported to someone.'],
      ['I asked Leadbetter.', 'I asked someone.'],
      ['I asked Officer Bello.', 'I asked Officer someone.'],
      ['Store Manager Femi Bello said yes.', 'Store Manager someone said yes.'],
      ['I reported to Operations Manager.', 'I reported to Operations Manager.'],
      ['I reported to Kelp Desk Supervisor.', 'I reported to Kelp Desk Supervisor.'],
    ] as const)
      expect(said(`${words} ${crew}`)).toBe(`${as} ${crew}`);
  });

  it('are said as the person said who they are: first as they said it, then with “the”', () => {
    const told = [{ name: 'Tunde', as: 'a colleague' }];
    const text = 'I covered for Tunde. Tunde said it would hold.';
    expect(saidByRole(text, peopleIn([text], [], told))).toBe(
      'I covered for a colleague. The colleague said it would hold.',
    );
    const alone = 'I redrew it with Tunde.';
    expect(saidByRole(alone, peopleIn([alone], [], told))).toBe('I redrew it with a colleague.');
    const both = 'I thanked Jo, and Kemi agreed.';
    expect(saidByRole(both, peopleIn([both], [], [{ name: 'Jo', as: 'someone' }]))).toBe(
      'I thanked someone, and someone else agreed.',
    );
  });

  it('keep a name the person keeps, and leave what they said is no one', () => {
    const told = [
      { name: 'Tunde', as: 'Tunde' },
      { name: 'Python', as: null },
    ];
    const text = 'Tunde said I should have asked Python.';
    expect(saidByRole(text, peopleIn([text], [], told))).toBe(text);
  });

  it('are someone whose longer name holds one the person said is no one', () => {
    const told = [{ name: 'Ruby', as: null }];
    const text = 'I wrote it in Ruby, and my manager, Ruby Okafor, reviewed it.';
    expect(saidByRole(text, peopleIn([text], [], told), keptIn(told))).toBe(
      'I wrote it in Ruby, and my manager reviewed it.',
    );
    expect(unplaced(['I wrote it in Ruby. Later I paired with Ruby Okafor.'], [], told)).toEqual([
      { name: 'Ruby Okafor', shown: 'Ruby Okafor', sure: true },
    ]);
  });

  it('are as the person said, by the whole name or a part of it', () => {
    const kept = [{ name: 'Tunde Bakare', as: 'Tunde Bakare' }];
    const text = 'Tunde said hi. Tunde Bakare agreed.';
    expect(saidByRole(text, peopleIn([text], [], kept))).toBe(text);
    const told = [{ name: 'Tunde Bakare', as: 'my manager' }];
    const brief = 'Tunde said it would hold.';
    expect(saidByRole(brief, peopleIn([brief], [], told))).toBe('My manager said it would hold.');
  });

  it('leave words with no one in them as they are', () => {
    expect(peopleIn(['I ran the night rota for two years.'])).toEqual([]);
    expect(saidByRole('Priya said so.', [])).toBe('Priya said so.');
  });
});

describe('what a profile names', () => {
  it('is its companies, schools, projects and certifications, none of them a person', () => {
    const profile = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Harbour work',
      contact: { fullName: 'Jo Ferris', email: 'jo.ferris@example.com' },
      experience: [{ id: 'j1', company: 'Harbour Ferries', title: 'Deckhand' }],
      education: [{ id: 'e1', institution: 'Coastal College' }],
      projects: [{ id: 'r1', name: 'Tide Tables' }],
      skills: [{ id: 'k1', name: 'Ruby' }],
      certifications: [{ id: 'c1', name: 'Day Skipper', issuer: 'Sailing Board' }],
    });
    expect(namedOn(profile)).toEqual([
      'Harbour Ferries',
      'Coastal College',
      'Tide Tables',
      'Day Skipper',
      'Sailing Board',
    ]);
    expect(namedOn(undefined)).toEqual([]);
    expect(namesIn('Why Coastal Crossings, and why now? Tell us about Kubernetes.')).toEqual([
      'Coastal Crossings',
      'Tell',
      'Kubernetes',
    ]);
    // Not its skills: a colleague called Ruby is someone.
    expect(said('Ruby said the rota was wrong.', namedOn(profile))).toBe(
      'Someone said the rota was wrong.',
    );
  });
});

describe('the people the story card asks about', () => {
  it('are those said as someone, and names with nothing around them, in the order they come', () => {
    expect(
      unplaced([
        'I redrew it with Tunde in Portsmouth and moved the deploys to GitHub Actions. ' +
          'Mrs Bello said thanks, and my manager, Priya, agreed.',
      ]),
    ).toEqual([
      { name: 'Tunde', shown: 'Tunde', sure: false },
      { name: 'Bello', shown: 'Mrs Bello', sure: true },
    ]);
  });

  it('are asked about by name after the title of their job', () => {
    const names = (text: string) => unplaced([text]).map(({ name }) => name);
    expect(names('I redrew the rota with Store Manager Femi.')).toEqual(['Femi']);
    expect(names('I redrew the rota with Store Manager Femi Bello.')).toEqual(['Femi Bello']);
    expect(names('I worked with Store Manager Femi and the Duty Manager.')).toEqual(['Femi']);
    // A title alone is nobody's name, nor is a product's.
    expect(names('I worked with the Duty Manager and Lead Developer on it.')).toEqual([]);
    expect(names('I moved it with GitHub Actions.')).toEqual([]);
  });

  it('are never a company, a name at the start of a sentence, or someone already answered', () => {
    expect(
      unplaced(
        ['Lagos was hot that week. I worked nights for Harbour Ferries and covered for Tunde.'],
        ['Harbour Ferries'],
        [{ name: 'Tunde', as: 'a colleague' }],
      ),
    ).toEqual([]);
  });

  it('are none the person keeps or said is no one, and each once by their whole name', () => {
    expect(unplaced(['I covered for Tunde.'], [], [{ name: 'Tunde', as: 'Tunde' }])).toEqual([]);
    expect(unplaced(['I asked Ruby to plot it.'], [], [{ name: 'Ruby', as: null }])).toEqual([]);
    expect(unplaced(['I redrew it with Tunde, and later Tunde Bakare said thanks.'])).toEqual([
      { name: 'Tunde Bakare', shown: 'Tunde Bakare', sure: true },
    ]);
    expect(unplaced(['I worked with Tunde, and with Tunde Bakare on the rota.'])).toEqual([
      { name: 'Tunde Bakare', shown: 'Tunde Bakare', sure: false },
    ]);
    expect(unplaced(['Mr Bakare said hi, and Tunde Bakare agreed.'])).toEqual([
      { name: 'Tunde Bakare', shown: 'Tunde Bakare', sure: true },
    ]);
  });

  it('are found in each of its texts, and one person across them', () => {
    expect(unplaced(['I worked with Tunde.', 'The rota went to Kemi for sign-off.'])).toEqual([
      { name: 'Tunde', shown: 'Tunde', sure: false },
      { name: 'Kemi', shown: 'Kemi', sure: false },
    ]);
    expect(unplaced(['I covered the rota.', 'Later Kemi said it would hold.'])).toEqual([
      { name: 'Kemi', shown: 'Kemi', sure: true },
    ]);
    expect(unplaced(['I worked with Tunde.', 'Later I sailed with Tunde Bakare.'])).toEqual([
      { name: 'Tunde Bakare', shown: 'Tunde Bakare', sure: false },
    ]);
  });
});
