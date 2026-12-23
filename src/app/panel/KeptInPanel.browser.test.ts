import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/*
 * Answers kept from earlier forms, put in by "Fill it" where a form asks the same, each shown in
 * "What goes in" first as theirs (SPEC 4.2; DESIGN 7, "Kept answers at 'Fill it'").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://jobs.lever.co/coastal-crossings/abc/apply';
const SPONSOR = 'Will you now or in the future require visa sponsorship?';
const WATER = 'What draws you to working on the water?';
const SWAPPED = 'Coastal Crossings runs the crossing I grew up on.';

/** The side panel beside a form for Coastal Crossings, with what they kept from earlier forms. */
async function beside(earlier: [string, string, string?][]) {
  const made = panel([
    field('e1', 'First name'),
    field('e2', SPONSOR),
    field('e3', WATER, { kind: 'longText' }),
  ]);
  if (made.world.beside.is === 'application') {
    made.world.beside = { ...made.world.beside, address: ADDRESS };
  }
  made.world.companies[ADDRESS] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
  made.world.earlier = earlier;
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  return made;
}

const goesIn = () => page.getByRole('region', { name: 'What goes in' });

describe('answers kept from earlier forms, at “Fill it”', () => {
  it('shows each in what goes in first, under where it came from, and puts it in', async () => {
    const { fields } = await beside([
      [SPONSOR, 'No'],
      [WATER, 'Harbour Ferries runs the crossing I grew up on.', 'Harbour Ferries'],
    ]);

    await expect.element(goesIn()).toBeVisible();
    expect(goesIn().getByRole('listitem').elements()).toHaveLength(3);
    const from = (words: string) => goesIn().getByRole('group', { name: words, exact: true });
    await expect.element(from('From your answer on an earlier form')).toBeVisible();
    await expect
      .element(from('From your answer on an earlier form').getByText(SPONSOR))
      .toBeVisible();
    // With this company's name in place of the one it was for, which the line names.
    await expect
      .element(from('From your answer for Harbour Ferries').getByText(SWAPPED))
      .toBeVisible();
    // The profile's own value after them, under its own line.
    await expect.element(from('From your profile').getByText('Linnea')).toBeVisible();
    expect(
      goesIn()
        .getByRole('group')
        .elements()
        .map((group) => group.firstElementChild?.textContent),
    ).toEqual([
      'From your answer on an earlier form',
      'From your answer for Harbour Ferries',
      'From your profile',
    ]);

    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));

    await expect.poll(() => fields.map(({ value }) => value)).toEqual(['Linnea', 'No', SWAPPED]);
  });
});
