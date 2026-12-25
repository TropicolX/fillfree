import { describe, expect, it } from 'vitest';
import {
  alreadyWords,
  byHandOf,
  type Given,
  givenAt,
  linkOf,
  problemsOf,
  sentAtOn,
} from './add-application';

/* What "Add an application" takes, over made-up applications. */

const NOW = new Date(2026, 11, 16, 10, 30).getTime();
const GIVEN: Given = {
  title: '  Deck Officer ',
  company: ' Island Lines ',
  link: '',
  stage: 'applied',
  day: '2026-12-16',
};

describe('an application added by hand', () => {
  it('takes a link typed without its scheme, and none typed as none', () => {
    expect(linkOf(' careers.islandlines.example/jobs/12 ')).toBe(
      'https://careers.islandlines.example/jobs/12',
    );
    expect(linkOf('http://jobs.example.com/a?b=c')).toBe('http://jobs.example.com/a?b=c');
    expect(linkOf('   ')).toBeUndefined();
  });

  it('takes no link that isn’t a web page’s with a domain', () => {
    for (const typed of ['deckhand', 'ftp://files.example.com/job', 'https://', 'a b.example']) {
      expect(linkOf(typed), typed).toBe(false);
    }
  });

  it('says what’s wrong with each field, and nothing where it can be added', () => {
    expect(problemsOf(GIVEN, NOW)).toEqual({});
    expect(problemsOf({ ...GIVEN, title: '  ', link: 'deckhand', day: '' }, NOW)).toEqual({
      title: 'Enter the job’s title.',
      link: 'That isn’t a web address. Check it, or leave it empty.',
      day: 'Enter the day you applied.',
    });
    expect(problemsOf({ ...GIVEN, day: '2026-12-17' }, NOW)).toEqual({
      day: 'Pick today or a day before.',
    });
    // Saved asks no day, whatever's in its field.
    expect(problemsOf({ ...GIVEN, stage: 'saved', day: '2027-01-01' }, NOW)).toEqual({});
  });

  it('starts at Applied today, or with what something of theirs says, the day then left out and not asked for', () => {
    expect(givenAt(undefined, '2026-12-16')).toEqual({
      title: '',
      company: '',
      link: '',
      stage: 'applied',
      day: '2026-12-16',
    });
    const start = givenAt(
      { lead: 'For the interview.', company: 'Island Lines', stage: 'interviewing' },
      '2026-12-16',
    );
    expect(start).toEqual({
      title: '',
      company: 'Island Lines',
      link: '',
      stage: 'interviewing',
      day: '',
    });
    const given = { ...start, title: 'Deck Officer' };
    expect(problemsOf(given, NOW, { dayOptional: true })).toEqual({});
    expect(problemsOf({ ...given, day: '2026-12-17' }, NOW, { dayOptional: true })).toEqual({
      day: 'Pick today or a day before.',
    });
    expect(byHandOf(given, NOW)).toEqual({
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'interviewing',
    });
  });

  it('keeps today’s sending as now, and another day’s at its midday', () => {
    expect(sentAtOn('2026-12-16', NOW)).toBe(NOW);
    expect(sentAtOn('2026-12-02', NOW)).toBe(new Date(2026, 11, 2, 12).getTime());
  });

  it('adds what was given, trimmed, leaving out what wasn’t', () => {
    expect(byHandOf(GIVEN, NOW)).toEqual({
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'applied',
      sentAt: NOW,
    });
    expect(
      byHandOf(
        { ...GIVEN, company: ' ', link: 'jobs.example.com/9', stage: 'saved', day: '2026-12-01' },
        NOW,
      ),
    ).toEqual({ title: 'Deck Officer', address: 'https://jobs.example.com/9', stage: 'saved' });
  });

  it('says where a job already kept stands', () => {
    expect(alreadyWords('screening')).toBe(
      'That job’s already in your applications, at Screening.',
    );
  });
});
