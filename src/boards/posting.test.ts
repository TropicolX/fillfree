import { describe, expect, it } from 'vitest';
import { applicationOf, formAt, formAway, isSentOn, postingAt, sameJob, thanksAt } from './posting';

/* Made-up employers and jobs, at addresses shaped as each board's are. */

const JOB = '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c';

describe('a posting, from its address', () => {
  it('reads a Greenhouse job on its new and old hosts, in the EU, and embedded', () => {
    const job = {
      board: 'greenhouse',
      company: 'northwindfreight',
      job: '4417702',
      applying: true,
    };

    expect(postingAt('https://job-boards.greenhouse.io/northwindfreight/jobs/4417702')).toEqual(
      job,
    );
    expect(
      postingAt('https://boards.greenhouse.io/northwindfreight/jobs/4417702?gh_src=abc#app'),
    ).toEqual(job);
    expect(postingAt('https://job-boards.eu.greenhouse.io/northwindfreight/jobs/4417702')).toEqual({
      ...job,
      eu: true,
    });
    // The form an employer's own page holds in a frame.
    expect(
      postingAt('https://boards.greenhouse.io/embed/job_app?for=northwindfreight&token=4417702'),
    ).toEqual(job);
    expect(
      postingAt(
        'https://job-boards.greenhouse.io/embed/job_app?token=4417702&for=northwindfreight',
      ),
    ).toEqual(job);
  });

  it('reads a Lever job and its application apart, and its EU host', () => {
    const job = { board: 'lever', company: 'brightwater', job: JOB };

    expect(postingAt(`https://jobs.lever.co/brightwater/${JOB}`)).toEqual({
      ...job,
      applying: false,
    });
    expect(postingAt(`https://jobs.lever.co/brightwater/${JOB}/apply?lever-source=x`)).toEqual({
      ...job,
      applying: true,
    });
    expect(postingAt(`https://jobs.eu.lever.co/brightwater/${JOB}/apply`)).toEqual({
      ...job,
      applying: true,
      eu: true,
    });
  });

  it('reads an Ashby job and its application, with a name that isn’t one plain word', () => {
    expect(postingAt(`https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}`)).toEqual({
      board: 'ashby',
      company: 'Kalmar Maritime',
      job: JOB,
      applying: false,
    });
    expect(postingAt(`https://jobs.ashbyhq.com/kalmar.maritime/${JOB}/application`)).toEqual({
      board: 'ashby',
      company: 'kalmar.maritime',
      job: JOB,
      applying: true,
    });
  });

  it('reads a Workable job and its application', () => {
    expect(postingAt('https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/')).toEqual({
      board: 'workable',
      company: 'parcel-studio',
      job: '7C1D2E3F4A',
      applying: false,
    });
    expect(postingAt('https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/apply/')).toEqual({
      board: 'workable',
      company: 'parcel-studio',
      job: '7C1D2E3F4A',
      applying: true,
    });
  });

  it('reads a Workable job at its short address, which names no employer', () => {
    // The address Workable's own API gives for a job, and for its form.
    expect(postingAt('https://apply.workable.com/j/7C1D2E3F4A')).toEqual({
      board: 'workable',
      job: '7C1D2E3F4A',
      applying: false,
    });
    expect(postingAt('https://apply.workable.com/j/7C1D2E3F4A/apply')).toEqual({
      board: 'workable',
      job: '7C1D2E3F4A',
      applying: true,
    });
    // No job after it: not an employer called "j".
    expect(postingAt('https://apply.workable.com/j/')).toBeUndefined();
  });

  it('reads a Workday tenant, its job and whether it’s being applied to, on both its domains', () => {
    expect(
      postingAt(
        'https://harbourline.wd5.myworkdayjobs.com/en-US/Careers/job/Ystad/Fleet-Planner_R-00412',
      ),
    ).toEqual({
      board: 'workday',
      company: 'harbourline',
      job: 'Fleet-Planner_R-00412',
      applying: false,
    });
    expect(
      postingAt(
        'https://harbourline.wd5.myworkdayjobs.com/Careers/job/Ystad/Fleet-Planner_R-00412/apply/applyManually',
      ),
    ).toMatchObject({ company: 'harbourline', job: 'Fleet-Planner_R-00412', applying: true });
    expect(
      postingAt(
        'https://wd5.myworkdaysite.com/recruiting/harbourline/Careers/job/Ystad/Fleet-Planner_R-00412',
      ),
    ).toMatchObject({ board: 'workday', company: 'harbourline', job: 'Fleet-Planner_R-00412' });
  });

  it('reads a Recruitee job and its application, by the employer’s name in the host', () => {
    const job = { board: 'recruitee', company: 'northwind-freight', job: 'fleet-planner-2' };
    const page = 'https://northwind-freight.recruitee.com/o/fleet-planner-2';
    expect(postingAt(`${page}?lang=en`)).toEqual({ ...job, applying: false });
    expect(postingAt(`${page}/c/new`)).toEqual({ ...job, applying: true });
    expect(postingAt(`${page}/c`)).toEqual({ ...job, applying: false });
    // In another of the site's languages.
    const inEnglish = page.replace('/o/', '/l/en/o/');
    expect(postingAt(inEnglish)).toEqual({ ...job, applying: false });
    expect(postingAt(`${inEnglish}/c/new`)).toEqual({ ...job, applying: true });
  });

  it('reads a Teamtailor job and its application by the job’s ID, whatever its title or language', () => {
    const job = { board: 'teamtailor', company: 'northwind-freight', job: '4417702' };
    const site = 'https://northwind-freight.teamtailor.com';
    for (const page of ['jobs/4417702-fleet-planner', 'jobs/4417702', 'en-GB/jobs/4417702-x-2']) {
      expect(postingAt(`${site}/${page}?ref=list`), page).toEqual({ ...job, applying: false });
      expect(postingAt(`${site}/${page}/applications/new`)).toEqual({ ...job, applying: true });
      expect(postingAt(`${site}/${page}/applications`)).toEqual({ ...job, applying: false });
    }
    // One in North America or Australia is a name further.
    expect(postingAt('https://tidewater.na.teamtailor.com/jobs/12-skipper')).toEqual({
      board: 'teamtailor',
      company: 'tidewater.na',
      job: '12',
      applying: false,
    });
    for (const page of [
      '',
      'jobs',
      'sv/jobs',
      'jobs/internal/12',
      'jobs/2nd-mate',
      'people/12-kim',
    ]) {
      expect(postingAt(`${site}/${page}`), page).toEqual({
        board: 'teamtailor',
        company: 'northwind-freight',
        applying: false,
      });
    }
  });

  it('reads a Personio job and its application, on either of its domains', () => {
    const job = { board: 'personio', company: 'kelpline-ports', job: '2904417' };
    for (const domain of ['de', 'com']) {
      const site = `https://kelpline-ports.jobs.personio.${domain}`;
      expect(postingAt(`${site}/job/2904417?language=en`)).toEqual({ ...job, applying: false });
      expect(postingAt(`${site}/job/2904417/apply`)).toEqual({ ...job, applying: true });
      for (const page of ['', 'xml', 'job', 'job/planner', 'privacy-policy/2904417'])
        expect(postingAt(`${site}/${page}`), page).toEqual({
          board: 'personio',
          company: 'kelpline-ports',
          applying: false,
        });
    }
  });

  it('reads an employer’s board with no job, as its front page', () => {
    for (const address of ['', 'o', 'l/en', 'api/offers/fleet-planner']) {
      expect(postingAt(`https://northwind-freight.recruitee.com/${address}`), address).toEqual({
        board: 'recruitee',
        company: 'northwind-freight',
        applying: false,
      });
    }
    expect(postingAt('https://job-boards.greenhouse.io/northwindfreight')).toEqual({
      board: 'greenhouse',
      company: 'northwindfreight',
      applying: false,
    });
    expect(postingAt('https://jobs.lever.co/brightwater/')).toEqual({
      board: 'lever',
      company: 'brightwater',
      applying: false,
    });
    expect(postingAt('https://boards.greenhouse.io/embed/job_board?for=northwindfreight')).toEqual({
      board: 'greenhouse',
      company: 'northwindfreight',
      applying: false,
    });
  });

  it('is nothing for another site, a board’s own pages, or no address at all', () => {
    expect(postingAt('https://careers.example.com/jobs/4417702')).toBeUndefined();
    expect(postingAt('https://jobs.lever.co/')).toBeUndefined();
    expect(postingAt('https://boards.greenhouse.io/embed/job_app?token=4417702')).toBeUndefined();
    expect(postingAt('http://jobs.lever.co/brightwater')).toBeUndefined();
    expect(postingAt('https://jobs.lever.co.example.com/brightwater')).toBeUndefined();
    // Workday's second domain with no tenant in the address: its first part isn't one.
    expect(
      postingAt('https://wd5.myworkdaysite.com/en-US/Careers/job/Ystad/Fleet-Planner_R-00412'),
    ).toBeUndefined();
    expect(postingAt('https://wd5.myworkdaysite.com/recruiting')).toBeUndefined();
    expect(postingAt('https://recruitee.com/o/fleet-planner')).toBeUndefined();
    expect(postingAt('https://app.recruitee.com/o/fleet-planner')).toBeUndefined();
    expect(postingAt('https://careers.northwind.recruitee.com/o/planner')).toBeUndefined();
    expect(postingAt('https://northwind.recruitee.com.example.com/o/planner')).toBeUndefined();
    for (const host of ['www.', '', 'app.', 'api.na.', 'na.', 'careers.northwind.']) {
      expect(postingAt(`https://${host}teamtailor.com/jobs/12-skipper`), host).toBeUndefined();
    }
    for (const host of ['www.personio.de', 'jobs.personio.de', 'kelpline.personio.de'])
      expect(postingAt(`https://${host}/job/12/apply`), host).toBeUndefined();
    expect(postingAt('not an address')).toBeUndefined();
  });
});

describe('two addresses of one job', () => {
  const same = (one: string, other: string) => {
    const [first, second] = [postingAt(one), postingAt(other)];
    if (first === undefined) throw new Error(`Not a posting: ${one}`);
    return sameJob(first, second);
  };
  const lever = `https://jobs.lever.co/brightwater/${JOB}`;

  it('are the same whichever of the job’s pages each is', () => {
    expect(same(lever, `${lever}/apply`)).toBe(true);
    expect(
      same(
        'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702',
        'https://job-boards.greenhouse.io/embed/job_app?for=northwindfreight&token=4417702',
      ),
    ).toBe(true);
    // Workable's short address names no employer, and its job's ID is no other's.
    const [short, long] = [
      'https://apply.workable.com/j/7C1D2E3F4A/apply',
      'https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/',
    ];
    expect([same(short, long), same(long, short)]).toEqual([true, true]);
  });

  it('aren’t for another job, employer, board or instance of a board, or no posting', () => {
    for (const other of [
      `https://jobs.lever.co/brightwater/${JOB.replace('3f2a', '4a3b')}`,
      'https://jobs.lever.co/brightwater',
      `https://jobs.lever.co/kelpline/${JOB}`,
      `https://jobs.ashbyhq.com/brightwater/${JOB}`,
      `https://jobs.eu.lever.co/brightwater/${JOB}`,
      `https://example.com/brightwater/${JOB}`,
    ]) {
      expect(same(lever, other), other).toBe(false);
    }
    expect(
      same('https://apply.workable.com/j/7C1D2E3F4A', 'https://apply.workable.com/j/8D2E3F4A5B'),
    ).toBe(false);
  });
});

describe('where a posting is applied to', () => {
  it('is the board’s own application address for the job', () => {
    const at = (address: string) => {
      const posting = postingAt(address);
      return posting === undefined ? undefined : applicationOf(posting);
    };

    // Not the posting, which can move to the employer's own site.
    const form =
      'https://job-boards.greenhouse.io/embed/job_app?for=northwindfreight&token=4417702';
    expect(at('https://boards.greenhouse.io/northwindfreight/jobs/4417702?gh_src=abc')).toBe(form);
    expect(at(form)).toBe(form);
    expect(at('https://job-boards.eu.greenhouse.io/northwindfreight/jobs/4417702')).toBe(
      'https://job-boards.eu.greenhouse.io/embed/job_app?for=northwindfreight&token=4417702',
    );
    expect(at(`https://jobs.lever.co/brightwater/${JOB}`)).toBe(
      `https://jobs.lever.co/brightwater/${JOB}/apply`,
    );
    expect(at(`https://jobs.eu.lever.co/brightwater/${JOB}/apply`)).toBe(
      `https://jobs.eu.lever.co/brightwater/${JOB}/apply`,
    );
    expect(at(`https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}`)).toBe(
      `https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}/application`,
    );
    // Workable's form is at the job's short address, with or without the employer known.
    expect(at('https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/')).toBe(
      'https://apply.workable.com/j/7C1D2E3F4A/apply',
    );
    expect(at('https://apply.workable.com/j/7C1D2E3F4A')).toBe(
      'https://apply.workable.com/j/7C1D2E3F4A/apply',
    );
    expect(at('https://northwind-freight.recruitee.com/o/fleet-planner')).toBe(
      'https://northwind-freight.recruitee.com/o/fleet-planner/c/new',
    );
    expect(at('https://tidewater.na.teamtailor.com/jobs/12-skipper')).toBe(
      'https://tidewater.na.teamtailor.com/jobs/12/applications/new',
    );
    expect(at('https://kelpline-ports.jobs.personio.com/job/12')).toBe(
      'https://kelpline-ports.jobs.personio.de/job/12/apply',
    );
  });

  it('is nothing for a board’s front page, or for Workday, whose address can’t be made from its parts', () => {
    const front = postingAt('https://jobs.lever.co/brightwater');
    const workday = postingAt(
      'https://harbourline.wd5.myworkdayjobs.com/Careers/job/Ystad/Fleet-Planner_R-00412',
    );

    expect(front && applicationOf(front)).toBeUndefined();
    expect(workday && applicationOf(workday)).toBeUndefined();
  });
});

describe('a posting whose form is a page of its own', () => {
  it('leads to the form from the posting, on the boards that keep them apart', () => {
    expect(formAway(`https://jobs.lever.co/brightwater/${JOB}`)).toBe(
      `https://jobs.lever.co/brightwater/${JOB}/apply`,
    );
    expect(formAway(`https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}?utm_source=list`)).toBe(
      `https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}/application`,
    );
    expect(formAway('https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/')).toBe(
      'https://apply.workable.com/j/7C1D2E3F4A/apply',
    );
    expect(formAway('https://northwind-freight.recruitee.com/o/fleet-planner')).toBe(
      'https://northwind-freight.recruitee.com/o/fleet-planner/c/new',
    );
  });

  it('is nothing on the form itself, a posting that holds its form, a front page or another site', () => {
    expect(formAway(`https://jobs.lever.co/brightwater/${JOB}/apply`)).toBeUndefined();
    expect(
      formAway(`https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}/application`),
    ).toBeUndefined();
    expect(
      formAway('https://job-boards.greenhouse.io/northwindfreight/jobs/4417702'),
    ).toBeUndefined();
    expect(formAway('https://boards.greenhouse.io/northwindfreight/jobs/4417702')).toBeUndefined();
    expect(formAway('https://jobs.lever.co/brightwater')).toBeUndefined();
    expect(formAway('https://careers.example.com/jobs/4417702')).toBeUndefined();
  });
});

describe('a job’s own form', () => {
  it('is a form’s page on each board, and Greenhouse’s posting, which holds its form', () => {
    for (const address of [
      `https://jobs.lever.co/brightwater/${JOB}/apply`,
      `https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}/application`,
      'https://apply.workable.com/parcel-studio/j/7C1D2E3F4A/apply/',
      'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702',
    ]) {
      expect(formAt(address), address).toBe(true);
    }
  });

  it('isn’t a posting with its form elsewhere, the page after a send, a front page or another site', () => {
    for (const address of [
      `https://jobs.lever.co/brightwater/${JOB}`,
      `https://jobs.lever.co/brightwater/${JOB}/thanks`,
      'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702/confirmation',
      'https://job-boards.greenhouse.io/northwindfreight',
      'https://careers.example.com/jobs/4417702',
    ]) {
      expect(formAt(address), address).toBe(false);
    }
  });
});

describe('the boards “Submit for me” sends on', () => {
  it('are the five whose forms were studied, and not the others or an employer’s own site', () => {
    for (const address of [
      'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702',
      `https://jobs.lever.co/brightwater/${JOB}/apply`,
      `https://jobs.ashbyhq.com/Kalmar%20Maritime/${JOB}/application`,
      'https://apply.workable.com/j/7C1D2E3F4A/apply',
      'https://harbourline.wd5.myworkdayjobs.com/Careers/job/Ystad/Fleet-Planner_R-00412/apply',
    ]) {
      expect(isSentOn(address), address).toBe(true);
    }
    for (const address of [
      'https://northwind-freight.recruitee.com/o/fleet-planner/c/new',
      'https://northwind-freight.teamtailor.com/jobs/4417702/applications/new',
      'https://kelpline-ports.jobs.personio.de/job/2904417/apply',
      'https://careers.example.com/jobs/4417702',
    ]) {
      expect(isSentOn(address), address).toBe(false);
    }
  });
});

describe('the page a board thanks them on', () => {
  it('is Greenhouse’s confirmation, of the job or of its form in an employer’s page, and Lever’s thanks', () => {
    expect(
      thanksAt('https://job-boards.greenhouse.io/northwindfreight/jobs/4417702/confirmation'),
    ).toBe(true);
    expect(
      thanksAt('https://boards.eu.greenhouse.io/northwindfreight/jobs/4417702/confirmation/?x=1'),
    ).toBe(true);
    expect(
      thanksAt(
        'https://boards.greenhouse.io/embed/job_app/confirmation?for=northwindfreight&token=4417702',
      ),
    ).toBe(true);
    expect(thanksAt(`https://jobs.lever.co/brightwater/${JOB}/thanks`)).toBe(true);
  });

  it('isn’t the job, its form, a board’s front page, another board’s or another site’s', () => {
    for (const address of [
      'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702',
      'https://job-boards.greenhouse.io/confirmation',
      `https://jobs.lever.co/brightwater/${JOB}/apply`,
      `https://jobs.lever.co/brightwater/${JOB}/confirmation`,
      'https://jobs.lever.co/thanks',
      `https://jobs.ashbyhq.com/brightwater/${JOB}/thanks`,
      'https://example.com/northwindfreight/jobs/4417702/confirmation',
      'not an address',
    ]) {
      expect(thanksAt(address), address).toBe(false);
    }
  });
});
