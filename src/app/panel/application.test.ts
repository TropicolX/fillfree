import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { codeSteps } from '../../engine/run';
import { MessageError } from '../../messaging/protocol';
import { createApplication, type PanelServices } from './application';
import {
  AT,
  FORM,
  NOBODY,
  PERSON,
  TITLE,
  application,
  field,
  opened,
  panel,
  settled,
} from './application-world';
import type { Beside } from './beside';

/* The side panel's side of an application: a made-up person beside a made-up employer's form. */

describe('the side panel beside a page', () => {
  it('has looked at nothing as it opens, then says what it’s beside', async () => {
    const { app, world } = panel();
    expect(app.seen()).toEqual({ is: 'looking' });

    app.start();
    await settled();

    expect(application(app.seen())).toMatchObject({
      tabId: 7,
      title: TITLE,
      run: { state: 'ready', fillable: 3, total: 5 },
      filled: [],
    });
    expect(world.looks).toBe(1);
  });

  it('names the profile it fills from where the person keeps more than one', async () => {
    const { app, world } = panel();
    world.profiles = 2;

    app.start();
    await settled();

    expect(application(app.seen()).run).toEqual({
      state: 'ready',
      fillable: 3,
      total: 5,
      from: 'Harbour work',
    });
  });

  it('names none where it can’t tell how many profiles there are', async () => {
    const { app, world } = panel();
    world.profiles = null;

    app.start();
    await settled();

    expect(application(app.seen()).run).toEqual({ state: 'ready', fillable: 3, total: 5 });
  });

  it.each<Beside>([{ is: 'elsewhere' }, { is: 'unread', tabId: 7 }])(
    'shows a page that isn’t an application it can read as it is: %o',
    async (beside) => {
      const { app, world } = panel();
      world.beside = beside;

      app.start();
      await settled();

      expect(app.seen()).toEqual(beside);
    },
  );

  it('with no resume read and no answer saved, has nothing to fill a form with', async () => {
    const { app } = await opened(FORM(), NOBODY);

    expect(application(app.seen()).run).toEqual({ state: 'empty' });
  });

  it('with a profile but nothing in it this form asks for, says how many are the person’s', async () => {
    const { app } = await opened([
      field('e1', 'Will you now or in the future require visa sponsorship?'),
      field('e2', 'What draws you to working on the water?', { kind: 'longText' }),
      field('e3', 'Employee ID', { locked: true }),
    ]);

    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 2 });
  });

  it('offers a run when all it could fill are lists it would open for saved answers', async () => {
    // No field the profile answers: only lists that show their choices once opened, for
    // questions the person answered on "answer once".
    const lists = [
      field('e1', 'Gender', { kind: 'combobox' }),
      field('e2', 'Are you willing to relocate?', { kind: 'combobox' }),
      field('e3', 'How did you hear about this job?', { kind: 'combobox' }),
    ];
    const said: Answers = {
      profile: undefined,
      saved: [
        { topic: 'gender', choice: 'woman' },
        { topic: 'moving', choice: 'yes' },
      ],
      workIn: null,
    };

    const { app } = await opened(lists, said);

    expect(application(app.seen()).run).toEqual({ state: 'ready', fillable: 2, total: 3 });
  });

  it('counts the resume’s own file where the form asks for one and fillfree kept it', async () => {
    const asks = [
      field('e1', 'First name'),
      field('e2', 'Resume/CV', { kind: 'file', value: [], limits: { accept: '.pdf' } }),
    ];
    const kept = { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' };

    const withFile = await opened(asks, { ...PERSON, resume: kept });
    expect(application(withFile.app.seen()).run).toEqual({ state: 'ready', fillable: 2, total: 2 });

    const without = await opened(asks, PERSON);
    expect(application(without.app.seen()).run).toEqual({ state: 'ready', fillable: 1, total: 2 });
  });

  it('looks again when the tab beside it changes, and stops watching when told', async () => {
    const { app, world } = panel();
    const stop = app.start();
    await settled();
    expect(world.watching).toBe(true);

    world.beside = { is: 'elsewhere' };
    world.changed();
    await settled();
    expect(app.seen()).toEqual({ is: 'elsewhere' });

    stop();
    expect(world.watching).toBe(false);
  });

  it('shows a page with no form yet as it is, and looks again by itself until the form is drawn', async () => {
    // A page that draws its form after it loads answers with no question at first (Ashby's).
    const { app, world } = panel();
    const blank: Beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: [] };
    const pass = async () => {
      world.waiting.shift()?.();
      await settled();
    };
    world.pending.push(Promise.resolve(blank), Promise.resolve(blank));

    app.start();
    await settled();
    // Said at once, not after the looking is over.
    expect(application(app.seen())).toMatchObject({ title: TITLE, steps: [] });
    expect(world.looks).toBe(1);

    await pass();
    expect(application(app.seen()).steps).toEqual([]);
    await pass();

    expect(application(app.seen()).run).toEqual({ state: 'ready', fillable: 3, total: 5 });
    expect(world).toMatchObject({ looks: 3, waited: [600, 600], waiting: [] });
  });

  it('looks again by itself while a page loads, for as long as that takes, then at its form', async () => {
    const { app, world } = panel();
    const pass = async () => {
      world.waiting.shift()?.();
      await settled();
    };
    const blank: Beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: [] };
    world.beside = { is: 'loading', tabId: 7 };
    app.start();
    await settled();
    for (let each = 0; each < 20; each++) await pass();
    expect(app.seen()).toEqual({ is: 'loading', tabId: 7 });
    expect(world.looks).toBe(21);

    // The page's script is there: its form has as many looks as on any page.
    world.beside = blank;
    await pass();
    for (let each = 0; each < 8; each++) await pass();
    expect(application(app.seen()).steps).toEqual([]);
    expect(world).toMatchObject({ looks: 27, waiting: [] });
  });

  it('says a form is still coming only at a form’s own address, and until its last look', async () => {
    const { app, world } = panel();
    const pass = async () => {
      world.waiting.shift()?.();
      await settled();
    };
    const at = (address: string): Beside => ({
      is: 'application',
      tabId: 7,
      frame: 'board',
      title: TITLE,
      fields: [],
      address,
    });
    world.beside = at('https://jobs.lever.co/practice-studio/1/apply');
    app.start();
    await settled();
    expect(application(app.seen()).coming).toBe(true);
    for (let each = 0; each < 4; each++) await pass();
    expect(application(app.seen()).coming).toBe(true);
    await pass();
    expect(application(app.seen()).coming).toBeUndefined();

    // Its posting holds no form, so none is waited for.
    world.beside = at('https://jobs.lever.co/practice-studio/1');
    world.changed();
    await settled();
    expect(application(app.seen()).coming).toBeUndefined();
  });

  it('stops looking after a few tries at a page that stays without a form', async () => {
    const { app, world } = panel([]);

    app.start();
    await settled();
    for (let pass = 0; pass < 8; pass++) {
      world.waiting.shift()?.();
      await settled();
    }

    expect(application(app.seen()).steps).toEqual([]);
    // The first look and five more, about three seconds in all.
    expect(world).toMatchObject({ looks: 6, waited: [600, 600, 600, 600, 600], waiting: [] });
  });

  it('drops its own second look when the tab changes first, and looks no more at a page that isn’t an application', async () => {
    const { app, world } = panel([]);
    app.start();
    await settled();
    expect(world.waiting).toHaveLength(1);

    world.beside = { is: 'elsewhere' };
    world.changed();
    await settled();
    world.waiting.shift()?.();
    await settled();

    expect(app.seen()).toEqual({ is: 'elsewhere' });
    // The tab's change was one look; the wait that was on led to none, and no other began.
    expect(world).toMatchObject({ looks: 2, waiting: [] });
  });

  it('looks again for a form’s next page only where it’s the form shown', async () => {
    const { app, world } = panel();
    app.start();
    await settled();
    expect(world.looks).toBe(1);

    // Another window's tab, and another frame of this one: what's shown hasn't changed.
    world.changed({ tabId: 9, frame: 'board' });
    world.changed({ tabId: 7, frame: 'employer' });
    await settled();
    expect(world.looks).toBe(1);

    world.changed({ tabId: 7, frame: 'board' });
    await settled();
    expect(world.looks).toBe(2);
  });

  it('looks again for a form in any frame of the tab where it shows none, as one drawn in a new frame', async () => {
    const { app, world } = panel([]);
    app.start();
    await settled();
    expect(world.looks).toBe(1);

    // Another window's tab still isn't what's shown.
    world.changed({ tabId: 9, frame: 'new' });
    await settled();
    expect(world.looks).toBe(1);
    // A frame of this tab, which a look hasn't read: the form drawn as its tab is pressed.
    world.changed({ tabId: 7, frame: 'new' });
    await settled();
    expect(world.looks).toBe(2);

    // A tab with no application at all, the same.
    world.beside = { is: 'elsewhere', tabId: 7 };
    world.changed();
    await settled();
    world.changed({ tabId: 7, frame: 'new' });
    await settled();
    expect(world.looks).toBe(4);
  });

  it('keeps only its latest look: one that answers late is dropped', async () => {
    const slow = Promise.withResolvers<Beside>();
    const { app, world } = panel();
    const looks: Promise<Beside>[] = [slow.promise, Promise.resolve({ is: 'elsewhere' })];
    const services: PanelServices = {
      look: () => looks.shift() ?? Promise.resolve({ is: 'elsewhere' }),
      watch: (changed) => {
        world.changed = changed;
        return () => undefined;
      },
      answers: () => Promise.resolve(PERSON),
      formIn: () => ({ read: () => Promise.resolve([]), fill: () => Promise.reject(new Error()) }),
      reload: () => undefined,
      typedIn: () => Promise.resolve(false),
    };
    const late = createApplication(services);
    late.start();
    // The person moves to another tab before the first page has answered.
    world.changed();
    await settled();
    expect(late.seen()).toEqual({ is: 'elsewhere' });

    slow.resolve({ is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: FORM() });
    await settled();
    expect(late.seen()).toEqual({ is: 'elsewhere' });
    expect(app.seen()).toEqual({ is: 'looking' });
  });

  it('says so when the page’s script answers wrongly, and looks again when asked', async () => {
    const { app } = panel();
    let broken = true;
    const failing = createApplication({
      look: () =>
        broken
          ? Promise.reject(new MessageError('ZodError', 'The page gave a field no kind.'))
          : Promise.resolve({ is: 'elsewhere' }),
      watch: () => () => undefined,
      answers: () => Promise.resolve(PERSON),
      formIn: () => ({ read: () => Promise.resolve([]), fill: () => Promise.reject(new Error()) }),
      reload: () => undefined,
      typedIn: () => Promise.resolve(false),
    });
    failing.start();
    await settled();
    expect(failing.seen()).toEqual({ is: 'failed' });

    broken = false;
    await failing.again();
    expect(failing.seen()).toEqual({ is: 'elsewhere' });
    expect(app.seen()).toEqual({ is: 'looking' });
  });

  it('loads the page beside it again when asked, and no page when there’s none to load', async () => {
    const { app, world } = panel();
    world.beside = { is: 'unread', tabId: 7 };
    app.start();
    await settled();

    app.reload();
    expect(world.reloaded).toEqual([7]);

    world.beside = { is: 'elsewhere' };
    await app.again();
    app.reload();
    expect(world.reloaded).toEqual([7]);
  });
});

describe('what a run will put in, before it', () => {
  it('lists as many values as it says it’s ready to fill, each the profile’s', async () => {
    const { app } = await opened();

    const { run, proposed } = application(app.seen());
    expect(run).toEqual({ state: 'ready', fillable: 3, total: 5 });
    expect(proposed.map(({ asked, value, from }) => [asked, value, from])).toEqual([
      ['First name', 'Linnea', 'profile'],
      ['Last name', 'Haverkamp', 'profile'],
      ['Email', 'linnea.h@example.com', 'profile'],
    ]);
  });
});

describe('a run from the side panel', () => {
  it('counts against the form as the run read it, which may ask more than when the panel looked', async () => {
    const { app, fields } = await opened();
    // Questions the page put there after the panel looked, as a form's own "Add" does.
    fields.push(field('e8', 'Middle name'), field('e9', 'Preferred name'));

    await app.fill();

    expect(application(app.seen()).run).toEqual({
      state: 'filled',
      filled: 3,
      total: 7,
      yours: 4,
    });
  });

  it('fills what the profile answers, and says what’s done and what’s left', async () => {
    const { app, fields, world } = await opened();

    const run = app.fill();
    // Said at once, before the page has answered anything.
    expect(application(app.seen()).run).toEqual({ state: 'filling' });
    await run;

    const seen = application(app.seen());
    expect(seen.run).toEqual({ state: 'filled', filled: 3, total: 5, yours: 2 });
    expect(seen.filled).toEqual([
      { topic: 'first-name', from: 'profile', at: AT, id: 'e1' },
      { topic: 'last-name', from: 'profile', at: AT, id: 'e2' },
      { topic: 'email', from: 'profile', at: AT, id: 'e3' },
    ]);
    expect(fields.map(({ value }) => value)).toEqual([
      'Linnea',
      'Haverkamp',
      'linnea.h@example.com',
      '',
      '',
    ]);
    // The form as the run left it: nothing more for code.
    expect(codeSteps(seen.steps)).toEqual([]);
    // The run went to the frame that read the form, by the name its script answers under.
    expect(world.forms).toEqual([[7, 'board']]);
  });

  it('tells whoever listens as each field goes in, its step done from then on', async () => {
    const { app } = await opened();
    const left: number[] = [];
    const stop = app.subscribe(() => left.push(codeSteps(application(app.seen()).steps).length));

    await app.fill();
    stop();

    // "Filling", each of the three fields, then the form read again.
    expect(left).toEqual([3, 2, 1, 0, 0]);
  });

  it('stops before the next field when asked, and fills the rest when asked again', async () => {
    const { app, world } = await opened();
    world.beforeFill = (id) => {
      if (id === 'e2') app.stop();
    };

    await app.fill();
    // The field under way when "Stop" was pressed is finished; the next isn't started.
    expect(application(app.seen()).run).toEqual({ state: 'stopped', filled: 2, total: 5 });
    expect(world.fills).toEqual(['e1', 'e2']);
    // What the rest of the run will put in, for the person to see before "Fill the rest".
    expect(application(app.seen()).proposed.map(({ id, value }) => [id, value])).toEqual([
      ['e3', 'linnea.h@example.com'],
    ]);

    world.beforeFill = () => undefined;
    await app.fill();
    expect(application(app.seen()).run).toEqual({
      state: 'filled',
      filled: 3,
      total: 5,
      yours: 2,
    });
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
  });

  it('runs once however often it’s asked while it runs, and never off an application', async () => {
    const { app, world } = await opened();

    await Promise.all([app.fill(), app.fill()]);
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);

    world.beside = { is: 'elsewhere' };
    await app.again();
    await app.fill();
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
  });

  it('leaves a change of tab until the run is over, then looks', async () => {
    const { app, world } = await opened();
    world.beforeFill = (id) => {
      if (id !== 'e1') return;
      // The person goes to another tab while the form fills.
      world.beside = { is: 'elsewhere' };
      world.changed();
    };

    await app.fill();

    // Every field still went in, to the page the run began on; one look as it opened, one after.
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
    expect(world.looks).toBe(2);
    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });

  it('a look still under way as a run starts isn’t shown over the run, and is made again after', async () => {
    const { app, world } = await opened();
    // The tab reports a change, and its look hasn't answered when "Fill it" is pressed.
    const held = Promise.withResolvers<Beside>();
    world.pending.push(held.promise);
    world.changed();
    const shown: string[] = [];
    app.subscribe(() => shown.push(app.seen().is));
    world.beforeFill = (id) => {
      if (id !== 'e2') return;
      // It answers mid-run: the person had gone to another tab.
      world.beside = { is: 'elsewhere' };
      held.resolve({ is: 'elsewhere' });
    };

    await app.fill();

    // Nothing but the application while it filled; then the look made again, and what it found.
    expect(shown.slice(0, -1).every((is) => is === 'application')).toBe(true);
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
    expect(world.looks).toBe(3);
    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });

  it('a look that fails while a run is on says nothing until the run is over', async () => {
    const { app, world } = await opened();
    const held = Promise.withResolvers<Beside>();
    world.pending.push(held.promise);
    world.changed();
    const shown: string[] = [];
    app.subscribe(() => shown.push(app.seen().is));
    world.beforeFill = (id) => {
      if (id === 'e2') held.reject(new MessageError('ZodError', 'The page gave a field no kind.'));
    };

    await app.fill();

    // The run went on to its end, on the page it began on, and then the page was looked at again.
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
    expect(shown).not.toContain('failed');
    expect(world.looks).toBe(3);
    expect(application(app.seen()).run).toEqual({ state: 'filled', filled: 3, total: 5, yours: 2 });
  });

  it('when the page goes from under a run, looks at what’s there now', async () => {
    const { app, world, fields } = await opened();
    world.beforeFill = (id) => {
      if (id !== 'e2') return;
      // The tab was closed, or loaded again.
      world.gone = true;
      world.beside = { is: 'unread', tabId: 7 };
    };

    await app.fill();

    expect(world.fills).toEqual(['e1']);
    expect(app.seen()).toEqual({ is: 'unread', tabId: 7 });
    // And it's ready for another run, once the page is there again: loaded afresh, so empty.
    world.gone = false;
    world.beforeFill = () => undefined;
    for (const each of fields) each.value = '';
    world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields };
    await app.again();
    await app.fill();
    expect(application(app.seen()).run).toMatchObject({ state: 'filled', filled: 3 });
  });
});
