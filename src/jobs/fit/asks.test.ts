import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../../boards/description';
import { asksOf, keyOf, wordsOf } from './asks';

const JOB = { title: 'Senior Fleet Planner', company: 'Harbour Ferries', place: 'Ystad, Sweden' };

const part = (heading: string | undefined, ...lines: string[]): PostingPart => ({
  headings: heading === undefined ? [] : [heading],
  lines,
});

/** Each term as the posting writes it, with how much it counts and whether it's asked for. */
const termsOf = (parts: readonly PostingPart[], job = JOB) =>
  asksOf(job, parts)?.terms.map(({ shown, weight, asked }) => [shown, weight, asked]);

describe('what a posting asks for', () => {
  it('counts a term where it asks most, where it says what the job is less, and a bonus least', () => {
    expect(
      termsOf([
        part('What you’ll do', 'Run ECDIS'),
        part('What you’ll bring', 'Route planning, AIS and ECDIS'),
        part('Nice to have', 'A pilotage exemption'),
      ]),
    ).toEqual([
      ['ECDIS', 3, true],
      ['Route planning', 3, true],
      ['AIS', 2, true],
      ['pilotage exemption', 0.75, true],
    ]);
  });

  it('reads nothing from the company’s own parts, its benefits, or its notices on', () => {
    expect(
      termsOf([
        part('About us', 'Harbour Ferries sails the Sound from Ystad.'),
        part('Benefits', 'Kayak club membership'),
        part('Requirements', 'Tidal modelling', 'We are an equal opportunity employer.', 'Sonar'),
        part('Sweden', 'Sauna access'),
        part('Requirements', 'Private dental cover'),
      ]),
    ).toEqual([['Tidal modelling', 3, true]]);
  });

  it('reads a posting whose one heading is about the company as the job’s', () => {
    for (const heading of ['About the company', 'About us', 'Who we are & why join us']) {
      expect(termsOf([part(heading, 'Tidal modelling')])).toEqual([
        ['Tidal modelling', 1.5, false],
      ]);
    }
    expect(termsOf([part('Benefits', 'Kayak club membership')])).toBeUndefined();
  });

  it('stops a part at a notice’s own wording, not at words a job can ask for', () => {
    expect(
      termsOf([
        part(
          'Requirements',
          'Protecting personal data under GDPR',
          'Services for people with disabilities',
          'Drafting privacy policies',
          'Sonar',
        ),
      ])?.map(([shown]) => shown),
    ).toEqual(['Protecting personal data', 'privacy policies', 'GDPR', 'disabilities', 'Sonar']);
    const notices = [
      'Harbour Ferries is an equal opportunity employer.',
      'Ask us for a reasonable accommodation at any step.',
      'Any personal data contained in your application is kept for a year.',
      'Read our applicant privacy notice.',
      'Originally posted on startup.jobs',
    ];
    for (const notice of notices) {
      expect(termsOf([part('Requirements', 'Tidal modelling', notice, 'Sonar')])).toEqual([
        ['Tidal modelling', 3, true],
      ]);
    }
  });

  it('reads a part on who they’re looking for as what it asks', () => {
    for (const heading of ['Who we are looking for', 'Who we’re looking for']) {
      expect(termsOf([part(heading, 'Sonar mapping')])).toEqual([['Sonar mapping', 3, true]]);
    }
  });

  it('reads a line that calls itself a bonus as one, wherever it is', () => {
    expect(termsOf([part('Requirements', 'Nice to have: sonar mapping')])).toEqual([
      ['sonar mapping', 0.75, true],
    ]);
  });

  it('cuts phrases at small words, words every posting uses, verbs, adverbs and traits', () => {
    expect(
      termsOf([
        part(
          'Requirements',
          'Strong executive communication and proven ability to quickly build stakeholder trust',
          'Proactive, tenacious and organised; conducting thorough analysis',
        ),
      ])?.map(([shown]) => shown),
    ).toEqual(['executive communication', 'stakeholder trust', 'thorough analysis']);
  });

  it('writes a term as the posting first does, less a possessive', () => {
    expect(termsOf([part('Requirements', 'The port’s tide tables')])).toEqual([
      ['port tide tables', 4, true],
    ]);
  });

  it('takes a word that says little alone only in a phrase', () => {
    expect(
      termsOf([part('Requirements', 'Systems, data and software', 'Distributed systems')])?.map(
        ([shown]) => shown,
      ),
    ).toEqual(['Distributed systems']);
  });

  it('takes a number, a count or a span of time for no term, and keeps a number in a phrase', () => {
    expect(
      termsOf([
        part(
          'Requirements',
          'Five years planning freight',
          'Two+ years with AIS, at least twenty-five on the water',
          'Several seasons crewing, a dozen vessels, hundreds of sailings a week',
          'Six Sigma and first aid',
          'A five-year record of chartering, a 24-hour rota and two-factor sign-in',
        ),
      ])?.map(([shown]) => shown),
    ).toEqual([
      'planning freight',
      'seasons crewing',
      'Six Sigma',
      'first aid',
      'two-factor sign-in',
      'AIS',
      'water',
      'vessels',
      'sailings',
      'chartering',
      'rota',
    ]);
  });

  it('keeps C++, Node.js and CI/CD whole, and counts a term written two ways as one', () => {
    expect(
      termsOf([
        part('Requirements', 'C++, Node.js and CI/CD', 'Port policies', 'port policy', 'Pilotage'),
      ])?.map(([shown, weight]) => [shown, weight]),
    ).toEqual([
      ['Port policies', 6],
      ['C++', 2],
      ['Node.js', 2],
      ['CI/CD', 2],
      ['Pilotage', 2],
    ]);
  });

  it('leaves out the company, the job’s place, places anywhere, numbers and languages', () => {
    expect(
      termsOf([
        part(
          'Requirements',
          'Harbour Ferries routes in Ystad, Norway, EMEA and the United Kingdom',
          '24/7 rota, 30% travel, Spanish',
        ),
      ])?.map(([shown]) => shown),
    ).toEqual(['routes', 'rota', 'travel']);
  });

  it('reads the most years it asks for, a range by its low end, and years in words', () => {
    const asked = (...lines: string[]) => asksOf(JOB, [part('Requirements', ...lines)])?.years;
    expect(asked('5+ years of fleet planning', '2 years with AIS')).toBe(5);
    expect(asked('3-5 years at sea')).toBe(3);
    expect(asked('At least three years on the bridge')).toBe(3);
    expect(asked('Crew aged 18 to 60 years old', 'Within 90 days')).toBeUndefined();
  });

  it('reads the least degree it asks for, and none where it would only like one', () => {
    const asked = (...lines: string[]) => asksOf(JOB, [part('Requirements', ...lines)])?.degree;
    expect(asked('Bachelor’s or Master’s degree in Marine Science')).toBe('bachelor');
    expect(asked('BS/MS in Physics')).toBe('bachelor');
    expect(asked('A PhD in oceanography')).toBe('doctorate');
    expect(asked('A degree in navigation')).toBe('bachelor');
    expect(asked('Master’s degree in Computer Science')).toBe('master');
    expect(asked("Master's degree in navigation")).toBe('master');
    expect(asked('PhD degree in oceanography')).toBe('doctorate');
    expect(asked("Associate's degree in marine engineering")).toBe('associate');
    expect(asked('Time as an associate planner')).toBeUndefined();
    expect(asked('Bachelor in Marine Science')).toBe('bachelor');
    expect(asked('Master in Finance')).toBe('master');
    expect(asked('Bachelor or Master in navigation')).toBe('bachelor');
    expect(asked('Associate or Bachelor’s degree in nursing')).toBe('associate');
    expect(asked('Time as an associate in a port office')).toBeUndefined();
    expect(asked('Hired as an associate or senior planner')).toBeUndefined();
    expect(asked('A B.S., M.S. or Ph.D. in physics')).toBe('bachelor');
    expect(asked('Working towards a B.S., M.S., Ph.D., or advanced degree')).toBeUndefined();
    expect(asked('Bachelor’s degree or equivalent experience')).toBeUndefined();
    expect(asked('MBA preferred')).toBeUndefined();
    expect(asked('Currently enrolled in a Master’s program')).toBeUndefined();
    expect(asked('Master your craft', 'Proficiency in MS Office')).toBeUndefined();
  });

  it('reads the languages it asks someone to speak, but English', () => {
    const asked = (...lines: string[]) => asksOf(JOB, [part('Requirements', ...lines)])?.languages;
    expect(asked('Fluent Norwegian and English', 'Native-level German')).toEqual([
      'Norwegian',
      'German',
    ]);
    expect(asked('Experience with German ports')).toEqual([]);
    expect(asked('Fluent Norwegian and English. Danish is a plus')).toEqual(['Norwegian']);
  });

  it('reads nothing it asks from a part that’s a bonus, where no part says what it asks', () => {
    const lines = ['Fluent Norwegian', '5+ years at sea', 'A master’s degree'];
    const asks = asksOf(JOB, [part('The job', 'Route planning'), part('Nice to have', ...lines)]);
    expect(asks).toMatchObject({ languages: [] });
    expect(asks).not.toHaveProperty('years');
    expect(asks).not.toHaveProperty('degree');
  });

  describe('under a heading over what’s needed and what’s liked', () => {
    const LINES = ['5+ years at sea', 'A bachelor’s degree', 'Fluent German and English'];
    const under = (heading: string) => {
      const asks = asksOf(JOB, [part('The job', 'Route planning'), part(heading, ...LINES)]);
      return [asks?.years, asks?.degree, asks?.languages];
    };
    const ASKED = [5, 'bachelor', ['German']];
    const NOTHING = [undefined, undefined, []];
    const NEEDED = ['Required', 'Minimum', 'Basic', 'Essential', 'Must have', 'Mandatory'];
    const PLAIN = ['Qualifications', 'Skills', 'Requirements', 'Your profile', 'What you’ll need'];
    const LIKED = ['Preferred', 'Nice to have', 'Desirable', 'Bonus', 'Good to have'];
    const SOFT = [
      ...[
        'Desired',
        'Additional',
        'Optional',
        'Extra',
        'Even better',
        'Good to know',
        'Beneficial',
      ],
      ...['Advantageous', 'Helpful', 'Useful'],
    ];
    const JOINS = [' and ', ' or ', ' & ', '/', ' / ', ', '];
    const pairs = (some: readonly string[], made: (one: string, liked: string) => string[]) =>
      some.flatMap((one) => LIKED.flatMap((liked) => made(one, liked)));

    it('reads what it asks, however they’re joined', () => {
      const both = JOINS.flatMap((join) => [
        ...pairs(NEEDED, (needed, liked) => [
          `${needed}${join}${liked} qualifications`,
          `${liked}${join}${needed.toLowerCase()} qualifications`,
          `${needed} skills${join}${liked.toLowerCase()} skills`,
        ]),
        ...pairs(PLAIN, (plain, liked) => [
          `${plain}${join}${liked}`,
          `${plain}${join}${liked.toLowerCase()} skills`,
        ]),
      ]);
      for (const heading of [
        ...both,
        'Requirements and nice to haves',
        'Must-haves and nice-to-haves',
        'What you’ll need and what’s nice to have',
        'Required (and preferred) skills',
        'Skills, experience and nice to haves',
        'Experience and preferred qualifications',
        'Experience at sea and preferred qualifications',
        'Knowledge and preferred skills',
        'Education, knowledge and preferred skills',
        'What you’ll need and what’s a plus',
        'What you’ll need and what is a plus',
        'Requirements and what would be a plus',
      ]) {
        expect(under(heading), heading).toEqual(ASKED);
      }
    });

    it('reads nothing where all of it is only liked, or it’s on pay', () => {
      const liked = [
        ...pairs(NEEDED, (needed, like) => {
          const need = needed.toLowerCase();
          return [
            like,
            `${like} (not ${need})`,
            `${like}, not ${need}`,
            `${like}, but not strictly ${need}`,
            `Not ${need}, ${like.toLowerCase()}`,
            `Not strictly ${need} and ${like.toLowerCase()}`,
            `${like} requirements`,
          ];
        }),
        ...JOINS.flatMap((join) =>
          pairs(PLAIN, (plain, like) => [
            `${like} ${plain.toLowerCase()}${join}experience`,
            `${like} experience${join}${plain.toLowerCase()}`,
            `${like} skills${join}nice to haves`,
            `${plain}${join}experience ${like.toLowerCase()}`,
          ]),
        ),
        ...SOFT.flatMap((soft) =>
          JOINS.flatMap((join) => [
            `${soft}${join}nice to have`,
            `${soft} skills${join}nice to have`,
            `${soft} experience${join}preferred skills`,
          ]),
        ),
      ];
      for (const heading of [
        ...liked,
        'Bonus: basic knowledge of tides',
        'Nice-to-haves',
        'Basic skills preferred',
        'Working hours and bonus',
        'Working hours and a bonus',
        'Our benefits and nice to haves',
        'Extras / nice to have',
        'Advantages / nice to have',
        'Skills that are an advantage / nice to have',
        'How to stand out / nice to have',
        'Skills to stand out / nice to have',
        'Handy at sea / nice to have',
        'Basic salary and bonus',
        'Minimum wage and bonus',
        'Basic pay, plus commission',
      ]) {
        expect(under(heading), heading).toEqual(NOTHING);
      }
    });
  });

  it('asks for the language it’s written in, whatever part says most of it, and only once', () => {
    const intro =
      'Wir sind ein kleines Team am Hafen und planen mit den Lotsen die Routen der Fähren.';
    const about = part('About us', intro, 'Du bist bei uns auf der See zu Hause.');
    const asked = (...lines: string[]) =>
      asksOf(JOB, [about, part('Requirements', ...lines)])?.languages;
    expect(asked('Erfahrung mit ECDIS')).toEqual(['German']);
    expect(asked('Fluent Norwegian', 'Fluent German')).toEqual(['German', 'Norwegian']);
    // Told as Chinese, and asked for as Mandarin.
    const lines = ['规划渡轮航线', '关注海上天气', 'Fluent Mandarin, 与领航员沟通'];
    expect(asksOf(JOB, [part('Requirements', ...lines)])?.languages).toEqual(['Chinese']);
  });

  it('takes no word for how well a language is spoken as a term, but in a phrase that names more', () => {
    const terms = (...lines: string[]) =>
      termsOf([part('Requirements', ...lines)])?.map(([shown]) => shown);
    expect(
      terms(
        'Fluent Norwegian',
        'Fluency in Dutch, or bilingual in French and English',
        'Native-level German, C1 level Danish or near-native Finnish',
        'Native speaker of Polish',
        'Mother tongue Italian',
        'Full professional proficiency in Spanish',
        'You speak Swedish, written and spoken',
        'Conversational Greek',
        'Near-native fluency in Japanese, or fluent business Korean',
        'Fluent speaker of Dutch, professional fluency in French',
        'Bilingual English/Spanish',
        'Intermediate (B1+) or upper-intermediate Turkish',
        'A good command of English, and other languages',
        'C1-level German, B2/C1 Danish or near-fluent Finnish',
        'Near‑native Dutch, native‐like Greek and mother‑tongue Polish',
      ),
    ).toEqual([]);
    expect(terms('React Native and conversational design')).toEqual([
      'React Native',
      'conversational design',
    ]);
    expect(terms('Native mobile apps, professional services and public speaking')).toEqual([
      'Native mobile apps',
      'professional services',
      'public speaking',
    ]);
    expect(terms('Cloud-native systems')).toEqual(['Cloud-native systems']);
    expect(terms('Strong verbal and written communication skills')).toEqual([
      'written communication',
    ]);
  });

  it('reads the years, degree and languages only where it asks, where it says what it asks', () => {
    expect(
      asksOf(JOB, [
        part('About the role', '10 years ago we started with a Master’s in fluent Danish'),
        part('Requirements', 'Route planning'),
      ]),
    ).toMatchObject({ languages: [] });
    expect(asksOf(JOB, [part(undefined, '4+ years at sea')])?.years).toBe(4);
  });

  it('reads all of a posting that doesn’t say where it asks beside what its board lists', () => {
    const board = {
      ...part('Skills and experience', '0+ years of experience'),
      flat: true,
    } as const;
    const words = ['You have 5 years at sea and a Bachelor’s degree', 'Fluent German is required'];
    const says = (...parts: PostingPart[]) => {
      const { years, degree, languages } = asksOf(JOB, [...parts, board]) ?? {};
      return [years, degree, languages];
    };
    expect(says(part(undefined, ...words))).toEqual([5, 'bachelor', ['German']]);
    expect(says(part(undefined, 'We sail every night'))).toEqual([0, undefined, []]);
    // What the board lists is asked for as well, where the posting has a heading for it.
    expect(says(part(undefined, ...words), part('Requirements', 'Knots'))).toEqual([
      ...[0, undefined, []],
    ]);
    expect(says(part('Nice to have', ...words))).toEqual([0, undefined, []]);
  });

  it('reads the title’s main words, less its level and what follows a comma or dash', () => {
    const title = (words: string) => asksOf({ ...JOB, title: words }, [part(undefined, 'Sea')]);
    expect(title('Senior Fleet Planner, Night Shift')?.title).toEqual(['fleet', 'planner']);
    expect(title('Lead Deck Officer - Ystad')?.title).toEqual(['deck', 'officer']);
    expect(title('Customer Success Manager')?.title).toEqual(['customer', 'success', 'manager']);
  });

  it('has nothing where the posting has no words of its own', () => {
    expect(asksOf(JOB, [])).toBeUndefined();
    expect(asksOf(JOB, [part('Benefits', 'A sauna')])).toBeUndefined();
  });
});

describe('a term’s words, as they’re compared', () => {
  it('are the same in plain text as beside an accent', () => {
    const plain = [
      'C++, C# and Node.js: CI/CD',
      "The ship's log, the crews' rota",
      'Route-planning -- 24/7, 3.5 knots...',
      'ETA+\nTidal\tmodelling_v2 #1',
      '',
    ];
    for (const text of plain) expect(wordsOf(`${text} Å`)).toEqual([...wordsOf(text), 'a']);
    expect(plain.flatMap(wordsOf)).toEqual([
      ...['c++', 'c#', 'and', 'node.js', 'ci/cd'],
      ...['the', 'ship', 'log', 'the', 'crews', 'rota'],
      ...['route-planning', '24/7', '3.5', 'knots'],
      ...['eta+', 'tidal', 'modelling', 'v2', '1'],
    ]);
  });

  it('have no case or accents, a hyphen’s parts apart, and a plural as its singular', () => {
    expect(keyOf(wordsOf('Route-Planning Policies'))).toBe(keyOf(wordsOf('route planning policy')));
    expect(keyOf(wordsOf('Sjöfart'))).toBe('sjofart');
    expect(keyOf(wordsOf('business status analysis'))).toBe('business status analysis');
  });
});
