import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../../src/boards/description';
import { siteSaidIn } from './site-said';

/* The website an employer's own postings name, from made-up ones. */

const COMPANY = 'Northwind Freight';
const SITE = 'https://northwind.example/';

const posting = (...lines: string[]): PostingPart[] => [{ headings: [], lines }];
const linking = (...links: string[]): PostingPart[] => [{ headings: [], lines: ['Us'], links }];
const said = (...postings: PostingPart[][]) => siteSaidIn(postings, COMPANY);

describe('the website an employer’s postings name', () => {
  it.each([
    'We are Northwind (northwind.example).',
    'Read more at https://northwind.example/about.',
    'Write to jobs@northwind.example',
    'Write to jobs@mail.northwind.example',
    'NORTHWIND.EXAMPLE',
    'We’re at north-wind.example',
    'northwindfreight.example or northwind.example, northwind.example',
  ])('is told by its words: %s', (line) => {
    expect(said(posting('Hello', line))).toMatch(/^https:\/\/north-?wind(freight)?\.example\/$/);
  });

  it('is told by its links, in any of its parts', () => {
    expect(said(linking('https://northwind.example/about?from=job'))).toBe(SITE);
    expect(said([...posting('Hello'), ...linking('https://northwind.example/')])).toBe(SITE);
  });

  it('is where it answers, with its “www.” if any says so, and never where its jobs are', () => {
    const www = 'https://www.northwind.example/';
    expect(said(linking(`${www}team`))).toBe(www);
    const mail = posting('Write to jobs@northwind.example');
    expect(said(mail, linking(www), mail)).toBe(www);
    expect(said([...mail, ...linking(www)])).toBe(www);
    expect(said([...linking(www), ...mail])).toBe(www);
    expect(said(linking('https://jobs.northwind.example/7'))).toBe(SITE);
    expect(said(linking('http://northwind.example/'))).toBe(SITE);
  });

  it('is the one the most postings name, however often one does, or the first', () => {
    const [one, other] = ['northwind.example', 'northwindfreight.example'];
    const often = posting(one, one, one);
    expect(said(often, posting(other), posting(other))).toBe(`https://${other}/`);
    expect(said(posting(other), posting(one))).toBe(`https://${other}/`);
    expect(said(posting('Hello'), posting(other), posting(one), posting(one))).toBe(SITE);
  });

  it.each([
    ['of another company', 'https://tidewater.example/'],
    ['of a job board’s', 'https://job-boards.greenhouse.io/northwind'],
    ['with a page for every company', 'https://www.linkedin.com/company/northwind'],
  ])('is none %s', (_, address) => {
    expect(said(linking(address), posting(address))).toBeUndefined();
  });

  it('is one website with its “www.” and without it', () => {
    const [bare, www] = [posting('northwind.example'), posting('www.northwind.example')];
    const other = posting('northwindfreight.example');
    expect(said(other, other, bare, www, bare)).toBe('https://www.northwind.example/');
  });

  it.each([
    'Life at Northwind.We ship freight',
    'We are Northwind.In this role you sail',
    'Write to northwind.jobs@harbour.example',
    'Write to northwind.jobs-now@harbour.example',
    'See social.example/northwind.freight',
    'Follow us at @northwind.freight',
    'See social.example/@northwind.freight',
    'You know Northwind.js and northwind.js',
    'You know NORTHWIND.JS',
    'northwind.freight.7',
  ])('is no word that only looks like one: %s', (line) => {
    expect(said(posting(line))).toBeUndefined();
    expect(said(posting(line), posting(line), linking(SITE))).toBe(SITE);
  });

  it('is none where none is named', () => {
    expect(said()).toBeUndefined();
    expect(said([])).toBeUndefined();
    expect(
      said(posting('Northwind Freight', 'northwind.', 'v1.2', 'At Northwind.I sail')),
    ).toBeUndefined();
  });

  it('looks through a line of any length once', () => {
    const start = performance.now();
    expect(said(posting('a'.repeat(200_000), 'a-'.repeat(100_000)))).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
