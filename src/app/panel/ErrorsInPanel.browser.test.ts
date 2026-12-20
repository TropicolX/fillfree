import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/*
 * What the side panel says when the page beside it doesn't do what fillfree asked of it, each
 * with its code, and "Report it" naming the board the page is on, never its address (SPEC 4.15).
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const WATER = 'What draws you to working on the water?';
/** A made-up employer's posting on Greenhouse. */
const ADDRESS = 'https://job-boards.greenhouse.io/harbourferries/jobs/4012';

/** The side panel beside `fields`, at `address` where there's one, run once. */
async function besideAForm(
  fields: Field[],
  before: (world: ReturnType<typeof panel>['world']) => void,
  address?: string,
) {
  const made = panel(fields);
  if (address !== undefined && made.world.beside.is === 'application') {
    made.world.beside = { ...made.world.beside, address };
  }
  before(made.world);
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

describe('the side panel’s errors on the page', () => {
  it('gives a field the page didn’t take in a run its code, under why it’s left', async () => {
    await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.refuses = ['e3'];
      },
    );

    const left = page
      .getByRole('region', { name: 'Still to do on the page' })
      .getByRole('listitem');
    await expect.element(left.getByText('Email', { exact: true })).toBeVisible();
    await expect.element(left.getByText('fillfree couldn’t fill this one.')).toBeVisible();
    // No address known, so the report names no site.
    await expectReportIt('E306', 'form');
  });

  it('gives an answer the page didn’t take its code, with the board it’s on', async () => {
    const { app } = await besideAForm(
      [field('e1', 'First name'), field('e5', WATER, { kind: 'longText' })],
      (world) => {
        world.refuses = ['e5'];
      },
      ADDRESS,
    );

    await app.answer('e5', 'The tides, and the crew.');

    await expect
      .element(page.getByRole('status').filter({ hasText: 'The page didn’t take' }))
      .toHaveTextContent('The page didn’t take that answer. Answer it on the page itself.');
    await expectReportIt('E302', 'form', 'Greenhouse');
  });

  it('gives what an undo couldn’t take out its code, counted, with each field’s question under it', async () => {
    const { app } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e1', 'e3'];
      },
      ADDRESS,
    );

    await app.undo();

    const said = page.getByRole('status').filter({ hasText: 'take out' });
    await expect
      .element(
        said.getByText(
          'fillfree couldn’t take out what it filled in for these 2 fields. Change it on the page.',
          { exact: true },
        ),
      )
      .toBeVisible();
    // One to a line, in the form's order, between the words and the code, and said with the words.
    const left = said.getByRole('list', { name: 'Fields still filled in' });
    expect(
      left
        .getByRole('listitem')
        .elements()
        .map((item) => item.textContent),
    ).toEqual(['First name', 'Email']);
    await expectReportIt('E307', 'form', 'Greenhouse');
  });

  it('names the one field an undo couldn’t take out in its words, with no list', async () => {
    const { app } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e3'];
      },
      ADDRESS,
    );

    await app.undo();

    await expect
      .element(page.getByRole('status').filter({ hasText: 'take out' }))
      .toHaveTextContent(
        'fillfree couldn’t take out what it filled in for “Email”. Change it on the page.',
      );
    expect(page.getByRole('list', { name: 'Fields still filled in' }).elements()).toHaveLength(0);
  });

  it('gives a card’s error the board too, as a story that couldn’t be kept', async () => {
    const last = 'What did you do on your last ship?';
    await besideAForm(
      [
        field('e1', 'First name'),
        field('e5', last, { kind: 'longText' }),
        field('e6', 'What else should we know?', { kind: 'longText' }),
      ],
      (world) => {
        world.answersInBank = true;
        world.cannotKeepStory = true;
      },
      ADDRESS,
    );

    await userEvent.fill(
      page.getByRole('textbox', { name: last }),
      'I like the sea. I mentored two juniors on the night watch.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await page
      .getByRole('region', { name: 'Keep this as a story?' })
      .getByRole('button', { name: 'Keep it' })
      .click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep it. Try again.');
    await expectReportIt('E106', 'form', 'Greenhouse');
  });
});
