import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Profile } from '../../profiles/profile';
import type { TakenOut } from '../../profiles/profiles-repository';
import type { Unsure } from '../../resume/parse';
import { endMotion, withMotion } from '../../ui/browser-test-motion';
import { UNSURE } from '../panel/WhatGoesIn';
import { ROUTES, type Route } from '../router';
import { Shell } from '../Shell';
import type { ProfileWithDoubts } from './changes';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import { applyFix, removeEntry, restoreEntry, SKILL_TOO_LONG, type Removed } from './fix-profile';
import { FORMS_GET, KEEP_ONE_EACH, NO_PROFILE, NOTHING_FILLED, TO_CHECK } from './head-words';
import { PARTS } from './missing';
import { ProfilesPage, type ProfileServices } from './ProfilesPage';

/*
 * The Profiles page in the dashboard, as a person checks and changes what fillfree fills in for
 * them, with the profile kept in memory.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

const linnea = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Linnea Haverkamp',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
  experience: [
    { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer', start: '2021' },
    { id: 'experience-2', company: 'Northwind', title: 'Deckhand', start: '2018', end: '2021' },
  ],
});

const DOUBTS: Unsure[] = [
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  { field: 'experience.experience-2.dates', reason: 'The dates were unclear' },
];

/** The page's services over a profile kept in memory, each overridable. */
function services(
  start: ProfileWithDoubts | null = { profile: linnea, unsure: DOUBTS },
  overrides: Partial<ProfileServices> = {},
): ProfileServices {
  let kept = start;
  return {
    read: vi.fn(() => Promise.resolve(kept)),
    fix: vi.fn((_id: string, field: string, values: Record<string, string>) => {
      if (kept === null) return Promise.reject(new Error('No profile'));
      kept = {
        profile: applyFix(kept.profile, field, values),
        unsure: kept.unsure.filter((each) => each.field !== field),
      };
      return Promise.resolve(kept);
    }),
    remove: vi.fn((_id: string, field: string) => {
      const taken = kept === null ? undefined : removeEntry(kept.profile, field);
      if (kept !== null && taken !== undefined) kept = { ...kept, profile: taken.profile };
      return Promise.resolve(taken);
    }),
    restore: vi.fn((_id: string, removed: Removed) => {
      if (kept === null) return Promise.reject(new Error('No profile'));
      kept = { ...kept, profile: restoreEntry(kept.profile, removed) };
      return Promise.resolve(kept.profile);
    }),
    list: vi.fn(() =>
      Promise.resolve(kept === null ? [] : [{ id: kept.profile.id, name: kept.profile.name }]),
    ),
    open: vi.fn((id: string) => Promise.resolve(kept?.profile.id === id ? kept : null)),
    putInUse: vi.fn(() => Promise.resolve()),
    rename: vi.fn((_id: string, name: string) => {
      if (kept === null) return Promise.reject(new Error('No profile'));
      kept = { ...kept, profile: { ...kept.profile, name } };
      return Promise.resolve(kept.profile);
    }),
    deleteProfile: vi.fn(() => {
      if (kept === null) return Promise.resolve(undefined);
      const taken: TakenOut = {
        profile: kept.profile,
        entries: [],
        files: [],
        changes: [],
        letters: [],
        inUseNow: null,
      };
      kept = null;
      return Promise.resolve(taken);
    }),
    putBack: vi.fn(({ profile }: TakenOut) => {
      kept = { profile, unsure: [] };
      return Promise.resolve();
    }),
    lookingFor: vi.fn(() => Promise.resolve(undefined)),
    make: vi.fn(() => Promise.reject(new Error('Not kept here'))),
    addResume: vi.fn(),
    ...overrides,
  };
}

/** A second profile, for roles as a harbour pilot, with no doubts. */
const pilot = Profile.parse({
  id: 'p2',
  createdAt: 2,
  updatedAt: 2,
  name: 'Pilotage roles',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
  experience: [
    { id: 'experience-1', company: 'Saltmarsh Shipping', title: 'Harbour pilot', start: '2023' },
  ],
});

/** The page's services over Linnea's two profiles in memory, the first in use with its doubts. */
const both = (overrides: Partial<ProfileServices> = {}) => many([linnea, pilot], overrides);

/** The page's services over Linnea's profiles in memory, the first in use with its doubts. */
function many(start: readonly Profile[], overrides: Partial<ProfileServices> = {}) {
  const kept = new Map(start.map((profile) => [profile.id, profile]));
  let inUse = linnea.id;
  const withDoubts = (id: string) => {
    const profile = kept.get(id);
    return profile === undefined ? null : { profile, unsure: id === linnea.id ? DOUBTS : [] };
  };
  return services(undefined, {
    read: vi.fn(() => Promise.resolve(withDoubts(inUse))),
    list: vi.fn(() => Promise.resolve([...kept.values()].map(({ id, name }) => ({ id, name })))),
    open: vi.fn((id: string) => Promise.resolve(withDoubts(id))),
    fix: vi.fn((id: string, field: string, values: Record<string, string>) => {
      const profile = kept.get(id);
      if (profile === undefined) return Promise.reject(new Error('Gone'));
      const fixed = applyFix(profile, field, values);
      kept.set(id, fixed);
      return Promise.resolve({ profile: fixed, unsure: [] });
    }),
    remove: vi.fn((id: string, field: string) => {
      const profile = kept.get(id);
      const taken = profile === undefined ? undefined : removeEntry(profile, field);
      if (taken !== undefined) kept.set(id, taken.profile);
      return Promise.resolve(taken);
    }),
    restore: vi.fn((id: string, removed: Removed) => {
      const profile = kept.get(id);
      if (profile === undefined) return Promise.reject(new Error('Gone'));
      const back = restoreEntry(profile, removed);
      kept.set(id, back);
      return Promise.resolve(back);
    }),
    putInUse: vi.fn((id: string) => {
      inUse = id;
      return Promise.resolve();
    }),
    rename: vi.fn((id: string, name: string) => {
      const profile = kept.get(id);
      if (profile === undefined) return Promise.reject(new Error('Gone'));
      const renamed = { ...profile, name };
      kept.set(id, renamed);
      return Promise.resolve(renamed);
    }),
    // As the repository does: where forms got it, the one made most recently of the rest.
    deleteProfile: vi.fn((id: string) => {
      const profile = kept.get(id);
      if (profile === undefined) return Promise.resolve(undefined);
      kept.delete(id);
      const taken: TakenOut = { profile, entries: [], files: [], changes: [], letters: [] };
      if (inUse !== id) return Promise.resolve(taken);
      const latest = [...kept.values()].sort((one, other) => other.createdAt - one.createdAt)[0];
      inUse = latest?.id ?? '';
      return Promise.resolve({ ...taken, inUseNow: latest ?? null });
    }),
    putBack: vi.fn((taken: TakenOut) => {
      kept.set(taken.profile.id, taken.profile);
      if (taken.inUseNow !== undefined) inUse = taken.profile.id;
      return Promise.resolve();
    }),
    // As the repository does: a copy has every detail of the one it copies, and its own name.
    make: vi.fn(({ name, copyOf }: Parameters<ProfileServices['make']>[0]) => {
      const like = copyOf === undefined ? undefined : kept.get(copyOf);
      const at = kept.size + 1;
      const made = Profile.parse({
        ...like,
        id: `p${String(at)}`,
        createdAt: at,
        updatedAt: at,
        name,
      });
      kept.set(made.id, made);
      return Promise.resolve(made);
    }),
    ...overrides,
  });
}

/** The select of profiles. */
const profileSelect = () => page.getByRole('button', { name: /\bProfile\b/u });

function show(profile: ProfileServices) {
  location.hash = '#/profiles';
  // Every other page is empty: only the route's own page is shown.
  const pages = Object.fromEntries(
    ROUTES.map((route) => [
      route,
      route === 'profiles' ? createElement(ProfilesPage, profile) : null,
    ]),
  ) as Record<Route, ReactNode>;
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Shell, { pages }));
  });
}

const fixes = () => page.getByRole('button', { name: 'Fix', exact: true });

/** The head's words, its heading's first. */
const headText = () => document.querySelector('header')?.textContent;

/** The head's line, saying how many lines are left to check, or how much is filled in. */
const headLine = (words: string) => page.getByText(words, { exact: true });

/** The words on the head line's highlighter. */
const headLit = (line: string, lit: string) => headLine(line).getByText(lit, { exact: true });

/** Every letter, figure and dot in an element, each with its box on the page. */
function glyphsIn(element: HTMLElement) {
  const glyphs: { box: DOMRect; dot: boolean; node: Node }[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let at = 0; at < text.length; at += 1) {
      if (/\s/u.test(text.charAt(at))) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      glyphs.push({ box: range.getBoundingClientRect(), dot: text.charAt(at) === '·', node });
    }
  }
  return glyphs;
}

/** A colour token as the browser draws it, from its hex in tokens.css. */
const token = (name: string) => {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
};

/** Whether two boxes sit on one line of text. */
const onOneLine = (one: DOMRect, other: DOMRect) =>
  Math.abs(one.top + one.height / 2 - (other.top + other.height / 2)) < 4;

describe('the Profiles page', () => {
  it('shows the profile in use, says in its head how much is left to check, and keeps a fix', async () => {
    const profile = services();
    show(profile);
    await expect.element(headLine('2 to check.')).toBeVisible();
    expect(headText()).toBe(`Profiles2 to check.${TO_CHECK}Check the first oneorNew profile`);
    await expect.element(page.getByText('Linnea Haverkamp')).toBeVisible();

    await userEvent.click(fixes().first());
    await userEvent.fill(page.getByRole('textbox', { name: 'From' }), '2021');
    await userEvent.fill(page.getByRole('textbox', { name: 'To' }), '2023');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));

    await expect.element(headLine('1 to check.')).toBeVisible();
    expect(profile.fix).toHaveBeenCalledWith('p1', 'experience.experience-1.dates', {
      start: '2021',
      end: '2023',
      current: '',
    });
  });

  it('says how much is filled in where setup’s doubts are all done, with New profile its one way on', async () => {
    show(services({ profile: linnea, unsure: [] }));
    await expect.element(page.getByText('Linnea Haverkamp')).toBeVisible();
    // Her name, her email and her roles.
    await expect.element(headLit('3 of 13 filled in.', '3 of 13')).toBeVisible();
    expect(headText()).toBe(`Profiles3 of 13 filled in.${KEEP_ONE_EACH}New profile`);
    expect(page.getByText('on the highlighter', { exact: false }).elements()).toHaveLength(0);
    expect(fixes().elements()).toHaveLength(0);
  });

  it('says nothing is filled in yet on a profile started from nothing, as many as Not found names', async () => {
    const blank = Profile.parse({ id: 'p3', createdAt: 3, updatedAt: 3, name: 'Harbour work' });
    show(services({ profile: blank, unsure: [] }));
    await expect.element(headLit('nothing filled in yet.', 'yet.')).toBeVisible();
    expect(headText()).toBe(`Profilesnothing filled in yet.${NOTHING_FILLED}New profile`);
    // The line counts the parts the row below names, so every one of them is on its menu.
    await userEvent.click(page.getByRole('button', { name: 'Add what wasn’t found' }));
    expect(page.getByRole('menuitem').elements()).toHaveLength(PARTS);
  });

  it('opens the first line to check from the head, with focus in its first field', async () => {
    show(services());
    await userEvent.click(page.getByRole('button', { name: 'Check the first one' }));
    await expect.element(page.getByRole('textbox', { name: 'From' })).toHaveFocus();
  });

  it('takes the focus back into a line being checked, keeping what was typed', async () => {
    show(services());
    await userEvent.click(fixes().first());
    await userEvent.fill(page.getByRole('textbox', { name: 'From' }), '2020');
    await userEvent.click(page.getByRole('button', { name: 'Check the first one' }));
    await expect.element(page.getByRole('textbox', { name: 'From' })).toHaveFocus();
    await expect.element(page.getByRole('textbox', { name: 'From' })).toHaveValue('2020');
    // The other line to check is still closed, with its own "Fix".
    expect(fixes().elements()).toHaveLength(1);
  });

  it('counts only the doubts shown with a Fix, not a value cut at import', async () => {
    const withProject = Profile.parse({
      ...linnea,
      projects: [
        { id: 'project-1', name: 'Tide tables', summary: 'Printed tables for the pilots' },
      ],
    });
    const cut = { field: 'projects.0.summary', reason: 'It was too long, so the end was left out' };
    const dates = { field: 'experience.experience-1.dates', reason: 'The dates were unclear' };
    show(services({ profile: withProject, unsure: [dates, cut] }));
    await expect.element(headLine('1 to check.')).toBeVisible();
    expect(fixes().elements()).toHaveLength(1);
  });

  it('shows every entry, none folded away', async () => {
    const skills = ['Pilotage', 'Radar', 'First aid', 'Knots', 'Charts', 'Radio', 'Tides'];
    const many = Profile.parse({
      ...linnea,
      skills: skills.map((name, at) => ({ id: `skill-${String(at)}`, name })),
    });
    show(services({ profile: many, unsure: [] }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Edit Deckhand, Northwind' }))
      .toBeVisible();
    await expect.element(page.getByText('Tides', { exact: true })).toBeVisible();
    expect(page.getByRole('button', { name: /more$/ }).elements()).toHaveLength(0);
  });

  it('draws each line’s “Edit” as a quiet link, darker on hover, and keeps the accent for “Fix” and “Add”', async () => {
    const doubt = { field: 'contact.fullName', reason: 'Changed from all capitals' };
    show(services({ profile: linnea, unsure: [doubt] }));
    await expect.element(fixes().first()).toBeVisible();
    const colour = (element: Element) => getComputedStyle(element).color;
    const edits = page.getByRole('button', { name: /^Edit / }).elements();
    expect(edits.length).toBeGreaterThan(1);
    for (const edit of edits) expect(colour(edit)).toBe(token('--panel-muted'));
    expect(colour(fixes().first().element())).toBe(token('--accent'));
    const adds = page.getByRole('button', { name: /^Add / }).elements();
    expect(adds.length).toBeGreaterThan(0);
    for (const add of adds) expect(colour(add)).toBe(token('--accent'));

    const edit = page.getByRole('button', { name: /^Edit / }).first();
    await userEvent.hover(edit);
    await expect.poll(() => colour(edit.element())).toBe(token('--panel-text'));
  });

  it('breaks a line between parts with no dot at either end, and keeps “Edit” with the last part', async () => {
    const long = Profile.parse({
      ...linnea,
      contact: {
        fullName: 'Linnea Haverkamp',
        email: 'linnea.haverkamp@example.com',
        phone: '+1 555 0100 200',
        location: { city: 'Portland', region: 'OR' },
      },
      // One unbroken word, which a line can't break inside before it must.
      links: [{ id: 'link-1', kind: 'github', url: 'github.com/linnea-haverkamp-harbour-pilot' }],
    });
    show(services({ profile: long, unsure: [] }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deckhand, Northwind' }))
      .toBeVisible();
    const entries = [...document.querySelectorAll<HTMLElement>('[data-entry]')];
    expect(entries.length).toBeGreaterThan(3);
    expect(entries.some((entry) => entry.querySelector('[data-edit^="links."]'))).toBe(true);

    // Every width a line can wrap at, from narrower than a part to wider than the row needs.
    for (let width = 160; width <= 560; width += 4) {
      for (const entry of entries) entry.style.width = `${String(width)}px`;
      for (const entry of entries) {
        const left = entry.getBoundingClientRect().left;
        // What's cut away left of the row isn't seen.
        const shown = glyphsIn(entry).filter(({ box }) => box.right > left + 0.5);
        const words = shown.filter(({ dot }) => !dot);
        for (const { box } of shown.filter(({ dot }) => dot)) {
          const beside = words.filter((word) => onOneLine(word.box, box));
          const where = `at ${String(width)}px, in “${entry.textContent}”`;
          expect(
            beside.some((word) => word.box.right <= box.left),
            `a dot starts a line ${where}`,
          ).toBe(true);
          expect(
            beside.some((word) => word.box.left >= box.right),
            `a dot ends a line ${where}`,
          ).toBe(true);
        }
        const edit = entry.querySelector('[data-edit]');
        if (edit === null) continue;
        const own = edit.getBoundingClientRect();
        expect(
          words.some(
            ({ box, node }) => !edit.contains(node) && onOneLine(box, own) && box.right <= own.left,
          ),
          `“Edit” is alone on its line at ${String(width)}px, in “${entry.textContent}”`,
        ).toBe(true);
      }
    }
  });

  it('adds a role at the end of its list, kept at its Done, with focus on its Edit', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Add a role' }));
    await expect.element(page.getByRole('textbox', { name: 'Role' })).toHaveFocus();
    await userEvent.fill(page.getByRole('textbox', { name: 'Role' }), 'Second officer');
    await userEvent.fill(page.getByRole('textbox', { name: 'Company' }), 'Saltmarsh Shipping');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));

    await expect
      .element(page.getByRole('button', { name: 'Edit Second officer, Saltmarsh Shipping' }))
      .toHaveFocus();
    await expect.element(page.getByText('Experience · 3')).toBeVisible();
    await expect.element(page.getByText('Added', { exact: true })).toBeVisible();
    expect(profile.fix).toHaveBeenCalledWith(
      'p1',
      expect.stringMatching(/^experience\.experience-[\da-f]{8}$/u),
      expect.objectContaining({ title: 'Second officer', company: 'Saltmarsh Shipping' }),
    );
    // The list can take one more after it.
    await expect.element(page.getByRole('button', { name: 'Add a role' })).toBeVisible();
  });

  it('keeps nothing from an add left with Cancel, and gives focus back to its button', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Add a role' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Role' }), 'Second officer');
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }));
    await expect.element(page.getByRole('button', { name: 'Add a role' })).toHaveFocus();
    await expect.element(page.getByText('Experience · 2')).toBeVisible();
    expect(profile.fix).not.toHaveBeenCalled();
  });

  it('adds one more to each list that has entries, each named for its list', async () => {
    const full = Profile.parse({
      ...linnea,
      education: [{ id: 'education-1', institution: 'Kestrel Maritime College' }],
      projects: [{ id: 'project-1', name: 'Tide tables' }],
      certifications: [{ id: 'certification-1', name: 'STCW basic safety' }],
      languages: [{ id: 'language-1', name: 'Dutch' }],
      links: [{ id: 'link-1', url: 'https://example.com/linnea', kind: 'website' }],
    });
    const profile = services({ profile: full, unsure: [] });
    show(profile);
    for (const name of ['a role', 'a degree', 'a project', 'a certification', 'a language']) {
      await expect.element(page.getByRole('button', { name: `Add ${name}` })).toBeVisible();
    }
    await userEvent.click(page.getByRole('button', { name: 'Add a link' }));
    await userEvent.fill(
      page.getByRole('textbox', { name: 'Link' }),
      'https://example.org/logbook',
    );
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit https://example.org/logbook' }))
      .toHaveFocus();
    await expect.element(page.getByText('Links · 2')).toBeVisible();
  });

  it('adds a summary where there was none, and changes it with its Edit', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    show(profile);
    await expect.element(headLine('3 of 13 filled in.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Add what wasn’t found' }));
    await userEvent.click(page.getByRole('menuitem', { name: 'Add a summary' }));
    const summary = page.getByRole('textbox', { name: 'Summary' });
    await userEvent.fill(summary, 'Keeps ferries running on time, in any weather.');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByText('Keeps ferries running on time, in any weather.'))
      .toBeVisible();
    // The head counts it with the rest.
    await expect.element(headLine('4 of 13 filled in.')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Edit summary' }));
    await expect.element(summary).toHaveValue('Keeps ferries running on time, in any weather.');
    await userEvent.fill(summary, 'Keeps ferries and their crews running on time.');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByText('Keeps ferries and their crews running on time.'))
      .toBeVisible();
    expect(profile.fix).toHaveBeenCalledTimes(2);
  });

  it('adds skills by Enter or “Add”, each once, and keeps one typed at “Done”', async () => {
    const skilled = Profile.parse({
      ...linnea,
      skills: [
        { id: 'skill-0', name: 'Radar' },
        { id: 'skill-1', name: 'Tides' },
      ],
    });
    const profile = services({ profile: skilled, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit skills' }));
    const adding = page.getByRole('textbox', { name: 'Add a skill' });
    await userEvent.fill(adding, 'Pilotage');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('button', { name: 'Remove Pilotage' })).toBeVisible();
    await expect.element(adding).toHaveValue('');
    await expect.element(adding).toHaveFocus();

    // Commas add each; one listed already, whatever its case, isn't listed twice.
    await userEvent.fill(adding, 'Knots, tides');
    await userEvent.click(page.getByRole('button', { name: 'Add', exact: true }));
    await expect.element(page.getByRole('button', { name: 'Remove Knots' })).toBeVisible();
    expect(page.getByRole('button', { name: /^Remove tides$/iu }).elements()).toHaveLength(1);

    await userEvent.click(page.getByRole('button', { name: 'Remove Pilotage' }));
    await userEvent.fill(adding, 'Charts');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));

    await expect.element(page.getByText('Skills · 4')).toBeVisible();
    for (const name of ['Radar', 'Tides', 'Knots', 'Charts']) {
      await expect.element(page.getByText(name, { exact: true })).toBeVisible();
    }
    expect(page.getByText('Pilotage', { exact: true }).elements()).toHaveLength(0);
    expect(profile.fix).toHaveBeenCalledOnce();
  });

  it('adds no name too long to be a skill, and says so until it is shortened', async () => {
    const skilled = Profile.parse({ ...linnea, skills: [{ id: 'skill-0', name: 'Radar' }] });
    const profile = services({ profile: skilled, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit skills' }));
    const adding = page.getByRole('textbox', { name: 'Add a skill' });
    await userEvent.fill(adding, `Knots, ${'x'.repeat(101)}`);
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText(SKILL_TOO_LONG)).toBeVisible();
    await expect.element(adding).toHaveAttribute('aria-invalid', 'true');
    expect(page.getByRole('button', { name: 'Remove Knots' }).elements()).toHaveLength(0);

    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect.element(page.getByText(SKILL_TOO_LONG)).toBeVisible();
    expect(profile.fix).not.toHaveBeenCalled();

    // A long list of short names is fine: only each name is held to a skill's length.
    const names = [
      'Knots',
      'Charts',
      'Star sights',
      'Ship handling',
      'Mooring',
      'Cargo stowage',
      'Ballast control',
      'Watchkeeping',
      'Port state control',
      'Tide tables',
    ];
    await userEvent.fill(adding, names.join(', '));
    expect(page.getByText(SKILL_TOO_LONG).elements()).toHaveLength(0);
    await userEvent.keyboard('{Enter}');
    for (const name of names) {
      await expect.element(page.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
    }
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect.element(page.getByText('Skills · 11')).toBeVisible();
    expect(profile.fix).toHaveBeenCalledOnce();
  });

  it('takes out an entry, and puts it back with Undo', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await expect.element(page.getByText('Removed Deck officer, Harbour Ferries.')).toBeVisible();
    expect(page.getByText('Deck officer, Harbour Ferries').elements()).toHaveLength(0);

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toHaveFocus();
    expect(profile.restore).toHaveBeenCalledOnce();
  });

  it('says so where an entry can’t be taken out, its fields still open, and takes it out at the next press', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    vi.mocked(profile.remove).mockRejectedValueOnce(new Error('The disk is full.'));
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    const remove = page.getByRole('button', { name: 'Remove this role' });
    await userEvent.click(remove);
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t remove that line. Try again.');
    await expectReportIt('E716', 'profiles');
    await expect.element(remove).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Done' })).toBeVisible();

    await userEvent.click(remove);
    await expect.element(page.getByText('Removed Deck officer, Harbour Ferries.')).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('saves nothing at Enter while an entry’s being taken out, and saves it as usual where it couldn’t be', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    const taken = Promise.withResolvers<never>();
    vi.mocked(profile.remove).mockReturnValueOnce(taken.promise);
    show(profile);
    const edit = page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' });
    await userEvent.click(edit);
    const title = page.getByRole('textbox', { name: 'Role' });
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await expect.element(page.getByRole('button', { name: 'Removing' })).toBeVisible();
    await userEvent.click(title);
    await userEvent.keyboard('{Enter}');
    expect(profile.fix).not.toHaveBeenCalled();

    taken.reject(new Error('The disk is full.'));
    await expect.element(page.getByRole('alert')).toBeVisible();
    await userEvent.fill(title, 'First officer');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit First officer, Harbour Ferries' }))
      .toHaveFocus();
    expect(profile.fix).toHaveBeenCalledOnce();
  });

  it('says so where Undo can’t put an entry back, and its own Undo tries again', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    vi.mocked(profile.restore).mockRejectedValueOnce(new Error('The disk is full.'));
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByText('fillfree couldn’t put that line back. Try again. Code E717.'))
      .toBeVisible();
    expect(await saidOnceUndone()).toContain('It’s back.');
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toHaveFocus();
  });

  it('takes a removed entry’s Undo away once a doubt’s fix is opened, and keeps both', async () => {
    const doubt = { field: 'contact.fullName', reason: 'Changed from all capitals' };
    show(services({ profile: linnea, unsure: [doubt] }));
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    const removed = page.getByText('Removed Deck officer, Harbour Ferries.');
    await expect.element(removed).toBeVisible();

    // Its Undo beside the fix would read as undoing the fix (DESIGN.md section 6, "Toasts").
    await userEvent.click(fixes().first());
    // Gone well inside the 10 seconds it stays on its own.
    await expect.poll(() => removed.elements().length, { timeout: 2000 }).toBe(0);
    await userEvent.fill(page.getByRole('textbox', { name: 'Name' }), 'Linnea M. Haverkamp');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByText('on the highlighter', { exact: false }))
      .not.toBeInTheDocument();
    expect(
      page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }).elements(),
    ).toHaveLength(0);
  });

  it('saves a change once, whatever’s pressed while it’s on its way', async () => {
    const kept = Promise.withResolvers<ProfileWithDoubts>();
    const fix = vi.fn(() => kept.promise);
    show(services({ profile: linnea, unsure: [] }, { fix }));
    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '+44 20 7946 0000');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('button', { name: 'Saving' })).toBeVisible();
    await userEvent.click(page.getByRole('textbox', { name: 'Phone' }));
    await userEvent.keyboard('{Enter}');
    expect(fix).toHaveBeenCalledTimes(1);
    kept.resolve({ profile: linnea, unsure: [] });
    await expect.element(page.getByRole('textbox', { name: 'Phone' })).not.toBeInTheDocument();
  });

  it('keeps a change open and says so, with its code, where it can’t be saved', async () => {
    show(
      services({ profile: linnea, unsure: [] }, { fix: () => Promise.reject(new Error('Locked')) }),
    );
    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '+44 20 7946 0000');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that to your profile. Try again.');
    await expectReportIt('E127', 'profiles');
    await expect
      .element(page.getByRole('textbox', { name: 'Phone' }))
      .toHaveValue('+44 20 7946 0000');
  });

  it('says so, with its code, where the profile can’t be read', async () => {
    show(services(null, { read: () => Promise.reject(new Error('Unreadable')) }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your profile.fillfree hasn’t deleted anything.');
    await expectReportIt('E128', 'profiles');
  });

  it('shows a skeleton while the profile is read', async () => {
    show(services(null, { read: () => new Promise(() => undefined) }));
    await expect.element(page.getByText('Loading your profile')).toHaveAttribute('role', 'status');
  });

  it('offers to add a resume where there’s no profile yet', async () => {
    const profile = services(null);
    show(profile);
    await expect.element(headLine('no profile yet.')).toBeVisible();
    expect(headText()).toBe(`Profilesno profile yet.${NO_PROFILE}Add your resume`);
    await userEvent.click(page.getByRole('button', { name: 'Add your resume' }));
    expect(profile.addResume).toHaveBeenCalledOnce();
    // Into the one forms get, as there's none yet: no profile named.
    expect(profile.addResume).toHaveBeenCalledWith();
  });

  it('draws a profile to come with none yet: its rows, and what fills them in', async () => {
    show(services(null));

    await expect
      .element(page.getByText('Your resume fills these in, and you check each one.'))
      .toBeVisible();
    const labels = [...document.querySelectorAll('[class*="label"]')].map(
      (each) => each.textContent,
    );
    expect(labels).toEqual(['Contact', 'Experience', 'Education', 'Skills', 'Links']);
    // Nine lines of words and four skills, hidden from screen readers; nothing to press.
    expect(document.querySelectorAll('[aria-hidden="true"][data-blank]')).toHaveLength(13);
    expect(
      document.querySelector('[data-framed="false"]')?.querySelectorAll('button, a'),
    ).toHaveLength(0);
  });

  it('keeps the slots off a page with a profile on it', async () => {
    show(services({ profile: linnea, unsure: [] }));

    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toBeVisible();
    expect(document.querySelectorAll('[data-blank]')).toHaveLength(0);
    expect(page.getByText(/fills these in/u).elements()).toHaveLength(0);
  });
});

describe('what a line says once it’s changed', () => {
  it('is “Fixed” where fillfree had a doubt, “Added” where it had found none, else “Saved”', async () => {
    const doubt = { field: 'experience.experience-1.dates', reason: 'The dates were unclear' };
    show(services({ profile: linnea, unsure: [doubt] }));
    const said = () =>
      page
        .getByText(/^(Fixed|Added|Saved)$/u)
        .elements()
        .map(({ textContent }) => textContent);
    const done = () => userEvent.click(page.getByRole('button', { name: 'Done' }));

    await userEvent.click(page.getByRole('button', { name: 'Edit Deckhand, Northwind' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Company' }), 'Northwind Lines');
    await done();
    await expect.poll(said).toEqual(['Saved']);

    await userEvent.click(fixes().first());
    await done();
    await expect.poll(said).toEqual(['Fixed', 'Saved']);

    await userEvent.click(page.getByRole('button', { name: 'Add what wasn’t found' }));
    await userEvent.click(page.getByRole('menuitem', { name: 'Add a headline' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Headline' }), 'Deck officer');
    await done();
    await expect.poll(said).toEqual(['Added', 'Fixed', 'Saved']);
  });
});

describe('a line opened into its fields', () => {
  /** With motion, its moves slow enough to be read on their way. */
  async function slowly() {
    await withMotion();
    const { style } = document.documentElement;
    style.setProperty('--duration-slow', '20000ms');
    onTestFinished(() => {
      style.removeProperty('--duration-slow');
    });
  }
  /** The row a list's label is in, its count left out. */
  const rowOf = (label: string) => {
    const row = page.getByText(new RegExp(`^${label}`, 'u')).element().parentElement;
    if (row === null) throw new Error(`No row "${label}"`);
    return row;
  };
  /** Where an element's own move starts from. */
  const startOf = (element: Element) =>
    element
      .getAnimations()
      .flatMap(({ effect }) => (effect as KeyframeEffect).getKeyframes().slice(0, 1))
      .map(({ transform, clipPath }) => transform ?? clipPath);
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  it('leaves the focus in a field that took it before the first one did', async () => {
    show(services({ profile: linnea, unsure: [] }));
    await expect.element(button('Edit contact details')).toBeVisible();
    // As soon as the fields are in the page, before the frame that puts the focus in the first.
    const quick = new Promise<HTMLElement>((found) => {
      const watch = new MutationObserver(() => {
        const phone = page.getByRole('textbox', { name: 'Phone' }).query();
        if (!(phone instanceof HTMLElement)) return;
        watch.disconnect();
        phone.focus();
        found(phone);
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
    await userEvent.click(button('Edit contact details'));
    const phone = await quick;
    await new Promise((drawn) => {
      requestAnimationFrame(() => requestAnimationFrame(drawn));
    });
    expect(document.activeElement).toBe(phone);
  });

  it('opens where the line is as the rows under it ride down whole, and closes the same way', async () => {
    await slowly();
    show(services({ profile: linnea, unsure: [] }));
    await expect.element(button('Edit contact details')).toBeVisible();
    const before = rowOf('Contact').offsetHeight;

    await userEvent.click(button('Edit contact details'));
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    const by = rowOf('Contact').offsetHeight - before;
    expect(by).toBeGreaterThan(200);
    expect(startOf(rowOf('Experience'))).toEqual([`translate(0px, -${String(by)}px)`]);
    const [line] = rowOf('Contact').querySelectorAll('[data-entry]');
    expect(line && startOf(line)).toEqual([expect.stringMatching(/^inset\(/u)]);
    // The roles ride down with their row, never cut on the way.
    for (const role of rowOf('Experience').querySelectorAll('[data-entry]'))
      expect(startOf(role)).toEqual([]);

    endMotion();
    // Escape leaves it as "Cancel" does.
    await userEvent.keyboard('{Escape}');
    await expect.element(button('Edit contact details')).toHaveFocus();
    expect(startOf(rowOf('Experience'))).toEqual([`translate(0px, ${String(by)}px)`]);
  });

  it('leaves the window on the next line as one is removed from the foot of its fields', async () => {
    await slowly();
    await page.viewport(1280, 600);
    onTestFinished(() => page.viewport(414, 896));
    const kept = services({ profile: linnea, unsure: [] });
    // Taken out of what's kept on the computer, it's gone a moment after the press.
    const remove = async (id: string, field: string) => {
      await new Promise((done) => setTimeout(done, 50));
      return kept.remove(id, field);
    };
    show({ ...kept, remove });
    await userEvent.click(button('Edit Deck officer, Harbour Ferries'));
    const removes = button('Remove this role');
    await expect.element(page.getByRole('textbox', { name: 'Role' })).toHaveFocus();
    endMotion();
    removes.element().scrollIntoView({ block: 'end' });
    expect(scrollY).toBeGreaterThan(200);

    await userEvent.click(removes);
    const next = button('Edit Deckhand, Northwind');
    await expect.element(next).toHaveFocus();
    // Where it goes, not where it's still drawn on its way there.
    for (const each of document.getAnimations()) {
      each.pause();
      each.currentTime = 20_000;
    }
    const { top, bottom } = next.element().getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(innerHeight);
  });

  it('goes to “Not found” as a list’s last entry is removed, with no fields opened on the way', async () => {
    const [first] = linnea.experience;
    show(services({ profile: { ...linnea, experience: first ? [first] : [] }, unsure: [] }));
    await userEvent.click(button('Edit Deck officer, Harbour Ferries'));
    const opened: Element[] = [];
    const watch = new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof Element)
            opened.push(
              ...[node, ...node.querySelectorAll('*')].filter((each) => each.matches('form')),
            );
    });
    watch.observe(document.body, { childList: true, subtree: true });
    onTestFinished(() => {
      watch.disconnect();
    });

    await userEvent.click(button('Remove this role'));
    await expect.element(button('Add what wasn’t found')).toHaveFocus();
    expect(opened).toEqual([]);
  });
});

describe('the Profiles page with more than one profile', () => {
  it('shows no name and no way to switch while there’s one', async () => {
    show(services({ profile: linnea, unsure: [] }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toBeVisible();
    expect(profileSelect().elements()).toHaveLength(0);
    expect(page.getByText('Forms get', { exact: false }).elements()).toHaveLength(0);
  });

  it('opens on the one forms get, and shows another without changing what forms get', async () => {
    const profiles = both();
    show(profiles);
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    await expect.element(headLine('2 to check.')).toBeVisible();

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
    // Setup's doubts are about the resume read into the other one.
    await expect.element(headLine('3 of 13 filled in.')).toBeVisible();
    expect(headText()).toBe(`Profiles3 of 13 filled in.${FORMS_GET}New profile`);
    expect(profiles.putInUse).not.toHaveBeenCalled();
  });

  it('draws “Rename”, “Delete” and “Use this one instead” as quiet as each line’s “Edit”', async () => {
    show(both({ showFirst: 'p2' }));
    const use = page.getByRole('button', { name: 'Use this one instead' });
    await expect.element(use).toBeVisible();
    const colour = (element: Element) => getComputedStyle(element).color;
    for (const name of ['Rename', 'Delete', 'Use this one instead']) {
      expect(colour(page.getByRole('button', { name, exact: true }).element()), name).toBe(
        token('--panel-muted'),
      );
    }
  });

  it('opens on the one setup just read a resume into, and on the one forms get if it’s gone', async () => {
    show(both({ showFirst: 'p2' }));
    await expect.element(profileSelect()).toHaveTextContent('Pilotage roles');
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
    root?.unmount();

    show(both({ showFirst: 'a-profile-since-deleted' }));
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
  });

  it('makes the one shown the one forms get, with focus back on the select', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await userEvent.click(page.getByRole('button', { name: 'Use this one instead' }));

    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    expect(profiles.putInUse).toHaveBeenCalledWith('p2');
    await expect.element(profileSelect()).toHaveFocus();
    expect(page.getByRole('button', { name: 'Use this one instead' }).elements()).toHaveLength(0);
  });

  it('says so, with its code, where the one shown can’t be made the one forms get', async () => {
    const profiles = both({ putInUse: vi.fn(() => Promise.reject(new Error('No room'))) });
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await userEvent.click(page.getByRole('button', { name: 'Use this one instead' }));

    await expect
      .element(
        page.getByText('fillfree couldn’t change which profile forms get. Try again. Code E129.'),
      )
      .toBeVisible();
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
  });

  it('puts an entry back with Undo after another is shown, and leaves that one shown', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await userEvent.click(
      page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }),
    );
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Linnea Haverkamp' }));
    const doubts = headLine('2 to check.');
    await expect.element(doubts).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    // The toast closes once the entry is back.
    await expect
      .element(page.getByText('Removed Harbour pilot, Saltmarsh Shipping.'))
      .not.toBeInTheDocument();
    expect(profiles.restore).toHaveBeenCalledWith('p2', expect.anything());
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
    await expect.element(doubts).toBeVisible();

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();
  });

  it('renames the one shown, its name selected to type over, with focus back on Rename', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    const renameButton = page.getByRole('button', { name: 'Rename', exact: true });
    await userEvent.click(renameButton);

    const dialog = page.getByRole('dialog', { name: 'Rename profile' });
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await expect.element(name).toHaveFocus();
    await expect.element(name).toHaveValue('Pilotage roles');
    // Typing replaces the name, as it's selected.
    await userEvent.keyboard('Harbour pilot roles');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

    await expect.element(dialog).not.toBeInTheDocument();
    expect(profiles.rename).toHaveBeenCalledWith('p2', 'Harbour pilot roles');
    await expect.element(profileSelect()).toHaveTextContent('Harbour pilot roles');
    await expect.element(renameButton).toHaveFocus();
    // The other one's line names what forms get, unchanged.
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
  });

  it('turns back an empty name, or another profile’s, and keeps nothing', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'Rename', exact: true }));
    const dialog = page.getByRole('dialog', { name: 'Rename profile' });
    const name = dialog.getByRole('textbox', { name: 'Name' });

    await userEvent.clear(name);
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await expect.element(dialog.getByText('Give this profile a name.')).toBeVisible();
    await expect.element(name).toHaveFocus();

    await userEvent.fill(name, ' pilotage ROLES ');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await expect
      .element(dialog.getByText('Another profile has that name. Give this one its own.'))
      .toBeVisible();
    expect(profiles.rename).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
  });

  it('says so in the dialog, with its code, where the name can’t be kept', async () => {
    const profiles = both({ rename: vi.fn(() => Promise.reject(new Error('No room'))) });
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'Rename', exact: true }));
    const dialog = page.getByRole('dialog', { name: 'Rename profile' });
    await userEvent.keyboard('Deck roles');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t rename the profile. Try again.');
    await expectReportIt('E131', 'profiles');
    await expect.element(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Deck roles');
  });

  it('deletes the one shown at once, and puts it back with Undo', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Delete', exact: true }));

    await expect.element(page.getByText('Profile deleted.', { exact: true })).toBeVisible();
    expect(profiles.deleteProfile).toHaveBeenCalledWith('p2');
    // One is left: the one forms get, with no select, and focus on the page's title.
    await expect.element(headLine('2 to check.')).toBeVisible();
    expect(profileSelect().elements()).toHaveLength(0);
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();
    await expect.element(profileSelect()).toHaveTextContent('Pilotage roles');
    await expect.element(profileSelect()).toHaveFocus();
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
  });

  it('says which one forms get now where they got the one deleted, and gives it back', async () => {
    const profiles = both();
    show(profiles);
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Delete', exact: true }));

    await expect
      .element(page.getByText('Profile deleted. Forms get Pilotage roles now.'))
      .toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    await expect.element(headLine('2 to check.')).toBeVisible();
  });

  it('says so, with its code, where the one shown can’t be deleted, and keeps it', async () => {
    const profiles = both({ deleteProfile: vi.fn(() => Promise.reject(new Error('Locked'))) });
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'Delete', exact: true }));

    await expect
      .element(page.getByText('fillfree couldn’t delete the profile. Try again. Code E132.'))
      .toBeVisible();
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
  });

  it('says so where Undo can’t put it back, and its Undo tries again', async () => {
    const putBack = vi
      .fn<ProfileServices['putBack']>()
      .mockRejectedValueOnce(new Error('Locked'))
      .mockResolvedValue(undefined);
    show(both({ putBack }));
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await userEvent.click(page.getByRole('button', { name: 'Delete', exact: true }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect
      .element(page.getByText('fillfree couldn’t put the profile back. Try again. Code E133.'))
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    expect(putBack).toHaveBeenCalledTimes(2);
  });

  it('says so, with its code, where another can’t be read, and stays on the one shown', async () => {
    const profiles = both({ open: vi.fn(() => Promise.reject(new Error('Gone'))) });
    show(profiles);
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));

    await expect
      .element(page.getByText('fillfree couldn’t read that profile. Try again. Code E130.'))
      .toBeVisible();
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
  });
});

describe('a new profile on the Profiles page', () => {
  /** What Linnea said she's looking for under her first profile, in setup's practice run. */
  const said = {
    words: 'A pilotage post on a busy estuary, with night shifts I can plan around.',
    taps: ['Pilotage'],
    source: 'typed' as const,
  };
  const newDialog = () => page.getByRole('dialog', { name: 'New profile' });

  it('makes a copy of the one there is, shown but not what forms get', async () => {
    const profiles = many([linnea]);
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'New profile' }));

    const dialog = newDialog();
    await expect.element(dialog.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await expect
      .element(dialog.getByRole('radio', { name: 'A copy of Linnea Haverkamp' }))
      .toBeChecked();
    // Nothing said yet about what she's looking for, so nothing to ask about it.
    expect(dialog.getByText('What you’re looking for').elements()).toHaveLength(0);
    await userEvent.keyboard('Harbour operations');
    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));

    await expect.element(dialog).not.toBeInTheDocument();
    expect(profiles.make).toHaveBeenCalledWith({ name: 'Harbour operations', copyOf: 'p1' });
    await expect.element(profileSelect()).toHaveTextContent('Harbour operations');
    await expect.element(profileSelect()).toHaveFocus();
    await expect
      .element(page.getByText(/^Forms get Linnea Haverkamp\. Use this one instead$/u))
      .toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toBeVisible();
    // Setup's doubts are about the resume read into the first, and now there are two.
    expect(headText()).toBe(`Profiles3 of 13 filled in.${FORMS_GET}New profile`);
  });

  it('turns back an empty name, or another profile’s, and Cancel makes nothing', async () => {
    const profiles = both();
    show(profiles);
    const button = page.getByRole('button', { name: 'New profile' });
    await userEvent.click(button);
    const dialog = newDialog();
    const name = dialog.getByRole('textbox', { name: 'Name' });

    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));
    await expect.element(dialog.getByText('Give this profile a name.')).toBeVisible();
    await expect.element(name).toHaveFocus();
    await userEvent.fill(name, 'PILOTAGE roles');
    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));
    await expect
      .element(dialog.getByText('Another profile has that name. Give this one its own.'))
      .toBeVisible();

    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(profiles.make).not.toHaveBeenCalled();
    await expect.element(button).toHaveFocus();
  });

  it('starts from nothing where chosen, with the same answer on what she’s looking for', async () => {
    const profiles = both({ lookingFor: vi.fn(() => Promise.resolve(said)) });
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'New profile' }));
    const dialog = newDialog();
    await userEvent.keyboard('Harbour operations');
    await userEvent.click(dialog.getByText('Nothing yet. I’ll add it here'));
    const answer = dialog.getByRole('radiogroup', { name: 'What you’re looking for' });
    await expect.element(answer).toHaveAccessibleDescription(`“${said.words}”`);
    await expect.element(dialog.getByRole('radio', { name: 'Use the same answer' })).toBeChecked();
    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));

    await expect.element(dialog).not.toBeInTheDocument();
    expect(profiles.lookingFor).toHaveBeenCalledWith('p1');
    expect(profiles.make).toHaveBeenCalledWith({ name: 'Harbour operations', nextRole: said });
  });

  it('keeps a new answer on what she’s looking for, and none where it’s left empty', async () => {
    const profiles = both({ lookingFor: vi.fn(() => Promise.resolve(said)) });
    show(profiles);
    const open = async (named: string) => {
      await userEvent.click(page.getByRole('button', { name: 'New profile' }));
      await userEvent.keyboard(named);
      await userEvent.click(newDialog().getByText('Write a new one'));
      return newDialog().getByRole('textbox', { name: 'Your answer for this profile' });
    };

    const empty = await open('Harbour operations');
    await expect.element(empty).toBeVisible();
    await userEvent.click(newDialog().getByRole('button', { name: 'Make profile' }));
    await expect.element(newDialog()).not.toBeInTheDocument();
    expect(profiles.make).toHaveBeenLastCalledWith({ name: 'Harbour operations', copyOf: 'p1' });

    const written = await open('Tug masters');
    await userEvent.fill(written, '  Towage work out of one port, home most nights.  ');
    await userEvent.click(newDialog().getByRole('button', { name: 'Make profile' }));
    await expect.element(newDialog()).not.toBeInTheDocument();
    // A copy of the one shown: the profile just made.
    expect(profiles.make).toHaveBeenLastCalledWith({
      name: 'Tug masters',
      copyOf: 'p3',
      nextRole: {
        words: 'Towage work out of one port, home most nights.',
        taps: [],
        source: 'typed',
      },
    });
    await expect.element(profileSelect()).toHaveTextContent('Tug masters');
  });

  it('makes one for another resume and goes on to read it into that one', async () => {
    const profiles = both();
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'New profile' }));
    const dialog = newDialog();
    await userEvent.keyboard('Harbour operations');
    await userEvent.click(dialog.getByText('Another resume'));
    await expect
      .element(dialog.getByRole('radio', { name: 'Another resume' }))
      .toHaveAccessibleDescription('You add it next, and check what fillfree read.');
    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));

    await expect.poll(() => profiles.addResume).toHaveBeenCalledWith('p3');
    expect(profiles.make).toHaveBeenCalledWith({ name: 'Harbour operations' });
  });

  it('says so in the dialog, with its code, where it can’t be made, and keeps what was given', async () => {
    const profiles = both({ make: vi.fn(() => Promise.reject(new Error('No room'))) });
    show(profiles);
    await userEvent.click(page.getByRole('button', { name: 'New profile' }));
    const dialog = newDialog();
    await userEvent.keyboard('Harbour operations');
    await userEvent.click(dialog.getByText('Nothing yet. I’ll add it here'));
    await userEvent.click(dialog.getByRole('button', { name: 'Make profile' }));

    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t make the profile. Try again.');
    await expectReportIt('E134', 'profiles');
    await expect
      .element(dialog.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Harbour operations');
    await expect
      .element(dialog.getByRole('radio', { name: 'Nothing yet. I’ll add it here' }))
      .toBeChecked();
    await expect.element(profileSelect()).toHaveTextContent('Linnea Haverkamp');
  });
});

/** Linnea's profile with each of a form's first fields but her phone. */
const filled = Profile.parse({
  ...linnea,
  contact: { ...linnea.contact, location: { city: 'Tromsø', country: 'Norway' } },
  experience: [{ ...linnea.experience[0], current: true }, linnea.experience[1]],
  links: [{ id: 'link-1', kind: 'linkedin', url: 'linkedin.com/in/linnea-example' }],
});

/** "On a form": the profile as a form gets it, beside the profile from 1280px. */
const onAForm = () => page.getByRole('region', { name: 'On a form' });

/** Each of its fields as its label, then what's in its box, then what's said under it. */
const fieldsOf = () =>
  [...onAForm().element().querySelectorAll('dl > div')].map((field) =>
    [...field.querySelectorAll('dt, dd')].map((part) => part.textContent),
  );

describe('the profile as a form gets it', () => {
  it('fills a form’s first fields beside the profile from 1280px', async () => {
    await page.viewport(1_280, 900);
    try {
      show(services({ profile: filled, unsure: [] }));
      await expect.element(onAForm()).toBeVisible();
      expect(fieldsOf()).toEqual([
        ['First name', 'Linnea'],
        ['Last name', 'Haverkamp'],
        ['Email', 'linnea@example.com'],
        ['Phone', 'Not in this profile'],
        ['Location', 'Tromsø, Norway'],
        ['LinkedIn profile', 'linkedin.com/in/linnea-example'],
        ['Current company', 'Harbour Ferries'],
        ['Current title', 'Deck officer'],
      ]);
      const box = (found: Locator) => found.element().getBoundingClientRect();
      const read = page.getByRole('region', { name: 'What fillfree read' });
      const name = read.getByText('Linnea Haverkamp', { exact: true });
      const heading = onAForm().getByRole('heading', { name: 'On a form' });
      // Level with the profile's first words, past the lead's measure and the rule's room.
      // Its 14px beside the row's 15px: their tops under 2px apart, by each browser's metrics.
      expect(Math.abs(box(heading).top - box(name).top)).toBeLessThan(2);
      expect(box(onAForm()).left).toBeGreaterThanOrEqual(box(read).left + 540 + 2 * 32);

      // Not under it below: the side panel shows each value on a form.
      await page.viewport(1_279, 900);
      await expect.element(onAForm()).not.toBeInTheDocument();
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('keeps the switch as far over the profile as under 1280px', async () => {
    await page.viewport(1_280, 900);
    try {
      show(both());
      const line = page.getByText('Forms get this one.');
      await expect.element(line).toBeVisible();
      const first = page.getByText('Contact', { exact: true });
      const apart = () =>
        first.element().getBoundingClientRect().top - line.element().getBoundingClientRect().bottom;
      const beside = apart();
      await page.viewport(1_279, 900);
      await expect.poll(() => onAForm().elements()).toHaveLength(0);
      expect(apart()).toBeCloseTo(beside, 0);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('keeps it in sight as a long profile scrolls, where the window holds it', async () => {
    const roles = Array.from({ length: 30 }, (_, at) => ({
      id: `experience-${String(at + 3)}`,
      company: `Ferry line ${String(at + 1)}`,
      title: 'Deckhand',
      start: String(1980 + at),
      end: String(1981 + at),
    }));
    const long = Profile.parse({ ...filled, experience: [...filled.experience, ...roles] });
    await page.viewport(1_280, 900);
    try {
      show(services({ profile: long, unsure: [] }));
      await expect.element(onAForm()).toBeVisible();
      const top = () => onAForm().element().getBoundingClientRect().top;
      document.documentElement.scrollTop = 600;
      expect(document.documentElement.scrollTop).toBe(600);
      const held = top();
      expect(held).toBeGreaterThan(0);
      document.documentElement.scrollTop = 800;
      await expect.poll(top).toBe(held);
      // Too short a window for all of it: it scrolls with the profile, its end in reach.
      await page.viewport(1_280, 799);
      await expect.poll(top).toBeLessThan(0);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('shows which boxes a change reached, and none as another profile is chosen', async () => {
    await withMotion();
    await page.viewport(1_280, 900);
    // Long enough to be read before the marks go.
    document.documentElement.style.setProperty('--moment-pulse', '3000ms');
    onTestFinished(async () => {
      document.documentElement.style.removeProperty('--moment-pulse');
      await page.viewport(414, 896);
    });
    /** The labels of the boxes marked, in order. */
    const marked = () =>
      [...onAForm().element().querySelectorAll('[data-landed]')].map(
        (box) => box.previousElementSibling?.textContent,
      );
    show(many([filled, pilot]));
    await expect.element(onAForm()).toBeVisible();
    expect(marked()).toEqual([]);

    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Name' }), 'Saoirse Birkeland');
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '+47 555 01 23');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect.poll(marked).toEqual(['First name', 'Last name', 'Phone']);
    await expect.poll(marked, { timeout: 5000 }).toEqual([]);

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Pilotage roles' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Harbour pilot, Saltmarsh Shipping' }))
      .toBeVisible();
    expect(fieldsOf()[1]).toEqual(['Last name', 'Haverkamp']);
    expect(marked()).toEqual([]);
  });

  it('marks a name it can’t split for sure as the panel does, once it’s changed', async () => {
    await page.viewport(1_280, 900);
    try {
      show(services({ profile: filled, unsure: [] }));
      await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
      await userEvent.fill(page.getByRole('textbox', { name: 'Name' }), 'Linnea van Haverkamp');
      await userEvent.click(page.getByRole('button', { name: 'Done' }));

      await expect.element(onAForm().getByText('van Haverkamp')).toBeVisible();
      expect(fieldsOf().slice(0, 3)).toEqual([
        ['First name', 'Linnea', UNSURE],
        ['Last name', 'van Haverkamp', UNSURE],
        ['Email', 'linnea@example.com'],
      ]);
      const marked = onAForm().element().querySelectorAll('dd > span[class*="doubt"]');
      expect([...marked].map((each) => each.textContent)).toEqual(['Linnea', 'van Haverkamp']);
    } finally {
      await page.viewport(414, 896);
    }
  });
});
