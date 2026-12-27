import { describe, expect, it } from 'vitest';
import type { AddedEntry } from '../../engine/in-turn';
import { formInTurn, IN_TURN } from '../../engine/in-turn-form';
import { runOn } from '../../engine/run';
import { narrate } from '../onboarding/narrate';
import type { Beside } from './beside';
import { application, panel, PERSON, settled } from './application-world';
import { statusOf } from './run-words';

/*
 * The side panel beside a form that takes jobs and schools one at a time: what it says as a run
 * puts each in whole, and an undo that takes them out again.
 */

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';

/** The panel beside such a form, with three jobs and a school on the person's profile. */
async function beside(like?: Parameters<typeof formInTurn>[0], email = '') {
  const form = formInTurn(like);
  form.email.value = email;
  const { app, world } = panel(form.fields(), { ...PERSON, ...IN_TURN });
  if (world.beside.is !== 'application') throw new Error('not an application');
  world.page = form.page;
  // Each look reads the form as it is by then.
  world.beside = Object.defineProperties(
    { ...world.beside, address: ADDRESS },
    {
      fields: { get: form.fields, enumerable: true },
      adds: { get: form.adds, enumerable: true },
    },
  );
  app.start();
  await settled();
  const seen = () => application(app.seen());
  /** Has the panel look at the page again, and gives what lets that look land. */
  const lookLands = () => {
    const held = Promise.withResolvers<Beside>();
    world.pending.push(held.promise);
    void app.again();
    return () => {
      held.resolve(world.beside);
    };
  };
  const log = () =>
    narrate(seen().filled, () => '09:00').map(({ text, detail }) =>
      [text, detail].join(' ').trim(),
    );
  return { ...form, app, world, seen, lookLands, log, says: () => statusOf(seen().run) };
}

const ALL_IN = {
  Experience: ['Harbour Pilot / Practice Studio', 'Deckhand / Ystad Ferries', 'Cook / Kelpline'],
  Education: ['Example Maritime Academy / '],
};

describe('a fill on a form that takes jobs and schools one at a time', () => {
  it('says how many it adds before, and how many it added after, apart from the fields', async () => {
    const { app, isIn, says, seen } = await beside();
    expect(says()).toBe('Ready to fill 1 of 1 field, and add 3 jobs and a school.');

    await app.fill();

    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
    expect(isIn('Education')).toEqual(ALL_IN.Education);
    expect(says()).toBe(
      'Filled all 1 field, and added 3 jobs and a school. Check it before you go on.',
    );
    expect(seen()).toMatchObject({ undoable: true, proposed: [] });
  });

  it('counts none of them as a field, on a form with nothing else left to fill', async () => {
    const { app, isIn, says, seen } = await beside({}, 'linnea@example.com');
    expect(says()).toBe('Ready to add 3 jobs and a school.');

    await app.fill();
    expect(says()).toBe('Added 3 jobs and a school. Check it before you go on.');
    expect(seen().undoable).toBe(true);

    await app.undo();
    expect(isIn('Experience')).toEqual([]);
    expect(seen()).toMatchObject({ emptied: 0, tookOut: { jobs: 3, schools: 1 } });
  });

  it('promises none while one that isn’t on their profile is open, and adds the rest after', async () => {
    const { app, open, page, isIn, opened, says } = await beside();
    open('Experience', { Title: 'Lighthouse Keeper' });
    await app.again();
    expect(says()).toBe('Ready to fill 1 of 5 fields, and add a school.');
    await app.fill();
    expect(isIn('Experience')).toEqual([]);

    // The person puts it away themself.
    await page.putAway?.(opened.Experience?.[0]?.id ?? '');
    await app.again();

    expect(says()).toBe('Ready to add 2 jobs.');
  });

  it('tells each whole in the log, with what to look at in the form’s words', async () => {
    const { app, log } = await beside({ refuses: ['Company'] });

    await app.fill();

    expect(log()).toEqual([
      'Filled your email',
      'Added Cook, Kelpline Check “Company”.',
      'Added Deckhand, Ystad Ferries Check “Start date” and “Company”.',
      'Added Harbour Pilot, Practice Studio Check “Company”.',
      'Added Example Maritime Academy',
    ]);
  });

  it('counts one that’s left open by its fields, and asks what the form needs for it', async () => {
    const { app, says, seen } = await beside({ needs: ['Title', 'Industry', 'School'] });

    await app.fill();

    expect(says()).toBe('Filled 4 of 5 fields, and added a school. 1 left for you.');
    const left = seen().steps.filter(({ by }) => by === 'person');
    expect(left.map(({ field: { group, label } }) => `${group}, ${label}`)).toEqual([
      'Experience 1, Industry',
    ]);
  });

  it('promises the rest where they opened one themself and left it for the fill', async () => {
    const { app, open, isIn, says } = await beside();
    open('Experience');
    await app.again();
    expect(says()).toBe('Ready to fill 4 of 5 fields, and add 2 jobs and a school.');

    await app.fill();
    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
  });

  it('promises no more jobs while one of theirs is open that needs an answer from them', async () => {
    const { app, opened, says, seen } = await beside({ needs: ['Title', 'Industry', 'School'] });
    await app.fill();
    await app.again();
    expect(says()).toBe('Nothing here fillfree can fill. 1 left for you.');
    expect(seen().proposed).toEqual([]);

    // They answer it, and the next fill can put it away and go on.
    const industry = opened.Experience?.[2];
    if (industry !== undefined) industry.value = 'Shipping';
    await app.again();
    expect(says()).toBe('Ready to add 2 jobs.');
  });

  it('counts a job once that they took out on the page and the next fill put back', async () => {
    const { app, lines, isIn, says, seen, log } = await beside();
    await app.fill();
    lines.Experience = lines.Experience.filter(([title]) => title?.value !== 'Harbour Pilot');

    await app.fill();

    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
    expect(says()).toBe(
      'Filled all 1 field, and added 3 jobs and a school. Check it before you go on.',
    );
    expect(log().filter((line) => line.startsWith('Added Harbour Pilot'))).toHaveLength(1);
    await app.undo();
    expect(isIn('Experience')).toEqual([]);
    expect(seen()).toMatchObject({ emptied: 1, tookOut: { jobs: 3, schools: 1 } });
  });

  it('keeps what it added, and its undo, where a look at the page landed after it', async () => {
    const { app, lookLands, isIn, says, seen, log } = await beside({}, 'linnea@example.com');
    const lands = lookLands();
    await app.fill();
    lands();
    await settled();
    await settled();

    expect(says()).toBe('Added 3 jobs and a school. Check it before you go on.');
    expect(log()).toHaveLength(4);
    await app.undo();
    expect(isIn('Experience')).toEqual([]);
    expect(seen()).toMatchObject({ emptied: 0, tookOut: { jobs: 3, schools: 1 } });
  });

  it('lets go of what it added where such a look finds one of them gone', async () => {
    const { app, lookLands, lines, seen, log } = await beside({}, 'linnea@example.com');
    const lands = lookLands();
    await app.fill();
    lines.Experience = [];
    lands();
    await settled();
    await settled();

    expect(seen().undoable).toBe(false);
    expect(log()).toEqual([]);
  });

  it('stopped, says how far it got, and the next fill goes on from there', async () => {
    const { app, world, opened, isIn, says, seen, log, page } = await beside();
    // The person stops it two parts into the second job.
    const { fill } = page;
    page.fill = async (...given) => {
      const result = await fill(...given);
      if (opened.Experience?.[1]?.value === 'Ystad Ferries') app.stop();
      return result;
    };
    await app.fill();
    expect(says()).toBe('Stopped after 3 of 5 fields and a job.');
    expect(seen().proposed.map(({ asked, value }) => `${asked}: ${value}`)).toContain(
      'Experience: Harbour Pilot, Practice Studio',
    );

    page.fill = fill;
    world.page = page;
    await app.fill();

    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
    expect(says()).toBe(
      'Filled all 1 field, and added 3 jobs and a school. Check it before you go on.',
    );
    expect(log().filter((line) => line.startsWith('Added'))).toHaveLength(4);
    // The second filled no field that's still there: the first one's count stands.
    expect(world.counted.filter(([what]) => what.startsWith('fields filled'))).toEqual([
      ['fields filled: another site', 3],
      ['fields filled: another site', 0],
    ]);
    // The one it began in the first and finished in the second is its own to take out.
    await app.undo();
    expect(isIn('Experience')).toEqual([]);
  });
});

describe('a run of the agent’s on a form that takes jobs and schools one at a time', () => {
  /** The panel beside such a form once a run put in all it could: not the email, where one's in. */
  async function afterRun(like?: Parameters<typeof formInTurn>[0], email?: string) {
    const made = await beside(like, email);
    const added: AddedEntry[] = [];
    const { filled } = await runOn(made.page, IN_TURN, {
      wait: () => Promise.resolve(),
      onAdded: (one) => added.push(one),
    });
    const run = {
      tabId: 7,
      frame: 'board',
      put: filled.map(({ step, value }) => [step.field.id, value] as const),
      added,
    };
    made.app.ranHere({ ...run, address: ADDRESS });
    await made.app.again();
    return { ...made, run };
  }

  it('counts them after it as a fill does, while they’re still in', async () => {
    const { app, lines, says } = await afterRun();
    expect(says()).toBe(
      'Filled all 1 field, and added 3 jobs and a school. Check it before you go on.',
    );

    // One they've changed on the page is theirs, and one they took out is a fill's to add again.
    lines.Experience = lines.Experience.map((line) =>
      line.map((part) => (part.value === 'Kelpline' ? { ...part, value: 'Kelpline Ports' } : part)),
    );
    await app.again();
    expect(says()).toBe(
      'Filled all 1 field, and added 2 jobs and a school. Check it before you go on.',
    );
    lines.Experience = lines.Experience.filter(([title]) => title?.value !== 'Cook');
    await app.again();
    expect(says()).toBe('Ready to add a job. 1 is filled already.');
    lines.Education = [];
    lines.Experience = [];
    await app.again();
    expect(says()).toBe('Ready to add 3 jobs and a school. 1 is filled already.');
  });

  it('counts them where it filled nothing else', async () => {
    const { says } = await afterRun({}, 'linnea@example.com');

    expect(says()).toBe('Added 3 jobs and a school. Check it before you go on.');
  });

  it('still counts them once an answer, a fill and its undo have gone over them', async () => {
    const SAY = 'How do you say your name?';
    const { app, email, isIn, lines, says } = await afterRun({ asks: [SAY] });
    expect(says()).toBe('Filled 1 of 2 fields, and added 3 jobs and a school. 1 left for you.');

    await app.answer(SAY, 'lin-NAY-ah');
    expect(says()).toBe(
      'Filled all 2 fields, and added 3 jobs and a school. Check it before you go on.',
    );

    // One they take out goes in again with the next fill, and is counted once.
    email.value = '';
    lines.Experience = lines.Experience.filter(([title]) => title?.value !== 'Harbour Pilot');
    await app.fill();
    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
    expect(says()).toBe(
      'Filled all 2 fields, and added 3 jobs and a school. Check it before you go on.',
    );

    // Its undo takes out that one and no other.
    email.value = 'linnea@example.com';
    await app.undo();
    expect(isIn('Experience')).toEqual(['Deckhand / Ystad Ferries', 'Cook / Kelpline']);
    await app.fill();
    expect(says()).toBe('Added 3 jobs and a school. Check it before you go on.');
  });

  it('counts them after the undo of a fill that added none', async () => {
    const { app, email, says } = await afterRun();
    email.value = '';
    await app.again();
    await app.fill();
    email.value = 'linnea@example.com';

    await app.undo();

    expect(says()).toBe('Added 3 jobs and a school. Check it before you go on.');
  });

  it('takes them out with “Undo the fill”, with the fields it filled', async () => {
    const { app, run, isIn, email, says, seen } = await afterRun();

    expect(await app.undoRun(run)).toBe(true);

    expect([...isIn('Experience'), ...isIn('Education')]).toEqual([]);
    expect(email.value).toBe('');
    expect(seen()).toMatchObject({ emptied: 1, tookOut: { jobs: 3, schools: 1 } });
    expect(says()).toBe('Ready to fill 1 of 1 field, and add 3 jobs and a school.');
  });

  it('says one that won’t come out by the words its log had', async () => {
    const { app, run, isIn, says, seen } = await afterRun({ stuck: ['line of Deckhand'] });

    await app.undoRun(run);

    expect(isIn('Experience')).toEqual(['Deckhand / Ystad Ferries']);
    expect(seen()).toMatchObject({
      undone: [{ id: 'line of Deckhand', asked: 'Deckhand, Ystad Ferries' }],
      tookOut: { jobs: 2, schools: 1 },
    });
    expect(says()).toBe('Ready to fill 1 of 1 field, and add 2 jobs and a school.');
  });

  it('counts none of them once its undo has tried, though none came out', async () => {
    const SAY = 'How do you say your name?';
    const stuck = ['Cook', 'Deckhand', 'Harbour Pilot', 'Example Maritime Academy'];
    const { app, run, says, seen } = await afterRun(
      { asks: [SAY], stuck: stuck.map((words) => `line of ${words}`) },
      'linnea@example.com',
    );

    await app.undoRun(run);

    expect(seen().undone).toHaveLength(4);
    expect(says()).toBe('Nothing here fillfree can fill. 1 left for you.');
    await app.answer(SAY, 'lin-NAY-ah');
    expect(says()).toBe('Filled 1 of 2 fields. Check it before you go on.');
  });
});

describe('an undo of jobs and schools put in whole', () => {
  it('begins afresh at the next fill', async () => {
    const { app, seen } = await beside();
    await app.fill();
    await app.undo();
    await app.fill();

    await app.undo();

    expect(seen()).toMatchObject({ emptied: 1, tookOut: { jobs: 3, schools: 1 } });
  });

  it('takes out one an earlier run began, with its box ticked by then', async () => {
    const current = 'I currently work here';
    const { app, opened, isIn, page, seen } = await beside({ ticks: [current] });
    const { fill } = page;
    page.fill = async (...given) => {
      const result = await fill(...given);
      const box = opened.Experience?.find(({ label }) => label === current);
      if (box?.value === true) app.stop();
      return result;
    };
    await app.fill();
    expect(isIn('Experience')).toEqual(['Deckhand / Ystad Ferries', 'Cook / Kelpline']);
    page.fill = fill;
    await app.fill();
    expect(isIn('Experience')).toEqual(ALL_IN.Experience);

    await app.undo();

    expect(isIn('Experience')).toEqual([]);
    expect(seen()).toMatchObject({ undone: [], tookOut: { jobs: 3, schools: 1 } });
  });

  it('leaves one an earlier run began, where the person has changed it since', async () => {
    const { app, opened, isIn, page } = await beside();
    const { fill } = page;
    page.fill = async (...given) => {
      const result = await fill(...given);
      if (opened.Experience?.[1]?.value === 'Ystad Ferries') app.stop();
      return result;
    };
    await app.fill();
    page.fill = fill;
    const company = opened.Experience?.[1];
    if (company !== undefined) company.value = 'Ystad Ferries AB';
    await app.fill();

    await app.undo();

    expect(isIn('Experience')).toEqual(['Deckhand / Ystad Ferries AB']);
  });

  it('takes them out from the last, then empties the fields, and says both', async () => {
    const { app, isIn, pressed, email, says, seen } = await beside();
    await app.fill();
    pressed.length = 0;

    await app.undo();

    expect(pressed).toEqual([
      'Delete Education',
      'Delete Experience',
      'Delete Experience',
      'Delete Experience',
    ]);
    expect(isIn('Experience')).toEqual([]);
    expect(email.value).toBe('');
    expect(seen()).toMatchObject({
      undone: [],
      emptied: 1,
      tookOut: { jobs: 3, schools: 1 },
      undoable: false,
      filled: [],
    });
    expect(says()).toBe('Ready to fill 1 of 1 field, and add 3 jobs and a school.');
  });

  it('leaves one whose line has changed since, and one the person had begun themself', async () => {
    const { app, open, lines, isIn, seen } = await beside();
    open('Experience', { Title: 'Deckhand' });
    await app.fill();
    // They put another company on the cook's line.
    lines.Experience = lines.Experience.map((line) =>
      line[0]?.value === 'Cook'
        ? line.map((part) =>
            part.label === 'Company' ? { ...part, value: 'Kelpline Ports' } : part,
          )
        : line,
    );

    await app.undo();

    expect(isIn('Experience')).toEqual(['Cook / Kelpline Ports', 'Deckhand / Ystad Ferries']);
    expect(seen()).toMatchObject({ undone: [], tookOut: { jobs: 1, schools: 1 } });
  });

  it('says one that won’t come out by the words the log had, and where it is', async () => {
    const { app, isIn, seen } = await beside({ stuck: ['line of Deckhand'] });
    await app.fill();

    await app.undo();

    expect(isIn('Experience')).toEqual(['Deckhand / Ystad Ferries']);
    expect(seen()).toMatchObject({
      undone: [{ id: 'line of Deckhand', asked: 'Deckhand, Ystad Ferries' }],
      tookOut: { jobs: 2, schools: 1 },
      // It's no field of the form, so it isn't counted as one.
      stillIn: [],
    });
  });

  it('ends though a look overtook it and none came out', async () => {
    const { app, lookLands, says, seen } = await beside(
      {
        stuck: [
          'line of Cook',
          'line of Deckhand',
          'line of Harbour Pilot',
          'line of Example Maritime Academy',
        ],
      },
      'linnea@example.com',
    );
    await app.fill();
    const lands = lookLands();
    const undoing = app.undo();
    lands();
    await undoing;
    await settled();

    expect(says()).toBe('Nothing left to fill here.');
    expect(seen()).toMatchObject({ undoable: false, filled: [] });
    expect(seen().undone).toHaveLength(4);
  });

  it('takes out nothing of a run of the agent’s on the page', async () => {
    const { app, isIn } = await beside();
    await app.fill();

    await app.undoRun({ tabId: 7, frame: 'board', put: [['email', 'linnea.h@example.com']] });

    expect(isIn('Experience')).toEqual(ALL_IN.Experience);
  });

  it('are still this fill’s to take out where a run of the agent’s had nothing to', async () => {
    const { app, isIn } = await beside();
    await app.fill();
    expect(await app.undoRun({ tabId: 7, frame: 'board', put: [] })).toBe(false);

    await app.undo();

    expect(isIn('Experience')).toEqual([]);
  });
});
