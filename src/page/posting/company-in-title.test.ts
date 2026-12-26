import { describe, expect, it } from 'vitest';
import { withTitlesCompany } from './company-in-title';
import type { JobOnPage } from './job';

const JOB: JobOnPage = {
  title: 'Harbour Pilot',
  company: '',
  place: '',
  facts: {},
  parts: [],
  from: 'page',
};
const PAGE = {
  title: 'Job Application for Harbour Pilot at Practice Studio',
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4100',
};

describe('the company of a job read from its page', () => {
  it('is the one its board’s title names, where the page gave none', () => {
    expect(withTitlesCompany(JOB, PAGE)).toEqual({ ...JOB, company: 'Practice Studio' });
  });

  it('is the one where its board always writes it, though its address names it another way', () => {
    const address = 'https://practice-studio.teamtailor.com/jobs/4417702/applications/new';
    expect(withTitlesCompany(JOB, { title: 'Harbour Pilot - Studio Nord', address })).toEqual({
      ...JOB,
      company: 'Studio Nord',
    });
  });

  it('is the one on Recruitee’s form on a site of the employer’s own', () => {
    const page = {
      title: 'Studio Nord - Harbour Pilot - Application',
      address: 'https://jobs.example.com/o/harbour-pilot/c/new',
    };
    expect(withTitlesCompany(JOB, page)).toEqual({ ...JOB, company: 'Studio Nord' });
  });

  it('stays as the page gave it', () => {
    const named = { ...JOB, company: 'Practice Studio Ltd' };
    expect(withTitlesCompany(named, PAGE)).toEqual(named);
  });

  it('stays unknown where the title doesn’t name the board’s, or the page isn’t on a board', () => {
    expect(withTitlesCompany(JOB, { ...PAGE, title: 'Harbour Pilot at Island Lines' })).toEqual(
      JOB,
    );
    expect(withTitlesCompany(JOB, { ...PAGE, address: 'https://jobs.example.com/4100' })).toEqual(
      JOB,
    );
    // On LinkedIn, beside a list of jobs, the title can be another's.
    const onLinkedIn = {
      title: 'Deckhand | Island Lines | LinkedIn',
      address: 'https://www.linkedin.com/jobs/view/4100000000/',
    };
    expect(withTitlesCompany(JOB, onLinkedIn)).toEqual(JOB);
  });
});
