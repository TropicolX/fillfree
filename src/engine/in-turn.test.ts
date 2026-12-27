import { describe, expect, it, vi } from 'vitest';
import { formInTurn, IN_TURN } from './in-turn-form';
import { runOn, type RunWay } from './run';

/* A run going through a person's jobs and schools on a form that takes them one at a time. */

/** What a run does with none of the clock. */
const now = () => Promise.resolve();

/** Such a form, and a run on it. */
function form(like?: Parameters<typeof formInTurn>[0]) {
  const made = formInTurn(like);
  const run = (way: RunWay = {}) => runOn(made.page, IN_TURN, { wait: now, ...way });
  return { ...made, run };
}

describe('a run on a form that takes jobs and schools one at a time', () => {
  it('puts each in, in the profile’s order, once the rest of the form is filled', async () => {
    const { run, isIn, pressed, email } = form();
    const heard: string[] = [];

    const result = await run({
      onFilled: ({ field }) => heard.push(field.label),
      onAdded: ({ kind, index }) => heard.push(`${kind} ${String(index)}`),
    });

    expect(isIn('Experience')).toEqual([
      'Cook / Kelpline',
      'Deckhand / Ystad Ferries',
      'Harbour Pilot / Practice Studio',
    ]);
    expect(isIn('Education')).toEqual(['Example Maritime Academy / ']);
    expect(email.value).toBe('linnea.h@example.com');
    // A job is told whole, and its fields, which are gone, aren't.
    expect(heard).toEqual(['Email', 'job 0', 'job 1', 'job 2', 'school 0']);
    expect(result.filled.map(({ step }) => step.field.label)).toEqual(['Email']);
    expect(result.stopped).toBe(false);
    expect(result.after.map(({ field }) => field.label)).toEqual(['Email']);
    expect(pressed).toEqual([
      ...['Experience', 'Experience', 'Experience', 'Education'].flatMap((kind) => [
        `Add ${kind}`,
        `Update ${kind}`,
      ]),
    ]);
  });

  it('says of each where it is, its line, and what to look at: a date bent to fit, a list’s “Other”, and a part refused', async () => {
    const { run } = form({ refuses: ['Company'], others: ['School'] });

    const { added = [] } = await run();

    expect(added).toHaveLength(4);
    expect(added[1]).toEqual({
      kind: 'job',
      index: 1,
      words: 'Deckhand, Ystad Ferries',
      section: 'Experience',
      line: [
        { label: 'Title', value: 'Deckhand' },
        { label: 'Company', value: '' },
        { label: 'Industry', value: '' },
        { label: 'Start date', value: '01/2017' },
      ],
      check: ['Start date', 'Company'],
      held: [],
    });
    expect(added.slice(2).map(({ check }) => check)).toEqual([['Company'], ['School']]);
  });

  it('says a part the profile has that a field can’t take, which goes in empty', async () => {
    const { run, isIn } = form({ short: ['Company'] });

    const { added = [] } = await run();

    expect(isIn('Experience')).toContain('Deckhand / ');
    expect(added.map(({ check }) => check)).toEqual([
      ['Company'],
      ['Start date', 'Company'],
      ['Company'],
      [],
    ]);
  });

  it('adds only those that aren’t in yet, and none a second time', async () => {
    const { run, isIn, pressed } = form();
    await run();
    pressed.length = 0;

    const result = await run();

    expect(pressed).toEqual([]);
    expect(isIn('Experience')).toHaveLength(3);
    expect(result).not.toHaveProperty('added');
  });

  it('finishes the one the person has open, and then the rest', async () => {
    const { run, open, isIn, pressed } = form();
    open('Experience', { Title: 'Deckhand', Industry: 'Ferries' });

    const { added = [] } = await run();

    expect(isIn('Experience')).toEqual([
      'Cook / Kelpline',
      'Harbour Pilot / Practice Studio',
      'Deckhand / Ystad Ferries',
    ]);
    // With no press of “Add” for that one.
    expect(pressed.slice(0, 2)).toEqual(['Update Experience', 'Add Experience']);
    // What was in it before the run is told, as it may be theirs.
    expect(added.map(({ held }) => held.map(([, value]) => value))).toEqual([
      ['Deckhand', 'Ferries'],
      [],
      [],
      [],
    ]);
  });

  describe('where the site writes into the open one from the resume', () => {
    /** A run on such a form, with a job open for the site to write these words into. */
    async function written(words: Record<string, string>, like: Parameters<typeof form>[0] = {}) {
      const made = form(like);
      const { page, open, opened, email } = made;
      open('Experience');
      const read = page.read;
      let attached = false;
      page.read = async () => [
        { ...email, id: 'cv', kind: 'file', label: 'Resume', value: attached ? ['cv.pdf'] : [] },
        ...(await read()),
      ];
      page.attach = () => {
        attached = true;
        for (const part of opened.Experience ?? []) part.value = words[part.label] ?? '';
        return Promise.resolve({ done: true, value: 'cv.pdf' });
      };
      const resume = { name: 'cv.pdf', type: 'application/pdf', data: 'AAAA' };
      const { added = [] } = await runOn(page, { ...IN_TURN, resume }, { wait: now });
      return { ...made, added };
    }

    it('puts it away once each part it needs holds something, in the profile’s words or the site’s', async () => {
      const { isIn, added } = await written(
        // “Industry” is a part the form needs and the profile doesn't have.
        { Title: 'Harbour Pilot', Company: 'Practice Studio', Industry: 'Shipping' },
        { needs: ['Title', 'Industry', 'School'] },
      );
      expect(isIn('Experience')).toEqual(['Harbour Pilot / Practice Studio']);
      expect(added[0]).toMatchObject({ kind: 'job', index: 0 });
    });

    it('fills it as the job the site’s words name, and then the others', async () => {
      const { isIn, added } = await written({ Title: 'Deckhand', Company: 'Ystad Ferries' });
      expect(isIn('Experience').toSorted()).toEqual([
        'Cook / Kelpline',
        'Deckhand / Ystad Ferries',
        'Harbour Pilot / Practice Studio',
      ]);
      expect(added[0]?.words).toBe('Deckhand, Ystad Ferries');
    });

    it('puts the profile’s job in over words that name none of them', async () => {
      const misread = {
        Title: 'Lighthouse Keeper',
        Company: 'Kelpwick Lights',
        Industry: 'Lighthouses',
      };
      const { isIn, added } = await written(misread);
      // The profile has no industry, so what the site wrote of another job is still there.
      expect(added[0]?.check).toEqual(['Industry']);
      // Nor is any of it the person's.
      expect(added[0]?.held).toEqual([]);
      expect(isIn('Experience').toSorted()).toEqual([
        'Cook / Kelpline',
        'Deckhand / Ystad Ferries',
        'Harbour Pilot / Practice Studio',
      ]);
      expect(added.filter(({ kind }) => kind === 'job')).toHaveLength(3);
    });

    it('says to look at a part left in the site’s words, as the profile’s don’t fit', async () => {
      const { added } = await written(
        { Title: 'Harbour Pilot', Company: 'Practice Studio Ltd' },
        { short: ['Company'] },
      );
      expect(added[0]?.check).toEqual(['Company']);
    });
  });

  it('leaves open one the profile doesn’t have, and still goes through the other kind', async () => {
    const { run, open, isIn, opened } = form();
    open('Experience', { Title: 'Lighthouse Keeper' });

    const { added = [] } = await run();

    expect(isIn('Experience')).toEqual([]);
    expect(opened.Experience?.map(({ value }) => value)).toEqual(['Lighthouse Keeper', '', '', '']);
    expect(added.map(({ kind }) => kind)).toEqual(['school']);
  });

  it('leaves open one the form needs more for, its fields told as any others are', async () => {
    const { run, isIn, pressed, tried } = form({
      needs: ['Title', 'Industry', 'School'],
      refuses: ['Company'],
    });
    const filled: string[] = [];

    const result = await run({ onFilled: ({ field }) => filled.push(field.label) });

    // Never even tried: what it needs is known.
    expect(pressed).toEqual(['Add Experience', 'Add Education', 'Update Education']);
    expect(isIn('Experience')).toEqual([]);
    expect(filled).toEqual(['Email', 'Title', 'Start date']);
    expect(result.filled.map(({ step }) => step.field.label)).toEqual(filled);
    expect(result.missed.map(({ step }) => step.field.label)).toEqual(['Company']);
    expect(tried.filter((label) => label === 'Company')).toHaveLength(1);
    expect(result.added?.map(({ kind }) => kind)).toEqual(['school']);
    const left = result.after.filter(({ by }) => by === 'person');
    expect(left.map(({ field }) => field.label)).toEqual(['Industry']);
  });

  it('leaves open one the form won’t put away, and tries it once', async () => {
    const { page, run, pressed } = form();
    const putAway = vi.fn(() => Promise.resolve({ done: false, why: 'refused' } as const));
    page.putAway = putAway;

    const result = await run();

    expect(putAway).toHaveBeenCalledTimes(2);
    expect(pressed).toEqual(['Add Experience', 'Add Education']);
    expect(result).not.toHaveProperty('added');
    expect(result.filled.map(({ step }) => step.field.label)).toContain('Title');
  });

  it('stops where the person does: the open one stays open, and no other is begun', async () => {
    const { run, isIn, opened } = form();

    // Two parts into the second job. The form is read as it was left, with no wait for more.
    const stopped = () => opened.Experience?.[1]?.value === 'Ystad Ferries';
    const wait = vi.fn(now);
    const result = await run({ stopped, wait });
    expect(wait).not.toHaveBeenCalled();

    expect(result.stopped).toBe(true);
    expect(isIn('Experience')).toEqual(['Harbour Pilot / Practice Studio']);
    expect(opened.Experience?.map(({ value }) => value).slice(0, 2)).toEqual([
      'Deckhand',
      'Ystad Ferries',
    ]);
    expect(opened.Education).toBeUndefined();
    expect(result.added).toHaveLength(1);
    expect(result.filled.map(({ step }) => step.field.label)).toContain('Title');
  });

  it('stops between two, with none left open, and in the last one', async () => {
    const between = form();
    await between.run({ stopped: () => between.isIn('Experience').length === 1 });
    expect(between.pressed).toEqual(['Add Experience', 'Update Experience']);

    const last = form();
    const stopped = () => last.opened.Education?.[0]?.value === 'Example Maritime Academy';
    expect((await last.run({ stopped })).stopped).toBe(true);
    expect(last.isIn('Education')).toEqual([]);
  });

  it('leaves one open where they stop it as its last part goes in', async () => {
    const { run, opened, pressed } = form();
    const stopped = () => (opened.Experience?.at(-1)?.value ?? '') !== '';

    const result = await run({ stopped });

    expect(pressed).toEqual(['Add Experience']);
    expect(result.stopped).toBe(true);
    expect(result.filled.map(({ step }) => step.field.label)).toContain('Start date');
  });

  it('puts them in at the run’s own pace, a job at a time', async () => {
    const wait = vi.fn(now);
    const { run } = form();

    await run({ wait, pace: 70 });

    // The email, three jobs and a school: a job's own parts go in with no wait between them.
    expect(wait.mock.calls.filter(([ms]: number[]) => ms === 70)).toHaveLength(5);
  });

  it('puts none in twice where a line doesn’t say which job it is', async () => {
    const { page, run, pressed } = form();
    const { putAway } = page;
    page.putAway = async (id) => {
      const away = await putAway?.(id);
      if (away?.done !== true) return { done: false, why: 'gone' };
      // Its line shows another of their jobs than the one that went in.
      const [title, company] = away.line;
      if (title !== undefined) title.value = 'Cook';
      if (company !== undefined) company.value = 'Kelpline';
      return away;
    };

    const { added = [] } = await run();

    expect(added.map(({ kind, index }) => `${kind} ${String(index)}`)).toEqual([
      'job 0',
      'school 0',
    ]);
    // The second time round it was opened again, and left as it was opened.
    expect(pressed.filter((each) => each === 'Update Experience')).toHaveLength(1);
  });

  it('opens one and leaves it open where the page has no way to put one away', async () => {
    const { page, run, opened, pressed } = form();
    delete page.putAway;

    await run();

    expect(pressed.slice(0, 2)).toEqual(['Add Experience', 'Add Experience']);
    expect(opened.Experience?.[0]?.value).toBe('Harbour Pilot');
    expect(opened.Education?.[0]?.value).toBe('Example Maritime Academy');
  });
});
