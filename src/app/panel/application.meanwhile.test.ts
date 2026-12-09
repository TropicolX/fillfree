import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import type { Hook } from '../../research/hooks';
import { application, field, panel, settled } from './application-world';

/*
 * What comes for the tap card while the panel waits on the page, kept once the wait is over: a
 * run, or a list opened to read its choices, shows what it started from when it's done, and what
 * came meanwhile would be lost.
 */

const WHY = 'Why do you want to work at Practice Studio?';
const PAIRING = 'What is your take on pair programming?';
const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const DOMAIN = 'practicestudio.example';
const HOOKS: Hook[] = [
  {
    words: 'the four-day week',
    said: 'the four-day week',
    passage: 'Our crews work a four-day week.',
    source: 'posting',
  },
];
const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });

/**
 * The panel beside a form, on a tab at the job's posting, whose `question` comes after a list
 * read only once it's opened, which the run leaves to the person; its hooks and views held back.
 */
function beside(question: string, fields?: Field[]) {
  const made = panel(
    fields ?? [
      field('e1', 'First name'),
      field('e3', 'Country', { kind: 'combobox', required: true }),
      field('e5', question, { kind: 'longText', required: true }),
    ],
  );
  const { beside: now } = made.world;
  if (now.is === 'application') made.world.beside = { ...now, address: POSTING };
  made.world.postings[POSTING] = HOOKS;
  made.world.lists['e3'] = [choice('Norway'), choice('Sweden')];
  const hooks: (() => void)[] = [];
  const views: (() => void)[] = [];
  made.world.hooksHeld = hooks;
  made.world.viewsHeld = views;
  const tap = () => application(made.app.seen()).tap;
  return { ...made, hooks, views, tap };
}

describe('what comes for the tap card while the panel waits on the page', () => {
  it('keeps the posting’s hooks that come while a list is opened on the page', async () => {
    const { app, world, hooks, tap } = beside(WHY);
    const shown = Promise.withResolvers<undefined>();
    world.listWait = shown.promise;
    app.start();
    await settled();
    const filling = app.fill();
    await settled();
    expect(application(app.seen()).opening).toBe('e3');
    expect(tap()?.hooks).toBe('reading');

    for (const go of hooks) go();
    await settled();
    shown.resolve(undefined);
    await filling;
    await settled();

    expect(application(app.seen()).opening).toBeNull();
    expect(tap()?.hooks).toEqual(HOOKS);
  });

  it('keeps the posting’s hooks that come while a run fills the form', async () => {
    const { app, world, hooks, tap } = beside(WHY, [
      field('e1', 'First name'),
      field('e2', 'Last name'),
      field('e3', 'Email', { kind: 'email' }),
      field('e5', WHY, { kind: 'longText', required: true }),
    ]);
    app.start();
    await settled();
    // The posting's hooks come as the run fills its first field.
    world.beforeFill = (id) => {
      if (id === 'e1') for (const go of hooks) go();
    };

    await app.fill();
    await settled();

    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
    expect(tap()?.hooks).toEqual(HOOKS);
  });

  it('keeps the step reading the company’s site has come to while a list is opened', async () => {
    const { app, world, tap } = beside(WHY);
    world.sites[POSTING] = { domain: DOMAIN, allowed: true };
    world.siteReads[POSTING] = { read: true, hooks: [], planted: [] };
    const sites: (() => void)[] = [];
    world.sitesHeld = sites;
    app.start();
    await settled();
    const shown = Promise.withResolvers<undefined>();
    world.listWait = shown.promise;
    const filling = app.fill();
    await settled();
    expect(application(app.seen()).opening).toBe('e3');

    app.readSite();
    expect(tap()?.site).toEqual({ domain: DOMAIN, step: 'reading' });
    for (const go of sites) go();
    await settled();
    shown.resolve(undefined);
    await filling;
    await settled();

    expect(tap()?.site).toEqual({ domain: DOMAIN, step: 'read', hooks: [], planted: [] });
  });

  it('keeps the step the web search for the company has come to while a list is opened', async () => {
    const { app, world, tap } = beside(WHY);
    world.searches[POSTING] = { name: 'Practice Studio', account: 'Anthropic', price: 0.02 };
    world.searchRuns[POSTING] = { read: true, hooks: [], planted: [] };
    const searches: (() => void)[] = [];
    world.searchesHeld = searches;
    app.start();
    await settled();
    const shown = Promise.withResolvers<undefined>();
    world.listWait = shown.promise;
    const filling = app.fill();
    await settled();
    expect(application(app.seen()).opening).toBe('e3');

    app.searchWeb();
    expect(tap()?.search).toEqual({ name: 'Practice Studio', step: 'searching' });
    for (const go of searches) go();
    await settled();
    shown.resolve(undefined);
    await filling;
    await settled();

    expect(tap()?.search).toEqual({
      name: 'Practice Studio',
      step: 'read',
      hooks: [],
      planted: [],
    });
  });

  it('keeps the views their AI suggests for an opinion that come while a list is opened', async () => {
    const { app, world, views, tap } = beside(PAIRING);
    world.views = ['For it, with limits', 'Best for hard bugs'];
    const shown = Promise.withResolvers<undefined>();
    world.listWait = shown.promise;
    app.start();
    await settled();
    const filling = app.fill();
    await settled();
    expect(tap()?.asks).toEqual([]);

    for (const go of views) go();
    await settled();
    shown.resolve(undefined);
    await filling;
    await settled();

    expect(tap()?.asks[0]?.choices.map(({ words }) => words)).toEqual([
      'For it, with limits',
      'Best for hard bugs',
      'Something else',
    ]);
    expect(tap()?.lineLabel).toBe('Why, in a line');
  });
});
