import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import { isBarePosting, isJobList, ownFields } from './own-fields';

/* Which of a board's fields are an application's, and which of its pages hold none. */

const FORM = 'https://harbour-ferries.recruitee.com/o/fleet-planner/c/new';
const POSTING = 'https://harbour-ferries.teamtailor.com/jobs/4100-fleet-planner';

let ids = 0;
const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});
const apart = { apart: true } as const;

describe('the application’s own fields', () => {
  const name = field('First name', { required: true });
  const search = field('Search jobs', apart);

  it('leaves out what a board has beside its form', () => {
    expect(ownFields({ fields: [search, name], address: FORM })).toEqual([name]);
  });

  it.each([
    ['one that must be answered', { label: 'Business email', required: true }],
    ['one that’s the person’s alone', { label: 'Are you a veteran?' }],
    ['an assessment', { label: 'Your take-home task', kind: 'file' as const }],
  ])('keeps %s, beside the form or not', (_what, more) => {
    const kept = field('', { ...more, ...apart });
    expect(ownFields({ fields: [kept, name], address: FORM })).toEqual([kept, name]);
  });

  it.each([
    ['an employer’s own site', 'https://careers.harbour-ferries.example/jobs/4100'],
    ['Workday, whose pages weren’t studied', 'https://ferries.wd3.myworkdayjobs.com/Careers'],
    ['a page whose address isn’t known', undefined],
  ])('keeps every one on %s', (_what, address) => {
    expect(ownFields({ fields: [search, name], address })).toEqual([search, name]);
  });
});

describe('an employer’s list of jobs', () => {
  const filters = ['Search', 'Department', 'Location', 'Type'].map((label) => field(label));

  it.each([
    ['Greenhouse', 'https://job-boards.greenhouse.io/practicestudio'],
    [
      'Greenhouse, in an employer’s page',
      'https://boards.greenhouse.io/embed/job_board?for=studio',
    ],
    ['Lever', 'https://jobs.lever.co/brightwater'],
    ['Ashby', 'https://jobs.ashbyhq.com/Kalmar%20Maritime'],
    ['Workable', 'https://apply.workable.com/parcel-studio/'],
    ['Recruitee', 'https://northwind-freight.recruitee.com/'],
    ['Teamtailor', 'https://harbour-ferries.teamtailor.com/jobs'],
    ['Personio', 'https://tidewater.jobs.personio.de/'],
  ])('is a page of %s that names no job', (_board, address) => {
    expect(isJobList({ fields: filters, address })).toBe(true);
    expect(isJobList({ fields: [], address })).toBe(true);
  });

  it('isn’t one that takes a resume, for any job', () => {
    const fields = [field('Name'), field('Resume', { kind: 'file' })];
    expect(isJobList({ fields, address: 'https://harbour-ferries.teamtailor.com/connect' })).toBe(
      false,
    );
  });

  it.each([
    ['a job', POSTING],
    ['Workday, whose pages weren’t studied', 'https://ferries.wd3.myworkdayjobs.com/Careers'],
    ['another site', 'https://careers.harbour-ferries.example/'],
    ['a page whose address isn’t known', undefined],
  ])('isn’t %s', (_what, address) => {
    expect(isJobList({ fields: filters, address })).toBe(false);
  });
});

describe('a posting alone', () => {
  const box = field('Email address without domain', { kind: 'editable' });

  it('is one with nothing on it, or a field or two of the board’s own', () => {
    expect(isBarePosting({ fields: [], address: POSTING })).toBe(true);
    expect(isBarePosting({ fields: [box], address: POSTING })).toBe(true);
    expect(isBarePosting({ fields: [box, field('Language')], address: POSTING })).toBe(true);
  });

  it.each([
    ['three questions', [field('Name'), field('Phone'), field('Town')]],
    ['one that must be answered', [field('Name', { required: true })]],
    ['a resume to give', [field('Resume', { kind: 'file' })]],
  ])('isn’t one with its form in place, with %s', (_what, fields) => {
    expect(isBarePosting({ fields, address: POSTING })).toBe(false);
  });

  it.each([
    ['the form’s own page', FORM],
    [
      'a Greenhouse job, whose page is its form',
      'https://job-boards.greenhouse.io/studio/jobs/4100',
    ],
    ['an employer’s own site', 'https://careers.harbour-ferries.example/jobs/4100'],
    ['a page whose address isn’t known', undefined],
  ])('isn’t %s', (_what, address) => {
    expect(isBarePosting({ fields: [box], address })).toBe(false);
  });
});
