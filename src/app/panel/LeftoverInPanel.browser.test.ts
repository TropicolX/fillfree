import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/* A card's answer that names another company they're applying to, in the side panel (SPEC 4.14). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const WATER = 'What draws you to working on the water?';
const ADDRESS = 'https://jobs.lever.co/coastal-crossings/abc/apply';

/** The side panel beside Coastal Crossings's form, with one question for the person, run. */
async function besideAForm() {
  const made = panel([field('e1', 'First name'), field('e2', WATER, { kind: 'longText' })]);
  const { world } = made;
  if (world.beside.is === 'application') world.beside = { ...world.beside, address: ADDRESS };
  world.companies[ADDRESS] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
  world.theirs = { applying: ['Harbour Ferries', 'Coastal Crossings'], worked: ['Pier Cafe'] };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  return made;
}

describe('a card’s answer that names another company they’re applying to', () => {
  it('says so beside the box and isn’t put in, and goes in once the name is out', async () => {
    const { world } = await besideAForm();
    const box = page.getByRole('textbox', { name: WATER });

    await userEvent.fill(box, 'Harbour Ferries runs the crossing I grew up on.');
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));

    await expect
      .element(
        page.getByText(
          'This names Harbour Ferries, another company you’re applying to. Take the name out, or skip and answer on the page.',
        ),
      )
      .toBeVisible();
    expect(world.fills).toEqual(['e1']);

    await userEvent.fill(box, 'Pier Cafe taught me knots, and the crossing I grew up on.');
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));

    await expect.poll(() => world.fills).toEqual(['e1', 'e2']);
  });
});
