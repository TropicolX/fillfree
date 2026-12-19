import { describe, expect, it } from 'vitest';
import type { DueStep } from './due-steps';
import { dueOn, nextReminderAt, remindedBy, reminderOf } from './reminders';

/* The day's reminder of the next steps due, as its notification says it, and when it goes. */

const PILOT = { id: 'r1', title: 'Harbour Pilot', company: 'Practice Studio' };

const due = (
  id: string,
  words: string,
  day: string,
  application: DueStep['application'] = PILOT,
): DueStep => ({
  step: { id, words, at: 1, due: day },
  application,
});

const at = (date: number, hours: number, minutes = 0, month = 11, year = 2026) =>
  new Date(year, month, date, hours, minutes).getTime();

describe('the day’s reminder of next steps due', () => {
  it('says one step and its application, and opens that application', () => {
    expect(reminderOf([due('s1', 'Call the recruiter back', '2026-12-16')])).toEqual({
      title: 'Due today: Call the recruiter back',
      message: 'Harbour Pilot · Practice Studio',
      opens: { application: 'r1' },
    });
    // With no company known, by its title alone.
    const officer = { id: 'r2', title: 'Deck Officer' };
    expect(reminderOf([due('s2', 'Write to the captain', '2026-12-16', officer)])).toEqual({
      title: 'Due today: Write to the captain',
      message: 'Deck Officer',
      opens: { application: 'r2' },
    });
  });

  it('says how many and the first two, and opens the list of them all', () => {
    const two = [
      due('s1', 'Call the recruiter back', '2026-12-16'),
      due('s2', 'Post the signed form', '2026-12-16'),
    ];
    expect(reminderOf(two)).toEqual({
      title: '2 next steps due today',
      message: 'Call the recruiter back and Post the signed form',
      opens: 'next-steps',
    });
    expect(reminderOf([...two, due('s3', 'Book the medical', '2026-12-16')])).toEqual({
      title: '3 next steps due today',
      message: 'Call the recruiter back, Post the signed form and 1 more',
      opens: 'next-steps',
    });
  });

  it('says long words on one line of 60 characters at most, cut at a word’s end', () => {
    const words =
      'Prepare a fifteen-minute\ntalk on how I would plan the winter timetable across the routes';
    const told = reminderOf([due('s1', words, '2026-12-16')]);

    expect(told?.title).toBe('Due today: Prepare a fifteen-minute talk on how I would plan the…');
    expect(told?.title.slice('Due today: '.length).length).toBeLessThanOrEqual(60);
  });

  it('is none with none due', () => {
    expect(reminderOf([])).toBeUndefined();
  });

  it('takes the steps due on the day, in their order', () => {
    const steps = [
      due('s1', 'Write to the captain', '2026-12-15'),
      due('s2', 'Call the recruiter back', '2026-12-16'),
      due('s3', 'Post the signed form', '2026-12-16'),
      due('s4', 'Book the medical', '2026-12-17'),
    ];

    expect(dueOn(steps, at(16, 0, 1)).map(({ step }) => step.id)).toEqual(['s2', 's3']);
    expect(dueOn(steps, at(16, 23, 59)).map(({ step }) => step.id)).toEqual(['s2', 's3']);
  });

  it('is due from 9:00, the next at 9:00 today before then, else at 9:00 the next day', () => {
    expect(remindedBy(at(16, 8, 59))).toBe(false);
    expect(remindedBy(at(16, 9))).toBe(true);
    expect(remindedBy(at(16, 23, 59))).toBe(true);

    expect(nextReminderAt(at(16, 0, 1))).toBe(at(16, 9));
    expect(nextReminderAt(at(16, 8, 59))).toBe(at(16, 9));
    expect(nextReminderAt(at(16, 9))).toBe(at(17, 9));
    // Over a month's end and a year's.
    expect(nextReminderAt(at(31, 22))).toBe(at(1, 9, 0, 0, 2027));
  });
});
