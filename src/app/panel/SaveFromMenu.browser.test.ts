import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown } from './agent-panel';
import type { Beside } from './beside';
import { field, panel, settled, TITLE } from './application-world';
import type { MenuSave, MenuSavesBeside } from './menu-saves';
import type { SavedJob, Saving } from './saving';

/*
 * A job saved from the page's own menu, "Save this job to fillfree", as the side panel beside its
 * tab shows it: the presses through a stand-in for what the background keeps.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';

const SAVED: SavedJob = {
  id: 'a1',
  title: 'Deck Officer',
  company: 'Harbourline',
  place: 'Harbourtown',
  stage: 'saved',
};

/** A stand-in for the presses kept: each tab's, changed by `press`, and the tabs dropped. */
function pressesOf(first: Record<number, MenuSave> = {}) {
  const kept = new Map(Object.entries(first).map(([tab, save]) => [Number(tab), save]));
  const watchers = new Map<number, Set<() => void>>();
  const dropped: number[] = [];
  const menu: MenuSavesBeside = {
    shown: (tabId) => Promise.resolve(kept.get(tabId)),
    drop: (tabId) => {
      dropped.push(tabId);
      kept.delete(tabId);
      return Promise.resolve();
    },
    watch: (tabId, heard) => {
      const all = watchers.get(tabId) ?? new Set();
      all.add(heard);
      watchers.set(tabId, all);
      return () => all.delete(heard);
    },
  };
  const press = (tabId: number, save: MenuSave) => {
    kept.set(tabId, save);
    for (const heard of watchers.get(tabId) ?? []) heard();
  };
  return { menu, press, dropped };
}

/** A stand-in for saving: only what's kept at each address, and what drew them, always kept. */
const savingOf = (kept: Record<string, string> = {}): Saving => ({
  keptAt: (at) => {
    const id = kept[at];
    return Promise.resolve(
      id === undefined
        ? undefined
        : { id, title: 'Second Officer', company: 'Brightwater Ports', stage: 'saved' as const },
    );
  },
  keepWhy: () => Promise.resolve(true),
  whyAt: () => Promise.resolve(undefined),
  save: () => Promise.reject(new Error('Not pressed in these tests.')),
});

/** The side panel, 380px wide, beside what it's given, with the agent's run where there's one. */
async function besideOf(
  seen: Beside,
  menu: MenuSavesBeside,
  saving: Saving = savingOf(),
  agent?: AgentPanel,
) {
  const made = panel([field('e1', 'First name')]);
  made.world.beside = seen;
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, {
          application: made.app,
          saving,
          menu,
          ...(agent === undefined ? {} : { agent }),
          onAddResume: () => undefined,
        }),
      ),
    );
  });
  await settled();
  return made;
}

const ELSEWHERE: Beside = { is: 'elsewhere', tabId: 7 };
const said = () => page.getByRole('status').filter({ hasText: 'Saved to your applications.' });
const empty = () => page.getByRole('heading', { name: 'open a job to start.' });

describe('a job saved from the page’s menu, beside a page fillfree can’t see', () => {
  it('shows the job saved in the body’s place, and after “Skip” the panel as it was', async () => {
    const { menu, dropped } = pressesOf({ 7: { is: 'saved', job: SAVED } });
    await besideOf(ELSEWHERE, menu);

    await expect.element(said()).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Deck Officer' }))
      .toMatchTextContent(/Harbourline · Harbourtown/);
    await expect
      .element(page.getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(empty().elements()).toHaveLength(0);

    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    // Back in the place of what had the focus, the empty state's line takes it.
    await expect.element(empty()).toHaveFocus();
    expect(said().elements()).toHaveLength(0);
    expect(dropped).toEqual([7]);
  });

  it('takes the job off at “Undo”, and shows the panel as it was', async () => {
    const { menu, dropped } = pressesOf({ 7: { is: 'saved', job: { ...SAVED, made: {} } } });
    const undone: string[] = [];
    const unsave = ({ id }: SavedJob) => {
      undone.push(id);
      return Promise.resolve(true);
    };
    await besideOf(ELSEWHERE, menu, { ...savingOf(), unsave });

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect.element(empty()).toHaveFocus();
    expect(undone).toEqual(['a1']);
    expect(dropped).toEqual([7]);
  });

  it('shows the job’s score as it’s saved, from what’s kept of it', async () => {
    const { menu } = pressesOf({ 7: { is: 'saved', job: SAVED } });
    const fit = { score: 82, fits: [], gaps: [], words: [] };
    await besideOf(ELSEWHERE, menu, {
      ...savingOf(),
      fitOf: (id) => Promise.resolve(id === SAVED.id ? fit : undefined),
    });

    await expect
      .element(page.getByRole('region', { name: 'Deck Officer' }))
      .toMatchTextContent(/Fit 82 of 100/);
  });

  it('says it’s saving while the page is read, in the empty state’s place, then shows the job saved', async () => {
    const { menu, press } = pressesOf({ 7: { is: 'saving' } });
    await besideOf(ELSEWHERE, menu);

    await expect
      .element(page.getByRole('status').filter({ hasText: 'Saving this job…' }))
      .toBeVisible();
    expect(empty().elements()).toHaveLength(0);

    press(7, { is: 'saved', job: SAVED });
    await expect.element(said()).toHaveFocus();
    expect(page.getByText('Saving this job…').elements()).toHaveLength(0);
  });

  it('says what went wrong, with its code, above the empty state', async () => {
    const { menu } = pressesOf({ 7: { is: 'failed', error: ERRORS.jobUnfound } });
    await besideOf(ELSEWHERE, menu);

    await expect.element(page.getByRole('alert')).toHaveTextContent(ERRORS.jobUnfound.words);
    await expect
      .element(page.getByRole('link', { name: 'Report it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/report?code=E309&step=saving`);
    await expect.element(empty()).toBeVisible();
  });

  it('shows nothing of it over the agent’s run', async () => {
    const { menu } = pressesOf({ 7: { is: 'saved', job: SAVED } });
    const working: AgentShown = { title: 'Harbour Pilot', state: { is: 'working', lines: [] } };
    const agent = {
      shown: () => working,
      subscribe: () => () => undefined,
      apply: () => undefined,
      again: () => undefined,
      carryOn: () => undefined,
      stop: () => undefined,
      notAllowed: () => undefined,
      back: () => undefined,
      asked: () => undefined,
      show: () => Promise.resolve(false),
      put: () => undefined,
      tookOut: () => undefined,
    } satisfies AgentPanel;
    await besideOf(ELSEWHERE, menu, savingOf(), agent);

    await expect.element(page.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
    expect(said().elements()).toHaveLength(0);
  });

  it('shows nothing of a press in another tab', async () => {
    const { menu } = pressesOf({ 8: { is: 'saved', job: SAVED } });
    await besideOf(ELSEWHERE, menu);

    await expect.element(empty()).toBeVisible();
    expect(said().elements()).toHaveLength(0);
  });

  it('says in the empty state how to save a job from any site', async () => {
    await besideOf(ELSEWHERE, pressesOf().menu);
    await expect.element(empty()).toBeVisible();
    await expect
      .poll(() => document.body.textContent)
      .toContain(
        'To save a job from any site, right-click its page and choose “Save this job to fillfree”.',
      );
  });
});

describe('a job saved from the page’s menu, beside a page fillfree reads by itself', () => {
  const address = 'https://jobs.example/harbourline/deck-officer';
  const form: Beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: [field('e1', 'First name')],
    address,
  };

  it('shows the job saved in the body’s place, and after “Skip” says it’s kept', async () => {
    const kept: Record<string, string> = {};
    const { menu } = pressesOf({ 7: { is: 'saved', job: SAVED } });
    await besideOf(form, menu, savingOf(kept));

    await expect.element(said()).toHaveFocus();
    expect(page.getByRole('heading', { level: 1 }).elements()).toHaveLength(0);

    // Kept by the background meanwhile, found again once they're done.
    kept[address] = 'a1';
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    const inThem = page.getByRole('status').filter({ hasText: 'In your applications' });
    await expect.element(inThem).toHaveFocus();
    expect(page.getByRole('button', { name: 'Save this job' }).elements()).toHaveLength(0);
  });

  it('gives “Save this job” the focus after “Undo”', async () => {
    const { menu } = pressesOf({ 7: { is: 'saved', job: { ...SAVED, made: {} } } });
    await besideOf(form, menu, { ...savingOf(), unsave: () => Promise.resolve(true) });

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect.element(page.getByRole('button', { name: 'Save this job' })).toHaveFocus();
  });

  it('keeps a run’s account after “Skip” on a job saved from the menu once the form is filled', async () => {
    const { menu, press } = pressesOf();
    await besideOf(form, menu);
    const FILLED = 'Filled all 1 field. Check it before you go on.';
    const run = page.getByRole('status').filter({ hasText: /^(Ready to fill|Filled)/ });
    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));
    await expect.element(run).toHaveTextContent(FILLED);

    press(7, { is: 'saved', job: SAVED });
    await expect.element(said()).toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    await settled();
    await expect.element(run).toHaveTextContent(FILLED);
  });

  it('forgets what went wrong with a press once the panel’s own “Save this job” saves it', async () => {
    const kept: Record<string, string> = {};
    const { menu, dropped } = pressesOf({ 7: { is: 'failed', error: ERRORS.jobUnread } });
    const saving: Saving = {
      ...savingOf(kept),
      save: () => {
        kept[address] = 'a1';
        return Promise.resolve({ is: 'saved', job: SAVED });
      },
    };
    await besideOf(form, menu, saving);
    await expect.element(page.getByRole('alert')).toHaveTextContent(ERRORS.jobUnread.words);

    await userEvent.click(page.getByRole('button', { name: 'Save this job' }));

    await expect.element(said()).toHaveFocus();
    expect(page.getByRole('alert').elements()).toHaveLength(0);
    expect(dropped).toEqual([7]);
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await expect
      .element(page.getByRole('status').filter({ hasText: 'In your applications' }))
      .toBeVisible();
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('asks for the press again as the tab shows another page, not at each change a run makes', async () => {
    const { menu } = pressesOf();
    let asked = 0;
    const counted: MenuSavesBeside = {
      ...menu,
      shown: (tabId) => {
        asked += 1;
        return menu.shown(tabId);
      },
    };
    const made = await besideOf(form, counted);
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
    const before = asked;

    await made.app.fill();
    await settled();
    expect(asked).toBe(before);

    // Another page in the tab: the press is asked for again, as it may not be this page's.
    made.world.beside = { ...form, address: `${address}/apply` };
    made.world.changed();
    await expect.poll(() => asked).toBeGreaterThan(before);
  });

  it('says nothing of a press that went wrong where the job is found kept', async () => {
    const { menu } = pressesOf({ 7: { is: 'failed', error: ERRORS.jobUnread } });
    await besideOf(form, menu, savingOf({ [address]: 'a1' }));

    await expect
      .element(page.getByRole('status').filter({ hasText: 'In your applications' }))
      .toBeVisible();
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });
});
