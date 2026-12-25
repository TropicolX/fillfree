import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink } from '../../lib/logger';
import { timeWords } from '../applications/interview-words';
import { added, NOW, PILOT, PLANNER, showByHand } from './by-hand.fixture';

/* "Edit" and "Delete" on an interview they added, over a made-up board. */

const logged: string[] = [];
const restoreLog = setLogSink((_level, message) => {
  logged.push(message);
});
afterAll(restoreLog);
afterEach(() => {
  logged.length = 0;
});

const DAY = 86_400_000;
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
/** On the 15th, 10 to 11, and a second round on the 17th, for the same application. */
const FIRST = added('first', PLANNER, { place: '12 Quay Street' });
const SECOND = added('second', PLANNER, { start: at(17, 10), end: at(17, 11) });
/** One a calendar has, on the 16th. */
const FOUND = added('found', PILOT, {
  calendarId: 'calendar-1',
  title: 'Pilotage assessment',
  start: at(16, 9),
  end: at(16, 11),
});

const part = (name: string) => page.getByRole('region', { name });
const card = (uid: string) => {
  const element = document.querySelector<HTMLElement>(`[data-interview="${uid}"]`);
  if (element === null) throw new Error(`No ${uid}.`);
  return page.elementLocator(element);
};
const editOf = (uid: string) => card(uid).getByRole('button', { name: /^Edit the interview: / });
const deleteOf = (uid: string) =>
  card(uid).getByRole('button', { name: /^Delete the interview: / });
const dialog = () => page.getByRole('dialog', { name: 'Edit the interview' });
const field = (name: string) => dialog().getByLabelText(name, { exact: true });
const pick = (name: RegExp) => dialog().getByRole('button', { name });
const save = () => dialog().getByRole('button', { name: 'Save' });
const toasts = () => page.getByRole('region', { name: 'notifications' });
const uids = () =>
  [...document.querySelectorAll('[data-interview]')].map((each) =>
    each.getAttribute('data-interview'),
  );

describe('an interview they added', () => {
  it('has “Edit” and “Delete” where one from a calendar has “Change application”, each said with its application and when it is', () => {
    showByHand([PLANNER, PILOT], { listed: [FIRST, FOUND, SECOND] });
    const names = (uid: string) =>
      card(uid)
        .getByRole('button', { name: /^(?:Edit|Delete|Change)/ })
        .elements()
        .map((each) => `${each.textContent} / ${each.getAttribute('aria-label') ?? ''}`);
    const first = `Fleet Planner\u00a0· Northwind Freight, ${timeWords(at(15, 10), at(15, 11), NOW)}`;
    expect(names('first')).toEqual([
      `Edit / Edit the interview: ${first}`,
      `Delete / Delete the interview: ${first}`,
    ]);
    expect(names('second')[0]).toMatch(/Northwind Freight, Thu,\sDec\s17/);
    expect(names('found')).toEqual([
      'Change application / Change application: Pilotage assessment',
    ]);
  });
});

describe('“Edit”', () => {
  it('opens what they gave, to change; saved, the card says it, focus on its “Edit” wherever it is now', async () => {
    const { given, done } = showByHand([PLANNER, PILOT], { listed: [FIRST, SECOND] });
    await editOf('first').click();

    await expect
      .element(pick(/Which application\?/))
      .toMatchTextContent(/Fleet Planner\s· Northwind Freight/);
    await expect.element(field('Day')).toHaveValue('2026-12-15');
    await expect.element(field('Time')).toHaveValue('10:00');
    await expect.element(pick(/How long/)).toMatchTextContent(/1 hour/);
    await expect.element(field('Where (optional)')).toHaveValue('12 Quay Street');
    // It's on the board, so a job that isn't can't be given here.
    await pick(/Which application\?/).click();
    expect(page.getByRole('option').elements()).toHaveLength(2);
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();
    // Moved to yesterday, it goes to "Past".
    await field('Day').fill('2026-12-11');
    await field('Where (optional)').fill('https://meet.example/quay');
    await save().click();

    await expect.poll(() => dialog().elements()).toHaveLength(0);
    expect(given).toEqual([
      {
        recordId: 'a2',
        start: at(11, 10),
        end: at(11, 11),
        place: 'https://meet.example/quay',
      },
    ]);
    await expect.element(part('Past').getByRole('link', { name: 'Harbour Pilot' })).toBeVisible();
    await expect.element(editOf('first')).toHaveFocus();
    expect(done).toEqual(['edit first']);
    expect(toasts().elements()).toHaveLength(0);
  });

  it('keeps a length and a day of its own that aren’t offered, and has nothing to choose with one application', async () => {
    // Fifty minutes, 30 days ago but for an hour, a day before those the picker offers.
    const start = NOW - 30 * DAY + 60 * 60_000;
    const old = added('old', PLANNER, { start, end: start + 50 * 60_000 });
    const { given } = showByHand([PLANNER], { listed: [old] });
    await editOf('old').click();
    expect(pick(/Which application\?/).elements()).toHaveLength(0);
    await expect.element(field('Day')).toHaveFocus();
    await expect.element(field('Day')).toHaveValue('2026-11-12');
    // Its day is one the picker takes, though it's before the first it offers.
    await expect.element(field('Day')).toHaveAttribute('min', '2026-11-12');
    await expect.element(pick(/How long/)).toMatchTextContent(/50 minutes/);
    await field('Where (optional)').fill('12 Quay Street');
    await save().click();
    await expect
      .poll(() => given)
      .toEqual([{ recordId: 'a1', start, end: start + 50 * 60_000, place: '12 Quay Street' }]);
  });

  it('waits for its new time to be read before focus goes to its “Edit”, as its card moves with that', async () => {
    const beside = added('beside', PILOT, {
      start: at(15, 10) + 15 * 60_000,
      end: at(15, 11) + 15 * 60_000,
    });
    const { readLater } = showByHand([PLANNER, PILOT], { listed: [FIRST, beside] });
    await editOf('first').click();
    // Half an hour on, and half as long: only when it starts is new.
    await field('Time').fill('10:30');
    await pick(/How long/).click();
    await page.getByRole('option', { name: '30 minutes' }).click();
    const read = readLater();
    await save().click();
    await expect.poll(() => dialog().elements()).toHaveLength(0);
    expect(uids()).toEqual(['first', 'beside']);

    read();
    await expect.poll(uids).toEqual(['beside', 'first']);
    await expect.element(editOf('first')).toHaveFocus();
  });

  it('offers the application it’s on first where that’s not among those offered', async () => {
    const saved = { id: 'a3', title: 'Dock Scheduler' };
    showByHand([PLANNER], { listed: [added('saved', saved)] });
    await editOf('saved').click();
    await pick(/Which application\?/).click();
    expect(
      page
        .getByRole('option')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Dock Scheduler', 'Fleet Planner\u00a0· Northwind Freight']);
  });

  it('says so in the dialog where it can’t be saved, what’s changed staying, and saves it again', async () => {
    const { done } = showByHand([PLANNER], { listed: [FIRST], fail: { edit: 1 } });
    await editOf('first').click();
    await field('Time').fill('15:30');
    await save().click();
    await expect
      .element(dialog().getByText('fillfree couldn’t save that interview. Try again.'))
      .toBeVisible();
    await expectReportIt('E196', 'interviews');
    expect(logged).toEqual(['Interviews: an interview given by hand wasn’t kept']);
    await expect.element(field('Time')).toHaveValue('15:30');
    await save().click();
    await expect.element(card('first')).toMatchTextContent(/3:30 PM to 4:30 PM/);
    expect(done).toEqual(['edit first']);
  });

  it('closes where it was deleted meanwhile, as in another tab, focus on the head’s heading with none left', async () => {
    const { gone } = showByHand([PLANNER], { listed: [FIRST] });
    await editOf('first').click();
    gone('first');
    await save().click();
    await expect.poll(() => dialog().elements()).toHaveLength(0);
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(logged).toEqual([]);
  });

  it('changes nothing where it’s closed, and opens as it is again', async () => {
    const { done } = showByHand([PLANNER], { listed: [FIRST] });
    await editOf('first').click();
    await field('Where (optional)').fill('Elsewhere');
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => dialog().elements()).toHaveLength(0);
    await expect.element(editOf('first')).toHaveFocus();
    await editOf('first').click();
    await expect.element(field('Where (optional)')).toHaveValue('12 Quay Street');
    expect(done).toEqual([]);
  });
});

describe('“Delete”', () => {
  it('takes it off, focus on the next one’s “Delete”, and “Undo” puts it back with focus on its own', async () => {
    const { done } = showByHand([PLANNER, PILOT], { listed: [FIRST, SECOND] });
    await deleteOf('first').click();
    await expect.element(toasts().getByText('Interview deleted.')).toBeVisible();
    expect(uids()).toEqual(['second']);
    await expect.element(deleteOf('second')).toHaveFocus();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.poll(uids).toEqual(['first', 'second']);
    await expect.element(deleteOf('first')).toHaveFocus();
    await expect.element(card('first')).toMatchTextContent(/12 Quay Street/);
    expect(done).toEqual(['delete first', 'putBack first']);
  });

  it('moves focus to a calendar’s one beside it by its application’s link, and to the head’s heading from the last', async () => {
    showByHand([PLANNER, PILOT], { listed: [FIRST, FOUND] });
    await deleteOf('first').click();
    await expect.element(card('found').getByRole('link', { name: 'Harbour Pilot' })).toHaveFocus();
  });

  it('moves focus to the next one under “Past” from one there', async () => {
    const past = (uid: string, day: number) =>
      added(uid, PLANNER, { start: at(day, 10), end: at(day, 11) });
    showByHand([PLANNER], { listed: [FIRST, past('later', 11), past('earlier', 10)] });
    await deleteOf('later').click();
    await expect.element(deleteOf('earlier')).toHaveFocus();
  });

  it('leaves the head’s heading with focus where it was the last', async () => {
    showByHand([PLANNER], { listed: [FIRST] });
    await deleteOf('first').click();
    await expect.element(page.getByText('no interviews yet.')).toBeVisible();
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('says so under its part where it can’t be deleted, the card staying, and logs why', async () => {
    const past = added('past', PLANNER, { start: at(10, 10), end: at(10, 11) });
    showByHand([PLANNER], { listed: [FIRST, past], fail: { delete: 1 } });
    await deleteOf('past').click();
    await expect
      .element(part('Past').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t delete that interview. Try again.');
    await expectReportIt('E197', 'interviews');
    expect(logged).toEqual(['Interviews: an interview added by hand couldn’t be deleted']);
    expect(uids()).toEqual(['first', 'past']);
    expect(toasts().elements()).toHaveLength(0);
    // Deleted at the next press, the words go.
    await deleteOf('past').click();
    await expect.element(toasts().getByText('Interview deleted.')).toBeVisible();
    expect(
      page.getByText('fillfree couldn’t delete that interview. Try again.').elements(),
    ).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t put it back, and “Undo” tries again', async () => {
    showByHand([PLANNER], { listed: [FIRST, SECOND], fail: { putBack: 1 } });
    await deleteOf('first').click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(toasts().getByText(/E198/)).toBeVisible();
    expect(logged).toEqual(['Interviews: a deleted interview couldn’t be put back']);
    expect(uids()).toEqual(['second']);
    await toasts().getByRole('button', { name: 'Undo' }).last().click();
    await expect.poll(uids).toEqual(['first', 'second']);
  });

  it('says nothing where it was gone already, as from another tab', async () => {
    const { gone } = showByHand([PLANNER], { listed: [FIRST, SECOND] });
    gone('first', { quiet: true });
    await deleteOf('first').click();
    await expect.poll(uids).toEqual(['second']);
    expect(toasts().elements()).toHaveLength(0);
    expect(logged).toEqual([]);
  });
});
