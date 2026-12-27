import { describe, expect, it } from 'vitest';
import { jobNamed, jobOfTitle } from './job-named';

describe('the job a page is for, from its title', () => {
  it('takes off a board’s “Job Application for” and the company after “at”', () => {
    expect(
      jobNamed('Job Application for Harbour Pilot at Practice Studio', ['Practice Studio']),
    ).toBe('Harbour Pilot');
  });

  it('takes off the company at either end, whatever joins it', () => {
    expect(jobNamed('Northwind Freight - Deck Officer', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Deck Officer @ Northwind Freight', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Deck Officer | Northwind Freight', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Northwind Freight: Deck Officer', ['Northwind Freight'])).toBe('Deck Officer');
    expect(jobNamed('Deck Officer – Northwind Freight', ['northwind freight'])).toBe(
      'Deck Officer',
    );
  });

  it('takes off the company by any name it’s known by, its “Ltd” or its board’s hyphen aside', () => {
    expect(jobNamed('Harbour Ferries - Deckhand', ['Harbour Ferries Ltd'])).toBe('Deckhand');
    expect(jobNamed('Deckhand at Harbour Ferries, Inc.', ['harbour-ferries'])).toBe('Deckhand');
    expect(jobNamed('Northwind: Deckhand', ['Northwind Freight', 'northwind'])).toBe('Deckhand');
    expect(jobNamed('Deckhand - Smith-Jones', ['Smith-Jones'])).toBe('Deckhand');
  });

  it('with no company known, takes off only the board’s words before the job', () => {
    expect(jobNamed('Job Application for Harbour Pilot at Practice Studio')).toBe(
      'Harbour Pilot at Practice Studio',
    );
    expect(jobNamed('Application: Deck Officer')).toBe('Deck Officer');
  });

  it('leaves a job that only starts with the word “application”, or names its company in it', () => {
    expect(jobNamed('Application Engineer', ['Practice Studio'])).toBe('Application Engineer');
    expect(jobNamed('Applications Developer')).toBe('Applications Developer');
    expect(jobNamed('Practice Studio Liaison', ['Practice Studio'])).toBe(
      'Practice Studio Liaison',
    );
  });

  it('takes off no other company that only looks alike', () => {
    expect(jobNamed('Deck Officer at Smith & Co. (UK)', ['Smith & Co. (UK)'])).toBe('Deck Officer');
    expect(jobNamed('Deck Officer at SmithXCoX', ['Smith.Co.'])).toBe('Deck Officer at SmithXCoX');
  });

  it('keeps the title whole where taking anything off would leave nothing', () => {
    expect(jobNamed('Practice Studio', ['Practice Studio'])).toBe('Practice Studio');
    expect(jobNamed('  Job Application for  ')).toBe('Job Application for');
    expect(jobNamed('')).toBe('');
  });
});

describe('the job and company an application is kept under, from its page’s title', () => {
  const GREENHOUSE = 'https://job-boards.greenhouse.io/practicestudio/jobs/4417702';
  const ASHBY = 'https://jobs.ashbyhq.com/practice-studio/0c7e4a19-8b2d-4f6e-a1c3-9d5b7e2f4a60';
  const LEVER = 'https://jobs.lever.co/practice/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58/apply';

  it('are told apart as each board writes them', () => {
    const job = { title: 'Harbour Pilot, New Grad (2027)', company: 'Practice Studio' };

    expect(
      jobOfTitle(
        'Job Application for Harbour Pilot, New Grad (2027) at Practice Studio',
        GREENHOUSE,
      ),
    ).toEqual(job);
    expect(jobOfTitle('Harbour Pilot, New Grad (2027) @ Practice Studio', ASHBY)).toEqual(job);
    expect(jobOfTitle('Practice - Harbour Pilot', LEVER)).toEqual({
      title: 'Harbour Pilot',
      company: 'Practice',
    });
  });

  it('are where a board always has them, though its address names the company another way', () => {
    // The last "at" and "@" are the board's: a job's own come before.
    expect(
      jobOfTitle(
        'Job Application for Officer at Sea, Night Watch at Brightwater',
        'https://boards.greenhouse.io/bwtr/jobs/4417702',
      ),
    ).toEqual({ title: 'Officer at Sea, Night Watch', company: 'Brightwater' });
    expect(jobOfTitle('Officer @ Sea @ Brightwater', ASHBY)).toEqual({
      title: 'Officer @ Sea',
      company: 'Brightwater',
    });
    // Another board's titles have no one way, so only the board's own company is taken off.
    expect(jobOfTitle('Officer at Sea', LEVER)).toEqual({ title: 'Officer at Sea' });
  });

  describe('are Workable’s', () => {
    const PAGE = 'https://apply.workable.com/practice-studio/j/4B1D2F6A90';
    const job = { title: 'Harbour Pilot', company: 'Practice Studio' };

    it('on a job’s page, and on its form’s before and after it’s drawn', () => {
      expect(jobOfTitle('Harbour Pilot - Practice Studio', PAGE)).toEqual(job);
      expect(jobOfTitle('Harbour Pilot - Practice Studio', `${PAGE}/apply/`)).toEqual(job);
      expect(jobOfTitle('Harbour Pilot - Practice Studio - Application', `${PAGE}/apply/`)).toEqual(
        job,
      );
    });

    it('with a dash of the job’s own, or of the company’s', () => {
      const own = 'SG - Harbour Pilot - Studio Nord, Inc. (Ystad)';
      const named = { title: 'SG - Harbour Pilot', company: 'Studio Nord, Inc. (Ystad)' };
      expect(jobOfTitle(own, PAGE)).toEqual(named);
      expect(jobOfTitle(`${own} - Application`, `${PAGE}/apply/`)).toEqual(named);
      // The company's own is told by its name in the address.
      expect(jobOfTitle('Harbour Pilot - Practice - Studio - Application', PAGE)).toEqual({
        title: 'Harbour Pilot',
        company: 'Practice - Studio',
      });
    });

    it('with a part of the job’s in other letters', () => {
      expect(jobOfTitle('Harbour Pilot - Αθήνα - Practice Studio', PAGE)).toEqual({
        title: 'Harbour Pilot - Αθήνα',
        company: 'Practice Studio',
      });
      expect(jobOfTitle('Πλοηγός - Αθήνα - Practice Studio - Αίτηση', `${PAGE}/apply/`)).toEqual({
        title: 'Πλοηγός - Αθήνα',
        company: 'Practice Studio',
      });
    });

    it('where its address names no company', () => {
      expect(
        jobOfTitle(
          'Harbour Pilot - Practice Studio - Application',
          'https://apply.workable.com/j/4B1D2F6A90/apply',
        ),
      ).toEqual(job);
    });

    it.each([
      'Ansøgning',
      'Bewerbung',
      'Αίτηση',
      'Solicitud',
      'Candidatura',
      'Candidature',
      'Sollicitatie',
    ])('in each of its languages: %s', (after) => {
      expect(jobOfTitle(`Harbour Pilot - Practice Studio - ${after}`, `${PAGE}/apply/`)).toEqual(
        job,
      );
    });
  });

  it('are Personio’s, on a job’s page and its form’s', () => {
    const PAGE = 'https://practice-studio.jobs.personio.de/job/2904417';
    const job = { title: 'Harbour Pilot | Night (m/w/d)', company: 'Studio Nord | Practice' };
    // Named another way than in its address, and with a bar of its own, as its job has.
    expect(
      jobOfTitle('Harbour Pilot | Night (m/w/d) | Jobs at Studio Nord | Practice', PAGE),
    ).toEqual(job);
    expect(
      jobOfTitle(
        'Harbour Pilot | Night (m/w/d) | Jobs bei Studio Nord | Practice',
        `${PAGE}/apply`,
      ),
    ).toEqual(job);
    // Where the employer gave its page no name.
    expect(jobOfTitle('Harbour Pilot | Jobs bei', PAGE)).toEqual({ title: 'Harbour Pilot' });
  });

  it.each([
    'Banen bij Studio Nord',
    'Trabajos en Studio Nord',
    'Treballs a Studio Nord',
    'Empregos em Studio Nord',
    'Postes à Studio Nord',
    'Offerte di lavoro a Studio Nord',
    'Posturi la Studio Nord',
    'Jobb på Studio Nord',
    'Jobber for Studio Nord',
    'Job hos Studio Nord',
    'Työpaikat – Studio Nord',
    'Stanowiska w Studio Nord',
    'Pracovní místa ve společnosti Studio Nord',
    'Pracovné miesta v Studio Nord',
    'Poslovi u Studio Nord',
    'Állások Studio Nord',
    'İş İlanları Studio Nord',
  ])('are Personio’s in each of its languages: %s', (after) => {
    const page = 'https://practice-studio.jobs.personio.com/job/2904417';
    expect(jobOfTitle(`Harbour Pilot | ${after}`, page)).toEqual({
      title: 'Harbour Pilot',
      company: 'Studio Nord',
    });
  });

  it('are Teamtailor’s, the company after the last dash', () => {
    expect(
      jobOfTitle(
        'Harbour Pilot - Night - Studio Nord',
        'https://practice-studio.teamtailor.com/jobs/4417702-harbour-pilot/applications/new',
      ),
    ).toEqual({ title: 'Harbour Pilot - Night', company: 'Studio Nord' });
  });

  it('are Recruitee’s, its form’s without the word for it in the page’s language', () => {
    const job = { title: 'Harbour Pilot - Night', company: 'Studio Nord' };
    const page = 'https://practice-studio.recruitee.com/o/harbour-pilot';
    expect(jobOfTitle('Studio Nord - Harbour Pilot - Night', page)).toEqual(job);
    for (const word of ['Application', 'Bewerbung', 'Candidatar-se']) {
      expect(jobOfTitle(`Studio Nord - Harbour Pilot - Night - ${word}`, `${page}/c/new`)).toEqual(
        job,
      );
    }
    // On a site of the employer's own, in a language of the page's.
    for (const form of ['/o/harbour-pilot/c/new?source=board', '/l/en/o/harbour-pilot/c/new/']) {
      expect(
        jobOfTitle(
          'Studio Nord - Harbour Pilot - Night - Application',
          `https://careers.studio-nord.example${form}`,
        ),
      ).toEqual(job);
    }
    // Its own company's name whole, where its address says it: it can hold a dash.
    expect(
      jobOfTitle('Smith - Jones - Harbour Pilot', 'https://smith-jones.recruitee.com/o/pilot'),
    ).toEqual({ title: 'Harbour Pilot', company: 'Smith - Jones' });
  });

  it.each([
    ['Nord-Pier - Harbour Pilot', 'https://nord.recruitee.com/o/harbour-pilot', 'Nord-Pier'],
    [
      'Harbour Pilot - Studio Nord, Ystad',
      'https://studio-nord.teamtailor.com/jobs/4417702-harbour-pilot',
      'Studio Nord, Ystad',
    ],
    ['Harbour Pilot | Jobs at Nord-Pier', 'https://nord.jobs.personio.de/job/12', 'Nord-Pier'],
    ['Harbour Pilot - Nord-Pier', 'https://pier.teamtailor.com/jobs/4417702', 'Nord-Pier'],
  ])(
    'have the company whole where its address says only some of it: %s',
    (title, page, company) => {
      expect(jobOfTitle(title, page)).toEqual({ title: 'Harbour Pilot', company });
    },
  );

  it.each([
    ['Nord - Harbour Pilot', 'https://nord.teamtailor.com/jobs/4417702-harbour-pilot'],
    ['Harbour Pilot - Nord', 'https://nord.recruitee.com/o/harbour-pilot'],
  ])(
    'have the company the address names, where a title is the other way round: %s',
    (title, at) => {
      expect(jobOfTitle(title, at)).toEqual({ title: 'Harbour Pilot', company: 'Nord' });
    },
  );

  it('leave out the company by a name it’s known by already', () => {
    const away = 'https://careers.practice-studio.example/jobs/7';
    expect(jobOfTitle('Harbour Pilot at Practice Studio', away, ['Practice Studio Ltd'])).toEqual({
      title: 'Harbour Pilot',
    });
  });

  it('are LinkedIn’s, without its name or how many messages wait', () => {
    const address = 'https://www.linkedin.com/jobs/view/4100000000/';
    const job = { title: 'Harbour Pilot', company: 'Practice Studio' };

    expect(jobOfTitle('Harbour Pilot | Practice Studio | LinkedIn', address)).toEqual(job);
    expect(jobOfTitle('(2) Harbour Pilot | Practice Studio | LinkedIn', address)).toEqual(job);
    expect(jobOfTitle('Harbour Pilot | LinkedIn', address)).toEqual({ title: 'Harbour Pilot' });
  });

  it('are the title as it is on any other page, and where it names no job', () => {
    const away = 'https://careers.practice-studio.example/jobs/7';
    expect(jobOfTitle(' Harbour Pilot at Practice Studio ', away)).toEqual({
      title: 'Harbour Pilot at Practice Studio',
    });
    expect(jobOfTitle('Harbour Pilot', GREENHOUSE)).toEqual({ title: 'Harbour Pilot' });
    expect(jobOfTitle('Practice Studio', GREENHOUSE)).toEqual({ title: 'Practice Studio' });
    expect(jobOfTitle('', GREENHOUSE)).toEqual({ title: '' });
  });
});
